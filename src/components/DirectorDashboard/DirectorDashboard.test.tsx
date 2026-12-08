import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DirectorDashboard from './DirectorDashboard.tsx';
import * as api from '../../api/attendanceApi.ts';

vi.mock('../../api/attendanceApi.ts', () => ({
  getDirectorView: vi.fn(),
  getWorkHoursView: vi.fn(),
  addStaff: vi.fn(),
  generatePersonalCodes: vi.fn(),
  generateReport: vi.fn(),
  getEditDayView: vi.fn(),
  updateAttendanceEntry: vi.fn(),
  updateWorkHours: vi.fn(),
  updateMaxWeeklyHours: vi.fn(),
  approveWeek: vi.fn(),
  unapproveWeek: vi.fn(),
  getApplicationsView: vi.fn(),
  updateApplication: vi.fn(),
  syncScheduledTimes: vi.fn(),
  sendOfferLetters: vi.fn(),
  checkOfferReplies: vi.fn(),
}));

const getDirectorView = api.getDirectorView as Mock;
const getWorkHoursView = api.getWorkHoursView as Mock;
const addStaff = api.addStaff as Mock;
const updateMaxWeeklyHours = api.updateMaxWeeklyHours as Mock;
const updateWorkHours = api.updateWorkHours as Mock;

const DAILY = {
  success: true,
  date: '10/12/2026',
  totalRoster: 2,
  totalSignedIn: 1,
  absentNames: ['John Smith'],
  entries: [
    { name: 'Jane Doe', signInTime: '10/12/2026 9:00:00 AM', signOutTime: null, status: 'Signed In', isLate: false, lateBy: null },
    { name: 'John Smith', signInTime: null, signOutTime: null, status: 'Not Signed In', isLate: false, lateBy: null },
  ],
};

const WORK_HOURS = {
  success: true,
  entries: [{ name: 'Jane Doe', workHours: '9:00 AM - 3:00 PM', startTime: '09:00', endTime: '15:00', maxWeeklyHours: null }],
};

function renderDashboard(onRosterChange = vi.fn()) {
  render(<DirectorDashboard names={['Alex Kim']} namesLoading={false} namesLoadFailed={false} onRosterChange={onRosterChange} />);
  return onRosterChange;
}

async function logIn() {
  await userEvent.selectOptions(screen.getByLabelText('Full Name'), 'Alex Kim');
  await userEvent.type(screen.getByLabelText('Personal Code'), '1234');
  await userEvent.click(screen.getByRole('button', { name: 'View Dashboard' }));
}

