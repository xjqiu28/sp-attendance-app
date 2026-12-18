// Backend tests for Applications.gs, run by Vitest with the rest of
// the suite. The .gs files are plain scripts with Apps Script
// globals, so they're loaded into a vm context with mocked
// SpreadsheetApp/GmailApp/PropertiesService and a fake "today" in
// February 2027 — the year-rollover state this feature has to
// survive. .claspignore keeps this file out of the Apps Script push.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const HEADERS = [
  'First Name', 'Last Name', 'Title', 'Date Information', 'Time', 'Rate',
  'Email', 'Sent', 'Paid Hours', 'Volunteer Hours', 'Missing Documents',
  'Accept/Decline', 'SS', 'W-4 Forms',
];

function makeSheet(name, rows) {
  return {
    rows,
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => (rows[0] ? rows[0].length : 0),
    getRange(r, c, nr = 1, nc = 1) {
      return {
        getValues: () => rows.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
        setValue(v) {
          while (rows.length < r) rows.push([]);
          rows[r - 1][c - 1] = v;
        },
      };
    },
  };
}

function applicantRow(overrides = {}) {
  const row = {
    'First Name': 'Ada', 'Last Name': 'Lovelace', Title: 'Counselor',
    'Date Information': '6/21-8/13', Time: '8:30am - 3:30pm', Rate: 20,
    Email: 'ada@example.com', Sent: '', 'Paid Hours': 30,
    'Volunteer Hours': 5, 'Missing Documents': '', 'Accept/Decline': '',
    SS: '', 'W-4 Forms': '',
    ...overrides,
  };
  return HEADERS.map((h) => row[h]);
}

function loadBackend({ tabs = {}, today = '2027-02-01T12:00:00-05:00' } = {}) {
  const sentMail = [];
  const properties = { APPLICATIONS_SHEET_ID: 'fake-id' };
  const attendance = makeSheet('Attendance', [
    ['Name', 'Scheduled Sign In', 'Scheduled Sign Out'],
    ['Ada Lovelace', '', ''],
  ]);
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [today]));
    }
    static now() {
      return new RealDate(today).getTime();
    }
  }
  const ctx = {
    console,
    Date: FakeDate,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => properties[k] ?? null,
        setProperty: (k, v) => { properties[k] = v; },
      }),
    },
    SpreadsheetApp: { openById: () => ({ getSheetByName: (n) => tabs[n] ?? null }) },
    GmailApp: {
      sendEmail: (to, subject, body) => sentMail.push({ to, subject, body }),
      search: () => [],
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }) }) }),
    },
    authorizeDirector: () => ({ authorized: true, sheet: attendance }),
    getAttendanceSheet: () => attendance,
    getColumnIndexes: (sheet) => Object.fromEntries(sheet.rows[0].map((h, i) => [h, i])),
    parseTimeOfDay: (s) => (/^\d{1,2}:\d{2}(am|pm)$/i.test(String(s).trim()) ? {} : null),
    invalidateRosterCache() {},
  };
  vm.createContext(ctx);
  // jsdom rewrites import.meta.url to an http URL, so resolve from
  // the repo root Vitest runs in instead.
  const config = readFileSync(join(process.cwd(), 'gas/Config.gs'), 'utf8');
  const apps = readFileSync(join(process.cwd(), 'gas/Applications.gs'), 'utf8');
  vm.runInContext(`${config}\n${apps}`, ctx);
  return { ctx, sentMail, properties, attendance };
}

describe('Applications year rollover (Feb 2027)', () => {
  it('reports a missing 2027 tab as an empty state, not an error', () => {
    const { ctx } = loadBackend({ tabs: { '2026 Applications': makeSheet('2026 Applications', [HEADERS]) } });
    const result = ctx.getApplicationsView('Director', 'code');
    expect(result.success).toBe(true);
    expect(result.tabMissing).toBe(true);
    expect(result.tabName).toBe('2027 Applications');
    expect(result.applications).toEqual([]);
  });

  it('triggers no-op quietly when the 2027 tab does not exist yet', () => {
    const { ctx } = loadBackend({ tabs: {} });
    expect(() => ctx.runScheduledApplicationsSync()).not.toThrow();
    expect(() => ctx.runScheduledOfferRepliesCheck()).not.toThrow();
  });

  it('loads an empty 2027 tab and sends nothing', () => {
    const { ctx, sentMail } = loadBackend({
      tabs: { '2027 Applications': makeSheet('2027 Applications', [HEADERS]) },
    });
    expect(ctx.getApplicationsView('Director', 'code').applications).toEqual([]);
    expect(ctx.sendOfferLetterEmails('Director', 'code', '2027-06-18', '2027-06-11', '2027-06-04', '2027-06-25')).toEqual({
      success: true, sentTo: [], skipped: [],
    });
    expect(sentMail).toEqual([]);
  });

  it('does not prefill last cycle\'s picked dates in a new year', () => {
    const { ctx, properties } = loadBackend({
      tabs: { '2027 Applications': makeSheet('2027 Applications', [HEADERS]) },
    });
    properties.OFFER_LETTER_TRAINING_DATE = '2026-06-19';
    properties.OFFER_LETTER_REPLY_DEADLINE = '2026-06-12';
    properties.OFFER_LETTER_W4_SS_DEADLINE = '2026-06-05';
    properties.OFFER_LETTER_REFERENCE_DEADLINE = '2026-06-26';
    const result = ctx.getApplicationsView('Director', 'code');
    expect(result.trainingDate).toBe('');
    expect(result.replyDeadline).toBe('');
    expect(result.w4Deadline).toBe('');
    expect(result.referenceDeadline).toBe('');
  });

  it('errors clearly when required headers are missing', () => {
    const { ctx } = loadBackend({
      tabs: { '2027 Applications': makeSheet('2027 Applications', [['First Name', 'Last Name'], ['Ada', 'Lovelace']]) },
    });
    const result = ctx.getApplicationsView('Director', 'code');
    expect(result.success).toBe(false);
    expect(result.error).toContain('missing required header');
    expect(result.error).toContain('Email');
  });
});

