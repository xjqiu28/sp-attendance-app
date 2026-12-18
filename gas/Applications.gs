/**
 * ===================================================================
 * APPLICATIONS
 * ===================================================================
 * Reads/writes the separate Applications spreadsheet (APPLICATIONS_
 * SHEET_ID, Config.gs) — one tab per year, e.g. "2026 Applications" —
 * which tracks each applicant/staff member's offer, pay, documents,
 * and their scheduled work hours. Kept in its own spreadsheet file,
 * not a tab of the attendance roster, since it holds SSN/pay/tax-form
 * status and this script also runs a public, unauthenticated web app.
 */

function getApplicationsSpreadsheet() {
  const sheetId = PropertiesService.getScriptProperties().getProperty('APPLICATIONS_SHEET_ID');

  if (!sheetId) {
    throw new Error(
      'Set an "APPLICATIONS_SHEET_ID" script property (Project Settings > Script Properties in the ' +
        'Apps Script editor) to the Applications spreadsheet\'s ID first. Kept out of source so the ID ' +
        'never lands in git — each deployment (prod/dev) sets its own value there.'
    );
  }

  return SpreadsheetApp.openById(sheetId);
}

/**
 * "<year> Applications", e.g. "2026 Applications" — computed from
 * today's date so a new year's tab is picked up automatically with no
 * config change, as long as it's named following this convention.
 */
function getCurrentApplicationsTabName() {
  return `${new Date().getFullYear()} ${APPLICATIONS_TAB_SUFFIX}`;
}

/**
 * The current year's Applications tab, or null if it doesn't exist
 * yet. That's a normal state early in the year — the new tab (and
 * its data) may not be created until weeks after January 1 — so
 * callers decide whether missing is an error (director actions) or
 * a quiet no-op (the unattended triggers).
 */
function findApplicationsSheet() {
  return getApplicationsSpreadsheet().getSheetByName(getCurrentApplicationsTabName());
}

function getApplicationsSheet() {
  const sheet = findApplicationsSheet();

  if (!sheet) {
    throw new Error(
      `No "${getCurrentApplicationsTabName()}" tab found in the Applications spreadsheet. Create one for this year first.`
    );
  }

  return sheet;
}

/**
 * Header names from APPLICATIONS_HEADERS that are absent from the
 * sheet, in the order given. A renamed/deleted header otherwise
 * reads as blank fields everywhere, which is how incomplete offer
 * letters get sent — callers surface this instead.
 */
function missingApplicationHeaders(columnIndexes, requiredKeys) {
  return requiredKeys
    .filter((key) => columnIndexes[APPLICATIONS_HEADERS[key]] === undefined)
    .map((key) => APPLICATIONS_HEADERS[key]);
}

function missingHeadersError(missing) {
  return `The Applications sheet is missing required header(s): ${missing.join(', ')}.`;
}

const TRAINING_DATE_PROPERTY = 'OFFER_LETTER_TRAINING_DATE';
const REPLY_DEADLINE_PROPERTY = 'OFFER_LETTER_REPLY_DEADLINE';
const W4_SS_DEADLINE_PROPERTY = 'OFFER_LETTER_W4_SS_DEADLINE';
const REFERENCE_DEADLINE_PROPERTY = 'OFFER_LETTER_REFERENCE_DEADLINE';

/**
 * Parses a director-picked date ("yyyy-mm-dd", from the dashboard's
 * date pickers). Returns null for anything that isn't a real date
 * in the current year — a stale date from last cycle must never go
 * out in an offer letter.
 */
function parsePickedDate(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  const isRealDate = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;

  if (!isRealDate || year !== new Date().getFullYear()) {
    return null;
  }

  return date;
}

/**
 * The training date for the offer letter, with its weekday derived
 * from the calendar, e.g. "6/18 (Friday)".
 */
function formatTrainingDate(trainingDateIso) {
  const date = parsePickedDate(trainingDateIso);

  if (!date) {
    return null;
  }

  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][date.getDay()];

  return `${date.getMonth() + 1}/${date.getDate()} (${weekday})`;
}

