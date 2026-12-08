import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WorkHoursCard from './WorkHoursCard.tsx';

const ENTRY = { name: 'Jane Doe', workHours: '9:00 AM - 3:00 PM', startTime: '09:00', endTime: '15:00', maxWeeklyHours: 20 };

describe('WorkHoursCard', () => {
  it('fills in the current start and end times', () => {
    render(<WorkHoursCard entry={ENTRY} onSave={vi.fn()} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);

    expect(screen.getByLabelText('Start Time')).toHaveValue('09:00');
    expect(screen.getByLabelText('End Time')).toHaveValue('15:00');
  });

  it('warns when the current Work Hours could not be read', () => {
    render(
      <WorkHoursCard entry={{ ...ENTRY, workHours: 'mornings', startTime: '', endTime: '' }} onSave={vi.fn()} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />
    );

    expect(screen.getByText('Current value "mornings" isn\'t in a recognized format. Saving replaces it.')).toBeInTheDocument();
  });

  it('does not warn for a readable value or an empty one', () => {
    const { rerender } = render(<WorkHoursCard entry={ENTRY} onSave={vi.fn()} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);
    expect(screen.queryByText(/isn't in a recognized format/)).not.toBeInTheDocument();

    rerender(<WorkHoursCard entry={{ ...ENTRY, workHours: null, startTime: '', endTime: '' }} onSave={vi.fn()} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);
    expect(screen.queryByText(/isn't in a recognized format/)).not.toBeInTheDocument();
  });

  it('saves the edited times', async () => {
    const onSave = vi.fn().mockResolvedValue({ success: true });
    render(<WorkHoursCard entry={ENTRY} onSave={onSave} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);

    await userEvent.clear(screen.getByLabelText('End Time'));
    await userEvent.type(screen.getByLabelText('End Time'), '16:30');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith('Jane Doe', '09:00', '16:30');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('shows the error when saving fails', async () => {
    const onSave = vi.fn().mockResolvedValue({ success: false, error: 'End time must be after start time.' });
    render(<WorkHoursCard entry={ENTRY} onSave={onSave} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('End time must be after start time.')).toHaveClass('error');
  });

  it('clears the work hours', async () => {
    const onSave = vi.fn().mockResolvedValue({ success: true });
    render(<WorkHoursCard entry={ENTRY} onSave={onSave} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);

    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(onSave).toHaveBeenCalledWith('Jane Doe', '', '');
    expect(await screen.findByText('Cleared.')).toBeInTheDocument();
    expect(screen.getByLabelText('Start Time')).toHaveValue('');
  });

  it('disables Clear when there is nothing to clear', () => {
    render(<WorkHoursCard entry={{ ...ENTRY, workHours: null, startTime: '', endTime: '' }} onSave={vi.fn()} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);

    expect(screen.getByRole('button', { name: 'Clear' })).toBeDisabled();
  });

  it('fills in the current max weekly hours, or leaves it blank when there is none', () => {
    const { unmount } = render(<WorkHoursCard entry={ENTRY} onSave={vi.fn()} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);
    expect(screen.getByLabelText('Max Weekly Hours')).toHaveValue(20);
    unmount();

    render(<WorkHoursCard entry={{ ...ENTRY, maxWeeklyHours: null }} onSave={vi.fn()} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />);
    expect(screen.getByLabelText('Max Weekly Hours')).toHaveValue(null);
  });

  it('saves a changed max along with the work hours', async () => {
    const onSave = vi.fn().mockResolvedValue({ success: true });
    const onSaveMaxWeeklyHours = vi.fn().mockResolvedValue({ success: true });
    render(<WorkHoursCard entry={ENTRY} onSave={onSave} onSaveMaxWeeklyHours={onSaveMaxWeeklyHours} viewMode="card" />);

    await userEvent.clear(screen.getByLabelText('Max Weekly Hours'));
    await userEvent.type(screen.getByLabelText('Max Weekly Hours'), '25');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith('Jane Doe', '09:00', '15:00');
    expect(onSaveMaxWeeklyHours).toHaveBeenCalledWith('Jane Doe', '25');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('clears the max when the box is emptied and saved', async () => {
    const onSaveMaxWeeklyHours = vi.fn().mockResolvedValue({ success: true });
    render(
      <WorkHoursCard
        entry={ENTRY}
        onSave={vi.fn().mockResolvedValue({ success: true })}
        onSaveMaxWeeklyHours={onSaveMaxWeeklyHours}
        viewMode="card"
      />
    );

    await userEvent.clear(screen.getByLabelText('Max Weekly Hours'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSaveMaxWeeklyHours).toHaveBeenCalledWith('Jane Doe', '');
  });

  it('does not re-save an unchanged max', async () => {
    const onSaveMaxWeeklyHours = vi.fn();
    render(
      <WorkHoursCard
        entry={ENTRY}
        onSave={vi.fn().mockResolvedValue({ success: true })}
        onSaveMaxWeeklyHours={onSaveMaxWeeklyHours}
        viewMode="card"
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(onSaveMaxWeeklyHours).not.toHaveBeenCalled();
  });

  it('shows the error when saving the max fails', async () => {
    const onSaveMaxWeeklyHours = vi.fn().mockResolvedValue({ success: false, error: 'Max weekly hours must be a number above 0.' });
    render(
      <WorkHoursCard
        entry={ENTRY}
        onSave={vi.fn().mockResolvedValue({ success: true })}
        onSaveMaxWeeklyHours={onSaveMaxWeeklyHours}
        viewMode="card"
      />
    );

    await userEvent.clear(screen.getByLabelText('Max Weekly Hours'));
    await userEvent.type(screen.getByLabelText('Max Weekly Hours'), '0');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Max weekly hours must be a number above 0.')).toHaveClass('error');
  });

  it('leaves the max alone when clearing work hours', async () => {
    const onSaveMaxWeeklyHours = vi.fn();
    render(
      <WorkHoursCard
        entry={ENTRY}
        onSave={vi.fn().mockResolvedValue({ success: true })}
        onSaveMaxWeeklyHours={onSaveMaxWeeklyHours}
        viewMode="card"
      />
    );

    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(await screen.findByText('Cleared.')).toBeInTheDocument();
    expect(onSaveMaxWeeklyHours).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Max Weekly Hours')).toHaveValue(20);
  });

  it('allows clearing an unreadable value', () => {
    render(
      <WorkHoursCard entry={{ ...ENTRY, workHours: 'mornings', startTime: '', endTime: '' }} onSave={vi.fn()} onSaveMaxWeeklyHours={vi.fn()} viewMode="card" />
    );

    expect(screen.getByRole('button', { name: 'Clear' })).toBeEnabled();
  });
});