describe('sendOfferLetterEmails', () => {
  it('derives the training weekday from the director-picked date', () => {
    const { ctx, sentMail, properties } = loadBackend({
      tabs: { '2027 Applications': makeSheet('2027 Applications', [HEADERS, applicantRow()]) },
    });
    const result = ctx.sendOfferLetterEmails('Director', 'code', '2027-06-18', '2027-06-11', '2027-06-04', '2027-06-25');
    expect(result.sentTo).toEqual(['Ada Lovelace']);
    expect(sentMail[0].subject).toBe('2027 Summer Paradise Offer Letter - Counselor');
    expect(sentMail[0].body).toContain('reserve 6/18 (Friday) from 10:00am to 4:00pm');
    expect(sentMail[0].body).toContain('reply to this email by 6/11/27');
    expect(sentMail[0].body).toContain('social security card by 6/4');
    expect(sentMail[0].body).toContain('submit it by 6/25');
    expect(sentMail[0].body).toContain('no later than 6/25');
    expect(properties.OFFER_LETTER_TRAINING_DATE).toBe('2027-06-18');
    expect(properties.OFFER_LETTER_REPLY_DEADLINE).toBe('2027-06-11');
    expect(properties.OFFER_LETTER_W4_SS_DEADLINE).toBe('2027-06-04');
    expect(properties.OFFER_LETTER_REFERENCE_DEADLINE).toBe('2027-06-25');
  });

  it('refuses to send without current-year training and reply-by dates', () => {
    const { ctx, sentMail } = loadBackend({
      tabs: { '2027 Applications': makeSheet('2027 Applications', [HEADERS, applicantRow()]) },
    });
    expect(ctx.sendOfferLetterEmails('Director', 'code', '', '2027-06-11', '2027-06-04', '2027-06-25').success).toBe(false);
    expect(ctx.sendOfferLetterEmails('Director', 'code', '2026-06-19', '2027-06-11', '2027-06-04', '2027-06-25').success).toBe(false);
    expect(ctx.sendOfferLetterEmails('Director', 'code', '2027-02-30', '2027-06-11', '2027-06-04', '2027-06-25').success).toBe(false);
    expect(ctx.sendOfferLetterEmails('Director', 'code', '2027-06-18', '', '2027-06-04', '2027-06-25').success).toBe(false);
    expect(ctx.sendOfferLetterEmails('Director', 'code', '2027-06-18', '2027-06-25', '2027-06-04', '2027-06-25').success).toBe(false);
    expect(ctx.sendOfferLetterEmails('Director', 'code', '2027-06-18', '2027-06-11', '', '2027-06-25').success).toBe(false);
    expect(ctx.sendOfferLetterEmails('Director', 'code', '2027-06-18', '2027-06-11', '2027-06-04', '').success).toBe(false);
    expect(sentMail).toEqual([]);
  });

  it('skips incomplete, already-decided, and duplicate rows with reasons', () => {
    const sheet = makeSheet('2027 Applications', [
      HEADERS,
      applicantRow({ Title: '', Rate: '' }),
      applicantRow({ 'First Name': 'Grace', Email: 'grace@example.com', 'Accept/Decline': 'Decline' }),
      applicantRow({ 'First Name': 'Alan', Email: 'ada@example.com' }),
      applicantRow({ 'First Name': 'Edsger', Email: 'not-an-email' }),
    ]);
    const { ctx, sentMail } = loadBackend({ tabs: { '2027 Applications': sheet } });
    const result = ctx.sendOfferLetterEmails('Director', 'code', '2027-06-18', '2027-06-11', '2027-06-04', '2027-06-25');
    expect(result.sentTo).toEqual([]);
    expect(sentMail).toEqual([]);
    expect(result.skipped.join(' ')).toContain('missing Title, Rate');
    expect(result.skipped.join(' ')).toContain('already marked Decline');
    expect(result.skipped.join(' ')).toContain('duplicate email');
    expect(result.skipped.join(' ')).toContain('invalid/missing email');
  });
});

describe('applyAcceptDecline', () => {
  function replySheet() {
    return makeSheet('2027 Applications', [HEADERS, applicantRow()]);
  }

  it('does not read "unacceptable" as Accept', () => {
    const { ctx } = loadBackend();
    const sheet = replySheet();
    expect(ctx.applyAcceptDecline(sheet, 6, 11, 'this is unacceptable, i decline', 'ada@example.com')).toBe(true);
    expect(sheet.rows[1][11]).toBe('Decline');
  });

  it('records a plain accept', () => {
    const { ctx } = loadBackend();
    const sheet = replySheet();
    expect(ctx.applyAcceptDecline(sheet, 6, 11, 'i accept the position', 'ada@example.com')).toBe(true);
    expect(sheet.rows[1][11]).toBe('Accept');
  });

  it('leaves an ambiguous reply for a human', () => {
    const { ctx } = loadBackend();
    const sheet = replySheet();
    expect(ctx.applyAcceptDecline(sheet, 6, 11, 'should i accept or decline?', 'ada@example.com')).toBe(false);
    expect(sheet.rows[1][11]).toBe('');
  });
});

describe('formatTrainingDate', () => {
  it('computes the weekday for the picked date', () => {
    const { ctx } = loadBackend({ today: '2026-12-18T12:00:00-05:00' });
    expect(ctx.formatTrainingDate('2026-06-19')).toBe('6/19 (Friday)');
  });
});
