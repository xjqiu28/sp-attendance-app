import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ApplicationsView, { formatTrainingDatePreview } from './ApplicationsView.tsx';
import type { ActionState } from '@/hooks/useDirectorDashboard.ts';
import type { Application } from '@/api/attendanceApi.ts';

const IDLE: ActionState = { loading: false, message: null, error: null };

const APPLICANT: Application = {
  firstName: 'Jane',
  lastName: 'Doe',
  title: 'Counselor',
  dateInformation: '',
  time: '',
  rate: null,
  email: 'jane.doe@example.com',
  sent: '',
  paidHours: '',
  volunteerHours: '',
  missingDocuments: '',
  acceptDecline: '',
  ss: '',
  w4Forms: '',
};

function renderView(overrides: Partial<ComponentProps<typeof ApplicationsView>> = {}) {
  const props: ComponentProps<typeof ApplicationsView> = {
    data: {
      tabName: '2027 Applications',
      applications: [APPLICANT, { ...APPLICANT, firstName: 'John', lastName: 'Smith', email: 'john.smith@example.com' }],
    },
    loading: false,
    error: null,
    syncState: IDLE,
    onSync: vi.fn(),
    onUpdateApplication: vi.fn(),
    offerLettersState: IDLE,
    onSendOfferLetters: vi.fn(),
    offerRepliesState: IDLE,
    onCheckOfferReplies: vi.fn(),
    viewMode: 'card',
    ...overrides,
  };
  return { props, ...render(<ApplicationsView {...props} />) };
}

describe('ApplicationsView', () => {
  it('renders a card per applicant', () => {
    renderView();

    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByText('John Smith')).toBeInTheDocument();
  });

  it.each<[string, 'onSync' | 'onCheckOfferReplies']>([
    ['Sync Scheduled Times', 'onSync'],
    ['Check Replies', 'onCheckOfferReplies'],
  ])('calls the right handler for %s', async (label, handler) => {
    const { props } = renderView();

    await userEvent.click(screen.getByRole('button', { name: label }));

    expect(props[handler]).toHaveBeenCalledTimes(1);
  });

  it('blocks sending until the director picks training and reply-by dates, then confirms with weekdays', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { props } = renderView();

    expect(screen.getByRole('button', { name: 'Send Offer Letters' })).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Training date'), '2027-06-18');

    expect(screen.getByText('6/18 (Friday)')).toBeInTheDocument();
    // Still blocked until the reply-by date is picked too.
    expect(screen.getByRole('button', { name: 'Send Offer Letters' })).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Reply by date'), '2027-06-11');

    expect(screen.getByText('6/11 (Friday)')).toBeInTheDocument();
    // Still blocked until W-4/SS and reference deadlines are picked.
    expect(screen.getByRole('button', { name: 'Send Offer Letters' })).toBeDisabled();

    await userEvent.type(screen.getByLabelText('W-4/SS deadline'), '2027-06-04');
    await userEvent.type(screen.getByLabelText('Reference deadline'), '2027-06-25');

    expect(screen.getByText('6/4 (Friday)')).toBeInTheDocument();
    expect(screen.getByText('6/25 (Friday)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send Offer Letters' })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Send Offer Letters' }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('6/18 (Friday)'));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('reply by 6/11 (Friday)'));
    expect(props.onSendOfferLetters).toHaveBeenCalledWith('2027-06-18', '2027-06-11', '2027-06-04', '2027-06-25');
    confirm.mockRestore();
  });

  it('prefills the last-used training and reply-by dates and explains a missing year tab', () => {
    renderView({
      data: {
        tabName: '2027 Applications',
        applications: [],
        tabMissing: true,
        trainingDate: '2027-06-18',
        replyDeadline: '2027-06-11',
        w4Deadline: '2027-06-04',
        referenceDeadline: '2027-06-25',
      },
    });

    expect(screen.getByLabelText('Training date')).toHaveValue('2027-06-18');
    expect(screen.getByLabelText('Reply by date')).toHaveValue('2027-06-11');
    expect(screen.getByLabelText('W-4/SS deadline')).toHaveValue('2027-06-04');
    expect(screen.getByLabelText('Reference deadline')).toHaveValue('2027-06-25');
    expect(screen.getByText(/No "2027 Applications" tab yet/)).toBeInTheDocument();
  });

  it('derives the weekday from the picked date', () => {
    expect(formatTrainingDatePreview('2026-06-19')).toBe('6/19 (Friday)');
    expect(formatTrainingDatePreview('2027-06-19')).toBe('6/19 (Saturday)');
    expect(formatTrainingDatePreview('')).toBeNull();
  });

  it('disables each toolbar button with a progress label while it runs', () => {
    renderView({
      syncState: { ...IDLE, loading: true },
      offerLettersState: { ...IDLE, loading: true },
      offerRepliesState: { ...IDLE, loading: true },
    });

    expect(screen.getByRole('button', { name: 'Syncing...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sending...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Checking...' })).toBeDisabled();
  });

  it('shows each action’s success or error message', () => {
    renderView({
      syncState: { ...IDLE, message: 'Synced 2 people.' },
      offerLettersState: { ...IDLE, error: 'Not authorized.' },
      offerRepliesState: { ...IDLE, message: 'No new replies found.' },
    });

    expect(screen.getByText('Synced 2 people.')).toHaveClass('applications-sync-message', 'success');
    expect(screen.getByText('Not authorized.')).toHaveClass('applications-sync-message', 'error');
    expect(screen.getByText('No new replies found.')).toHaveClass('applications-sync-message', 'success');
  });

  it('shows a loading message instead of the cards', () => {
    renderView({ loading: true });

    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(screen.queryByText('Jane Doe')).not.toBeInTheDocument();
  });

  it('shows an error', () => {
    renderView({ data: null, error: 'Could not open the Applications sheet.' });

    expect(screen.getByText('Could not open the Applications sheet.')).toHaveClass('error');
  });
});