/**
 * The reply-by deadline for the offer letter, e.g. "6/25/27".
 */
function formatReplyDeadline(replyDeadlineIso) {
  const date = parsePickedDate(replyDeadlineIso);

  if (!date) {
    return null;
  }

  return `${date.getMonth() + 1}/${date.getDate()}/${String(date.getFullYear() % 100).padStart(2, '0')}`;
}

/**
 * A plain deadline for the offer letter, e.g. "6/5".
 */
function formatDeadline(deadlineIso) {
  const date = parsePickedDate(deadlineIso);

  if (!date) {
    return null;
  }

  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * Splits a "Time" range like "8:30am - 3:30pm" into its start/end
 * pieces, validating both sides parse as a time-of-day. Returns null
 * if the text isn't formatted that way. The original substrings are
 * returned as-is (not reformatted) — they're written straight into
 * SCHEDULED_SIGN_IN_HEADER/SCHEDULED_SIGN_OUT_HEADER, which
 * parseTimeOfDay (Utils.gs) reads back later.
 */
function parseTimeRange(text) {
  const parts = String(text)
    .split('-')
    .map((part) => part.trim());

  if (parts.length !== 2) {
    return null;
  }

  const start = parseTimeOfDay(parts[0]);
  const end = parseTimeOfDay(parts[1]);

  if (!start || !end) {
    return null;
  }

  return { startText: parts[0], endText: parts[1] };
}

/**
 * Returns every field for one applicant row, keyed to
 * APPLICATIONS_HEADERS so the frontend never has to know the sheet's
 * actual column order.
 */
function buildApplicationEntry(columnIndexes, row) {
  function cell(header) {
    const index = columnIndexes[header];
    return index !== undefined ? row[index] : '';
  }

  const rateValue = cell(APPLICATIONS_HEADERS.rate);

  return {
    firstName: String(cell(APPLICATIONS_HEADERS.firstName)).trim(),
    lastName: String(cell(APPLICATIONS_HEADERS.lastName)).trim(),
    title: String(cell(APPLICATIONS_HEADERS.title)).trim(),
    dateInformation: String(cell(APPLICATIONS_HEADERS.dateInformation)).trim(),
    time: String(cell(APPLICATIONS_HEADERS.time)).trim(),
    rate: rateValue !== '' && rateValue !== null ? Number(rateValue) : null,
    email: String(cell(APPLICATIONS_HEADERS.email)).trim(),
    sent: String(cell(APPLICATIONS_HEADERS.sent)).trim(),
    paidHours: String(cell(APPLICATIONS_HEADERS.paidHours)).trim(),
    volunteerHours: String(cell(APPLICATIONS_HEADERS.volunteerHours)).trim(),
    missingDocuments: String(cell(APPLICATIONS_HEADERS.missingDocuments)).trim(),
    acceptDecline: String(cell(APPLICATIONS_HEADERS.acceptDecline)).trim(),
    ss: String(cell(APPLICATIONS_HEADERS.ss)).trim(),
    w4Forms: String(cell(APPLICATIONS_HEADERS.w4Forms)).trim(),
  };
}

/**
 * Returns every applicant on the current year's Applications tab.
 * Director-only, read-only.
 */
function getApplicationsView(submittedName, submittedPersonalCode) {
  const auth = authorizeDirector(submittedName, submittedPersonalCode);

  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  let sheet;

  try {
    sheet = findApplicationsSheet();
  } catch (error) {
    return { success: false, error: error.message };
  }

  // Last dates the director picked, so the dashboard's date pickers
  // are prefilled instead of starting blank every visit. Dates from
  // a previous year are dropped: this runs every year, and last
  // cycle's dates must never prefill (or go out) in a new cycle.
  const storedDate = (property) => {
    const value = PropertiesService.getScriptProperties().getProperty(property) || '';
    return parsePickedDate(value) ? value : '';
  };
  const trainingDate = storedDate(TRAINING_DATE_PROPERTY);
  const replyDeadline = storedDate(REPLY_DEADLINE_PROPERTY);
  const w4Deadline = storedDate(W4_SS_DEADLINE_PROPERTY);
  const referenceDeadline = storedDate(REFERENCE_DEADLINE_PROPERTY);

  // Early in the year the new tab may not exist yet — that's an
  // empty state for the dashboard to explain, not an error.
  if (!sheet) {
    return {
      success: true,
      tabName: getCurrentApplicationsTabName(),
      applications: [],
      tabMissing: true,
      trainingDate: trainingDate,
      replyDeadline: replyDeadline,
      w4Deadline: w4Deadline,
      referenceDeadline: referenceDeadline,
    };
  }

  const columnIndexes = getColumnIndexes(sheet);
  const missing = missingApplicationHeaders(columnIndexes, Object.keys(APPLICATIONS_HEADERS));

  if (missing.length > 0) {
    return { success: false, error: missingHeadersError(missing) };
  }

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return {
      success: true,
      tabName: sheet.getName(),
      applications: [],
      trainingDate: trainingDate,
      replyDeadline: replyDeadline,
      w4Deadline: w4Deadline,
      referenceDeadline: referenceDeadline,
    };
  }

  const rows = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();

  const applications = rows
    .map((row) => buildApplicationEntry(columnIndexes, row))
    .filter((entry) => entry.firstName || entry.lastName)
    .sort((a, b) => a.firstName.localeCompare(b.firstName));

  return {
    success: true,
    tabName: sheet.getName(),
    applications: applications,
    trainingDate: trainingDate,
    replyDeadline: replyDeadline,
    w4Deadline: w4Deadline,
    referenceDeadline: referenceDeadline,
  };
}