describe('DirectorDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts at the login card, listing the names it is given', () => {
    renderDashboard();

    expect(screen.getByRole('heading', { name: 'Director View' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Alex Kim' })).toBeInTheDocument();
  });

  it('asks for a name and code before checking', async () => {
    renderDashboard();

    await userEvent.click(screen.getByRole('button', { name: 'View Dashboard' }));

    expect(screen.getByText('Please select your name and enter your personal code.')).toBeInTheDocument();
    expect(getDirectorView).not.toHaveBeenCalled();
  });

  it('shows the error when login is refused', async () => {
    getDirectorView.mockResolvedValue({ success: false, error: 'This account is not authorized to view this page.' });
    renderDashboard();

    await logIn();

    expect(getDirectorView).toHaveBeenCalledWith('Alex Kim', '1234', 'daily');
    expect(await screen.findByText('This account is not authorized to view this page.')).toBeInTheDocument();
  });

  it("shows today's attendance after logging in", async () => {
    getDirectorView.mockResolvedValue(DAILY);
    renderDashboard();

    await logIn();

    expect(await screen.findByRole('heading', { name: 'Attendance — 10/12/2026' })).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
  });

  it('loads the Staff tab when it is opened', async () => {
    getDirectorView.mockResolvedValue(DAILY);
    getWorkHoursView.mockResolvedValue(WORK_HOURS);
    renderDashboard();
    await logIn();
    await screen.findByRole('heading', { name: 'Attendance — 10/12/2026' });

    await userEvent.click(screen.getByRole('button', { name: 'Staff' }));

    expect(getWorkHoursView).toHaveBeenCalledWith('Alex Kim', '1234');
    expect(screen.getByRole('heading', { name: 'Staff' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Start Time')).toHaveValue('09:00');
  });

  it('adds staff, shows them in the list and tells the app the roster changed', async () => {
    getDirectorView.mockResolvedValue(DAILY);
    getWorkHoursView.mockResolvedValue(WORK_HOURS);
    addStaff.mockResolvedValue({
      success: true,
      message: 'Added John Smith. Their personal code is A1.',
      entry: { name: 'John Smith', workHours: null, startTime: '', endTime: '', maxWeeklyHours: null },
    });
    const onRosterChange = renderDashboard();
    await logIn();
    await screen.findByRole('heading', { name: 'Attendance — 10/12/2026' });
    await userEvent.click(screen.getByRole('button', { name: 'Staff' }));
    await screen.findByLabelText('Start Time');

    await userEvent.click(screen.getByRole('button', { name: '+ Add Staff' }));
    await userEvent.type(screen.getByLabelText('Name *'), 'John Smith');
    await userEvent.type(screen.getByLabelText('Personal Code'), 'A1');
    await userEvent.click(screen.getByRole('button', { name: 'Add Staff' }));

    expect(await screen.findByText('Added John Smith. Their personal code is A1.')).toBeInTheDocument();
    expect(addStaff).toHaveBeenCalledWith('Alex Kim', '1234', expect.objectContaining({ name: 'John Smith', personalCode: 'A1' }));
    expect(screen.getAllByLabelText('Start Time')).toHaveLength(2);
    expect(onRosterChange).toHaveBeenCalledTimes(1);
  });

  it('shows the error, not a blank screen, when the Weekly tab fails to load', async () => {
    getDirectorView.mockImplementation((_name: string, _code: string, view: string) =>
      Promise.resolve(view === 'weekly' ? { success: false, error: 'No date columns yet.' } : DAILY)
    );
    renderDashboard();
    await logIn();
    await screen.findByRole('heading', { name: 'Attendance — 10/12/2026' });

    await userEvent.click(screen.getByRole('button', { name: 'Weekly' }));

    expect(await screen.findByText('No date columns yet.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Weekly Totals/ })).toBeInTheDocument();
  });

  it('saves a new max on the Staff tab and re-flags the Weekly tab against it', async () => {
    let savedMax: number | null = null;
    const weekly = () => ({
      success: true,
      weekNumber: 1,
      weekStart: '10/5/2026',
      weekEnd: '10/10/2026',
      availableWeeks: [
        { weekNumber: 1, weekStart: '10/5/2026', weekEnd: '10/10/2026', year: 2026, weekOfYear: 1, label: 'Week 1 (10/5 - 10/10)' },
      ],
      entries: [
        {
          name: 'Jane Doe',
          weekTotalHours: 22,
          weekTotalFormatted: '22 hours and 0 minutes',
          workHours: null,
          days: [],
          maxWeeklyHours: savedMax,
          overCap: savedMax !== null && 22 > savedMax,
          approval: null,
        },
      ],
    });
    getDirectorView.mockImplementation((_name, _code, view) => Promise.resolve(view === 'weekly' ? weekly() : DAILY));
    updateMaxWeeklyHours.mockImplementation(() => {
      savedMax = 20;
      return Promise.resolve({ success: true, message: 'Updated.', maxWeeklyHours: 20 });
    });
    getWorkHoursView.mockResolvedValue(WORK_HOURS);
    updateWorkHours.mockResolvedValue({ success: true, message: 'Updated.', workHours: '9:00 AM - 3:00 PM' });
    renderDashboard();
    await logIn();

    await userEvent.click(await screen.findByRole('button', { name: 'Weekly' }));
    expect(await screen.findByText('Not set')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Staff' }));
    await userEvent.type(await screen.findByLabelText('Max Weekly Hours'), '20');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(updateMaxWeeklyHours).toHaveBeenCalledWith('Alex Kim', '1234', 'Jane Doe', '20');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Weekly' }));

    expect(await screen.findByText('20 hrs/week')).toBeInTheDocument();
    expect(screen.getByText('Needs Approval')).toBeInTheDocument();
  });

  it("keeps the shown week on screen while another week loads", async () => {
    const availableWeeks = [
      { weekNumber: 1, weekStart: '9/28/2026', weekEnd: '10/3/2026', year: 2026, weekOfYear: 1, label: 'Week 1 (9/28 - 10/3)' },
      { weekNumber: 2, weekStart: '10/5/2026', weekEnd: '10/10/2026', year: 2026, weekOfYear: 2, label: 'Week 2 (10/5 - 10/10)' },
    ];
    const week = (weekNumber: number, name: string) => ({
      success: true,
      weekNumber,
      weekStart: availableWeeks[weekNumber - 1].weekStart,
      weekEnd: availableWeeks[weekNumber - 1].weekEnd,
      availableWeeks,
      entries: [
        {
          name,
          weekTotalHours: 10,
          weekTotalFormatted: '10 hours and 0 minutes',
          workHours: null,
          days: [],
          maxWeeklyHours: null,
          overCap: false,
          approval: null,
        },
      ],
    });
    let finishWeekOne: (value: unknown) => void = () => {};
    getDirectorView.mockImplementation((_name: string, _code: string, view: string, weekNumber?: number) => {
      if (view !== 'weekly') {
        return Promise.resolve(DAILY);
      }
      if (weekNumber === 1) {
        return new Promise((resolve) => {
          finishWeekOne = resolve;
        });
      }
      return Promise.resolve(week(2, 'Jane Doe'));
    });
    renderDashboard();
    await logIn();
    await userEvent.click(await screen.findByRole('button', { name: 'Weekly' }));
    expect(await screen.findByText('Jane Doe')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Week 1 (9/28 - 10/3)' }));

    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Weekly Totals — Week 2, 2026' })).toBeInTheDocument();

    finishWeekOne(week(1, 'John Smith'));

    expect(await screen.findByText('John Smith')).toBeInTheDocument();
    expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Weekly Totals — Week 1, 2026' })).toBeInTheDocument();
  });

  it('re-fetches the current tab on Refresh', async () => {
    getDirectorView.mockResolvedValue(DAILY);
    renderDashboard();
    await logIn();
    await screen.findByRole('heading', { name: 'Attendance — 10/12/2026' });

    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(getDirectorView).toHaveBeenCalledTimes(2);
    expect(getDirectorView).toHaveBeenLastCalledWith('Alex Kim', '1234', 'daily');
  });

  it('returns to the login card on Log out', async () => {
    getDirectorView.mockResolvedValue(DAILY);
    renderDashboard();
    await logIn();
    await screen.findByRole('heading', { name: 'Attendance — 10/12/2026' });

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));

    expect(screen.getByRole('heading', { name: 'Director View' })).toBeInTheDocument();
    expect(screen.getByLabelText('Personal Code')).toHaveValue('');
  });
});