/**
 * Updates one applicant's editable tracking fields (matched by email,
 * the sheet's own unique key), leaving every other column untouched.
 * updates is an object using the same field names buildApplicationEntry
 * returns — anything not in the editable list below is ignored.
 * Director-only.
 */
function updateApplication(submittedName, submittedPersonalCode, targetEmail, updates) {
  const auth = authorizeDirector(submittedName, submittedPersonalCode);

  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  if (!targetEmail) {
    return { success: false, error: 'An applicant email is required.' };
  }

  let sheet;

  try {
    sheet = getApplicationsSheet();
  } catch (error) {
    return { success: false, error: error.message };
  }

  const columnIndexes = getColumnIndexes(sheet);
  const emailColumnIndex = columnIndexes[APPLICATIONS_HEADERS.email];

  if (emailColumnIndex === undefined) {
    return { success: false, error: 'The Applications sheet must have an "Email" header.' };
  }

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return { success: false, error: 'Applicant not found.' };
  }

  const emails = sheet.getRange(2, emailColumnIndex + 1, lastRow - 1, 1).getValues();
  const trimmedTargetEmail = String(targetEmail).trim().toLowerCase();
  let rowNumber = null;

  for (let i = 0; i < emails.length; i++) {
    if (String(emails[i][0]).trim().toLowerCase() === trimmedTargetEmail) {
      rowNumber = i + 2;
      break;
    }
  }

  if (!rowNumber) {
    return { success: false, error: 'Applicant not found.' };
  }

  const editableHeaders = {
    missingDocuments: APPLICATIONS_HEADERS.missingDocuments,
    acceptDecline: APPLICATIONS_HEADERS.acceptDecline,
    ss: APPLICATIONS_HEADERS.ss,
    w4Forms: APPLICATIONS_HEADERS.w4Forms,
  };

  const missingEditable = Object.keys(updates || {})
    .filter((field) => editableHeaders[field] !== undefined && columnIndexes[editableHeaders[field]] === undefined)
    .map((field) => editableHeaders[field]);

  if (missingEditable.length > 0) {
    return { success: false, error: missingHeadersError(missingEditable) };
  }

  Object.keys(updates || {}).forEach((field) => {
    const header = editableHeaders[field];
    const columnIndex = header !== undefined ? columnIndexes[header] : undefined;

    if (columnIndex !== undefined) {
      sheet.getRange(rowNumber, columnIndex + 1).setValue(updates[field]);
    }
  });

  return { success: true, message: 'Application updated.' };
}

/**
 * Pulls First Name + Last Name + Time from the current year's
 * Applications tab and writes SCHEDULED_SIGN_IN_HEADER/
 * SCHEDULED_SIGN_OUT_HEADER on the attendance roster for whoever
 * matches by full name — those columns are created automatically the
 * first time this runs. Anyone whose Time doesn't parse, or whose name
 * doesn't match an existing attendance roster row, is skipped (and
 * listed) rather than guessed at. Director-only.
 *
 * ONE-TIME SETUP: run createApplicationsScheduleSyncTrigger() once to
 * keep this in sync automatically as new applicants are added
 * (approved) through the season.
 */
function syncScheduledTimes(submittedName, submittedPersonalCode) {
  const auth = authorizeDirector(submittedName, submittedPersonalCode);

  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  try {
    return performScheduledTimesSync(getApplicationsSheet(), auth.sheet);
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * The actual sync logic, shared between syncScheduledTimes (director-
 * authenticated, reachable from the web app) and
 * runScheduledApplicationsSync (the unattended trigger below, which
 * has no director to authenticate as).
 */
function performScheduledTimesSync(applicationsSheet, attendanceSheet) {
  const columnIndexes = getColumnIndexes(applicationsSheet);
  const firstNameIndex = columnIndexes[APPLICATIONS_HEADERS.firstName];
  const lastNameIndex = columnIndexes[APPLICATIONS_HEADERS.lastName];
  const timeIndex = columnIndexes[APPLICATIONS_HEADERS.time];

  if (firstNameIndex === undefined || lastNameIndex === undefined || timeIndex === undefined) {
    return {
      success: false,
      error: 'The Applications sheet must have "First Name", "Last Name", and "Time" headers.',
    };
  }

  const lastRow = applicationsSheet.getLastRow();

  if (lastRow < 2) {
    return { success: true, updatedNames: [], skippedNames: [] };
  }

  const rows = applicationsSheet
    .getRange(2, 1, lastRow - 1, applicationsSheet.getLastColumn())
    .getValues();

  const attendanceColumnIndexes = getColumnIndexes(attendanceSheet);
  const attendanceNameIndex = attendanceColumnIndexes.Name;

  const attendanceLastRow = attendanceSheet.getLastRow();
  const attendanceNames =
    attendanceLastRow >= 2
      ? attendanceSheet.getRange(2, attendanceNameIndex + 1, attendanceLastRow - 1, 1).getValues()
      : [];

  const attendanceRowByLowerName = {};

  attendanceNames.forEach((row, index) => {
    const name = String(row[0]).trim();

    if (name) {
      attendanceRowByLowerName[name.toLowerCase()] = index + 2;
    }
  });

  let scheduledSignInIndex = attendanceColumnIndexes[SCHEDULED_SIGN_IN_HEADER];
  let scheduledSignOutIndex = attendanceColumnIndexes[SCHEDULED_SIGN_OUT_HEADER];

  if (scheduledSignInIndex === undefined) {
    attendanceSheet.getRange(1, attendanceSheet.getLastColumn() + 1).setValue(SCHEDULED_SIGN_IN_HEADER);
    scheduledSignInIndex = attendanceSheet.getLastColumn() - 1;
  }

  if (scheduledSignOutIndex === undefined) {
    attendanceSheet.getRange(1, attendanceSheet.getLastColumn() + 1).setValue(SCHEDULED_SIGN_OUT_HEADER);
    scheduledSignOutIndex = attendanceSheet.getLastColumn() - 1;
  }

  const updatedNames = [];
  const skippedNames = [];

  rows.forEach((row) => {
    const firstName = String(row[firstNameIndex]).trim();
    const lastName = String(row[lastNameIndex]).trim();

    if (!firstName && !lastName) {
      return;
    }

    const fullName = `${firstName} ${lastName}`.trim();
    const timeRange = parseTimeRange(row[timeIndex]);
    const attendanceRowNumber = attendanceRowByLowerName[fullName.toLowerCase()];

    if (!timeRange || !attendanceRowNumber) {
      skippedNames.push(fullName);
      return;
    }

    attendanceSheet.getRange(attendanceRowNumber, scheduledSignInIndex + 1).setValue(timeRange.startText);
    attendanceSheet.getRange(attendanceRowNumber, scheduledSignOutIndex + 1).setValue(timeRange.endText);
    updatedNames.push(fullName);
  });

  invalidateRosterCache();

  return { success: true, updatedNames: updatedNames, skippedNames: skippedNames };
}

/**
 * Run this once to keep schedules synced automatically through the
 * season as applicants are added. Safe to run again later.
 */
function createApplicationsScheduleSyncTrigger() {
  ScriptApp.getProjectTriggers().forEach((trigger) => {
    if (trigger.getHandlerFunction() === 'runScheduledApplicationsSync') {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  ScriptApp.newTrigger('runScheduledApplicationsSync').timeBased().everyHours(6).create();
}

/**
 * Trigger-only entry point — syncScheduledTimes() takes director
 * credentials since it's also reachable from the web app, but a
 * time-based trigger has no one to authenticate as. This runs as the
 * script's own deploying identity instead, the same as every other
 * trigger in this project (AutoSignOut.gs, WeeklyReport.gs).
 */
function runScheduledApplicationsSync() {
  const sheet = findApplicationsSheet();

  // No tab for this year yet — nothing to sync, and not an error
  // worth failing the trigger (and emailing about) every 6 hours.
  if (!sheet) {
    return;
  }

  performScheduledTimesSync(sheet, getAttendanceSheet());
}

/**
 * Emails each not-yet-sent applicant their offer letter, using this
 * year's Applications tab, and marks their Sent column "sent" once the
 * email goes out — so this is safe to run again without re-sending
 * anyone. Ported from the original standalone HR onboarding script
 * that this feature replaces. Director-only.
 *
 * trainingDateIso and replyDeadlineIso ("yyyy-mm-dd") are the
 * training date and reply-by deadline the director picked in the
 * dashboard; the training weekday in the letter is derived from
 * the picked date. Anyone already sent, already Accept/Decline,
 * missing a required field, or sharing an email with an earlier
 * row is skipped with the reason reported, never sent an
 * incomplete letter.
 */
function sendOfferLetterEmails(submittedName, submittedPersonalCode, trainingDateIso, replyDeadlineIso, w4DeadlineIso, referenceDeadlineIso) {
  const auth = authorizeDirector(submittedName, submittedPersonalCode);

  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  const trainingDate = formatTrainingDate(trainingDateIso);

  if (!trainingDate) {
    return {
      success: false,
      error: 'Pick this year\'s training date in the dashboard before sending offer letters.',
    };
  }

  const replyDeadline = formatReplyDeadline(replyDeadlineIso);

  if (!replyDeadline) {
    return {
      success: false,
      error: 'Pick this year\'s reply-by date in the dashboard before sending offer letters.',
    };
  }

  const w4Deadline = formatDeadline(w4DeadlineIso);

  if (!w4Deadline) {
    return {
      success: false,
      error: 'Pick this year\'s W-4/SS deadline in the dashboard before sending offer letters.',
    };
  }

  const referenceDeadline = formatDeadline(referenceDeadlineIso);

  if (!referenceDeadline) {
    return {
      success: false,
      error: 'Pick this year\'s reference deadline in the dashboard before sending offer letters.',
    };
  }

  if (parsePickedDate(replyDeadlineIso) > parsePickedDate(trainingDateIso)) {
    return {
      success: false,
      error: 'The reply-by date is after the training date. Pick a reply-by date on or before training.',
    };
  }

  let sheet;

  try {
    sheet = getApplicationsSheet();
  } catch (error) {
    return { success: false, error: error.message };
  }

  const columnIndexes = getColumnIndexes(sheet);
  const missing = missingApplicationHeaders(columnIndexes, Object.keys(APPLICATIONS_HEADERS));

  if (missing.length > 0) {
    return { success: false, error: missingHeadersError(missing) };
  }

  // Remember the picked date so the dashboard prefills it next time.
  PropertiesService.getScriptProperties().setProperty(TRAINING_DATE_PROPERTY, String(trainingDateIso).trim());
  PropertiesService.getScriptProperties().setProperty(REPLY_DEADLINE_PROPERTY, String(replyDeadlineIso).trim());
  PropertiesService.getScriptProperties().setProperty(W4_SS_DEADLINE_PROPERTY, String(w4DeadlineIso).trim());
  PropertiesService.getScriptProperties().setProperty(REFERENCE_DEADLINE_PROPERTY, String(referenceDeadlineIso).trim());

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return { success: true, sentTo: [], skipped: [] };
  }

  const rows = sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).getValues();
  const year = new Date().getFullYear();

  const sentTo = [];
  const skipped = [];
  const seenEmails = {};

  rows.forEach((row, index) => {
    const firstName = String(row[columnIndexes[APPLICATIONS_HEADERS.firstName]]).trim();
    const lastName = String(row[columnIndexes[APPLICATIONS_HEADERS.lastName]]).trim();
    const applicant = `${firstName} ${lastName}`.trim();

    if (!applicant) {
      return;
    }

    const sent = row[columnIndexes[APPLICATIONS_HEADERS.sent]];

    if (sent && String(sent).trim().toLowerCase() === 'sent') {
      return;
    }

    const acceptDecline = String(row[columnIndexes[APPLICATIONS_HEADERS.acceptDecline]]).trim();

    if (acceptDecline) {
      skipped.push(`${applicant} (already marked ${acceptDecline})`);
      return;
    }

    const email = row[columnIndexes[APPLICATIONS_HEADERS.email]];

    if (!isValidEmail(email)) {
      skipped.push(`${applicant} (invalid/missing email)`);
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    if (seenEmails[normalizedEmail]) {
      skipped.push(`${applicant} (duplicate email)`);
      return;
    }

    seenEmails[normalizedEmail] = true;

    const title = row[columnIndexes[APPLICATIONS_HEADERS.title]];
    const date = row[columnIndexes[APPLICATIONS_HEADERS.dateInformation]];
    const time = row[columnIndexes[APPLICATIONS_HEADERS.time]];
    const rate = row[columnIndexes[APPLICATIONS_HEADERS.rate]];
    const paidHours = row[columnIndexes[APPLICATIONS_HEADERS.paidHours]];
    const volunteerHours = row[columnIndexes[APPLICATIONS_HEADERS.volunteerHours]];
    const missingDocuments = row[columnIndexes[APPLICATIONS_HEADERS.missingDocuments]];

    const requiredFields = {
      Title: title,
      'Date Information': date,
      Time: time,
      Rate: rate,
      'Paid Hours': paidHours,
      'Volunteer Hours': volunteerHours,
    };
    const blankFields = Object.keys(requiredFields).filter(
      (field) => requiredFields[field] === '' || requiredFields[field] === null || requiredFields[field] === undefined
    );

    if (blankFields.length > 0) {
      skipped.push(`${applicant} (missing ${blankFields.join(', ')})`);
      return;
    }

    const subject = `${year} Summer Paradise Offer Letter - ${title}`;
    const plainTextBody = `Dear ${applicant},



      It is our pleasure to extend the following position to you on behalf of Summer Paradise ${year}.

      Title: ${title}
      Date: ${date}
      Time: ${time}
      Hourly Rate: ${rate}
      Paid Hours per Week: ${paidHours}
      Volunteer Hours per Week: ${volunteerHours}
      Missing Documents: ${missingDocuments}

      If you would like to accept this position, please reply to this email by ${replyDeadline} (Choices: Accept or Decline). Please be professional and do not discuss your salary with others.

      Please reserve ${trainingDate} from ${OFFER_LETTER_TRAINING_TIME} for job-related training at ${OFFER_LETTER_TRAINING_LOCATION}. Lunch will be provided.

      If you received and accepted the full time or part time pay position, please also fill out the https://www.irs.gov/pub/irs-pdf/fw4.pdf along with a copy of the social security card by ${w4Deadline}.

      Instruction on submitting the w4 form and Social Security Card:
      1) Fill out and save the w4 form as Last name, First name w4
      2) Save the social security card as Last name, First name SS
      3) Attach the above two files by replying to this email when you accept or decline the position offer.

      If you are missing reference form, please reach out to your references and have them to submit it by ${referenceDeadline}. They can search ${TIMESHEET_REPORT_EMAIL} to look for the original reference email sent to them when you submitted the application.

      All other missing forms submit it ASAP, and no later than ${referenceDeadline}.

      Please do not hesitate to reach out with any questions. May God prepare your servant's heart to glorify His name and demonstrate His faithfulness this summer.



      God Bless,
      SP Leadership Team`;

    const htmlBody = plainTextBody
      .replace(/\n/g, '<br>')
      .replace(
        'https://www.irs.gov/pub/irs-pdf/fw4.pdf',
        '<a href="https://www.irs.gov/pub/irs-pdf/fw4.pdf">w4 form</a>'
      )
      .replace(
        OFFER_LETTER_ATTENDANCE_FORM_URL,
        `<a href="${OFFER_LETTER_ATTENDANCE_FORM_URL}">attendance form</a>`
      );

    GmailApp.sendEmail(email, subject, plainTextBody, {
      name: OFFER_LETTER_SENDER_NAME,
      htmlBody: htmlBody,
    });

    sheet.getRange(index + 2, columnIndexes[APPLICATIONS_HEADERS.sent] + 1).setValue('sent');
    sentTo.push(applicant);
  });

  return { success: true, sentTo: sentTo, skipped: skipped };
}

function isValidEmail(email) {
  return Boolean(email) && String(email).includes('@');
}

/**
 * Scans Gmail for unread offer-letter emails/replies and fills in the
 * Accept/Decline column for whichever applicant sent each reply,
 * matched by email address. Ported from the original standalone HR
 * onboarding script — director-triggered version, reachable from the
 * web app.
 *
 * ONE-TIME SETUP: run createOfferRepliesCheckTrigger() once to keep
 * this running automatically through the season.
 */
function checkOfferReplies(submittedName, submittedPersonalCode) {
  const auth = authorizeDirector(submittedName, submittedPersonalCode);

  if (!auth.authorized) {
    return { success: false, error: auth.error };
  }

  try {
    return performOfferRepliesCheck(getApplicationsSheet());
  } catch (error) {
    return { success: false, error: error.message };
  }
}

/**
 * Trigger-only entry point — same reasoning as
 * runScheduledApplicationsSync above.
 */
function runScheduledOfferRepliesCheck() {
  const sheet = findApplicationsSheet();

  if (!sheet) {
    return;
  }

  performOfferRepliesCheck(sheet);
}

/**
 * The actual reply-scanning logic, shared between checkOfferReplies
 * (director-authenticated) and runScheduledOfferRepliesCheck (the
 * unattended trigger).
 */
function performOfferRepliesCheck(applicationsSheet) {
  const columnIndexes = getColumnIndexes(applicationsSheet);
  const emailColumnIndex = columnIndexes[APPLICATIONS_HEADERS.email];
  const acceptDeclineColumnIndex = columnIndexes[APPLICATIONS_HEADERS.acceptDecline];

  if (emailColumnIndex === undefined || acceptDeclineColumnIndex === undefined) {
    return {
      success: false,
      error: 'The Applications sheet must have "Email" and "Accept/Decline" headers.',
    };
  }

  const year = new Date().getFullYear();
  const updatedEmails = [];

  // The very first offer letter's own thread has no "Re:" prefix yet —
  // skip its first message (the offer letter itself, sent by us) and
  // only look at replies after it. Every subsequent thread already
  // carries "Re:" and every message in it is a reply worth checking.
  const originalThreads = GmailApp.search(`is:unread subject:"${year} Summer Paradise Offer Letter"`);
  updatedEmails.push(
    ...processOfferThreads(originalThreads, 1, applicationsSheet, emailColumnIndex, acceptDeclineColumnIndex)
  );

  const replyThreads = GmailApp.search(`is:unread subject:"Re: ${year} Summer Paradise Offer Letter"`);
  updatedEmails.push(
    ...processOfferThreads(replyThreads, 0, applicationsSheet, emailColumnIndex, acceptDeclineColumnIndex)
  );

  return { success: true, updatedEmails: updatedEmails };
}

/**
 * Walks every message (from startIndex onward) in each thread, applies
 * populateAcceptDecline's match, and marks the thread read once a
 * message is matched with no attachments — mirroring the original
 * script's message-by-message behavior exactly, including its
 * one quirk: a thread can still end up marked read even if a LATER
 * message in it carries an attachment, as long as an EARLIER message
 * in the same thread matched cleanly first.
 */
function processOfferThreads(threads, startIndex, sheet, emailColumnIndex, acceptDeclineColumnIndex) {
  const updatedEmails = [];

  threads.forEach((thread) => {
    const messages = thread.getMessages();

    for (let i = startIndex; i < messages.length; i++) {
      const message = messages[i];
      const fromSender = message.getFrom();
      const emailMatch = fromSender.match(/<(.+?)>/);
      const senderEmail = emailMatch ? emailMatch[1].trim().toLowerCase() : fromSender.trim().toLowerCase();

      let plainBody = message.getPlainBody().toLowerCase();
      plainBody = plainBody.split('\non ')[0].split('\nfrom:')[0];

      const matched = applyAcceptDecline(sheet, emailColumnIndex, acceptDeclineColumnIndex, plainBody, senderEmail);

      if (matched) {
        updatedEmails.push(senderEmail);
      }

      if (message.getAttachments().length === 0 && matched) {
        thread.markRead();
      }
    }
  });

  return updatedEmails;
}

/**
 * Finds the applicant row matching senderEmail and sets Accept/Decline
 * based on whether the reply's body contains "accept" or "decline".
 * Returns true if a row was matched (regardless of which word was
 * found), false otherwise.
 */
function applyAcceptDecline(sheet, emailColumnIndex, acceptDeclineColumnIndex, plainBody, senderEmail) {
  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return false;
  }

  const emails = sheet.getRange(2, emailColumnIndex + 1, lastRow - 1, 1).getValues();

  for (let i = 0; i < emails.length; i++) {
    const emailInSheet = String(emails[i][0]).trim().toLowerCase();

    if (emailInSheet !== senderEmail) {
      continue;
    }

    // Whole words only: "unacceptable" must not read as Accept.
    // A reply containing both is ambiguous — leave it for a human
    // instead of guessing.
    const saysAccept = /\baccept(?:s|ed|ing)?\b/.test(plainBody);
    const saysDecline = /\bdecline(?:s|d)?\b|\bdeclining\b/.test(plainBody);

    if (saysAccept && !saysDecline) {
      sheet.getRange(i + 2, acceptDeclineColumnIndex + 1).setValue('Accept');
      return true;
    }

    if (saysDecline && !saysAccept) {
      sheet.getRange(i + 2, acceptDeclineColumnIndex + 1).setValue('Decline');
      return true;
    }

    break;
  }

  return false;
}

/**
 * Run this once to keep offer-reply checking running automatically
 * through the season. Safe to run again later.
 */
function createOfferRepliesCheckTrigger() {
  ScriptApp.getProjectTriggers().forEach((trigger) => {
    if (trigger.getHandlerFunction() === 'runScheduledOfferRepliesCheck') {
      ScriptApp.deleteTrigger(trigger);
    }
  });

  ScriptApp.newTrigger('runScheduledOfferRepliesCheck').timeBased().everyHours(1).create();
}
