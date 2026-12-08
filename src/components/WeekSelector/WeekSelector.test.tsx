import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WeekSelector from './WeekSelector.tsx';

const WEEKS = [
  { weekNumber: 1, year: 2026, label: 'Week 1 (9/28 - 10/3)' },
  { weekNumber: 2, year: 2026, label: 'Week 2 (10/5 - 10/10)' },
];

const TWO_YEARS = [
  ...WEEKS,
  { weekNumber: 3, year: 2027, label: 'Week 1 (6/28 - 7/3)' },
  { weekNumber: 4, year: 2027, label: 'Week 2 (7/5 - 7/10)' },
];

describe('WeekSelector', () => {
  it('renders nothing without weeks', () => {
    expect(render(<WeekSelector availableWeeks={[]} onSelect={() => {}} />).container).toBeEmptyDOMElement();
    expect(render(<WeekSelector availableWeeks={undefined} onSelect={() => {}} />).container).toBeEmptyDOMElement();
  });

  it('renders a button per week and marks the current one', () => {
    render(<WeekSelector availableWeeks={WEEKS} currentWeekNumber={2} onSelect={() => {}} />);

    expect(screen.getByRole('button', { name: 'Week 2 (10/5 - 10/10)' })).toHaveClass('week-button', 'active');
    expect(screen.getByRole('button', { name: 'Week 1 (9/28 - 10/3)' })).not.toHaveClass('active');
  });

  it('calls onSelect with the clicked week number', async () => {
    const onSelect = vi.fn();
    render(<WeekSelector availableWeeks={WEEKS} currentWeekNumber={2} onSelect={onSelect} />);

    await userEvent.click(screen.getByRole('button', { name: 'Week 1 (9/28 - 10/3)' }));

    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("shows a button per year and only the current week's year's weeks", () => {
    render(<WeekSelector availableWeeks={TWO_YEARS} currentWeekNumber={2} onSelect={() => {}} />);

    expect(screen.getByRole('button', { name: '2026' })).toHaveClass('active');
    expect(screen.getByRole('button', { name: '2027' })).not.toHaveClass('active');
    expect(screen.getByRole('button', { name: 'Week 2 (10/5 - 10/10)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Week 1 (6/28 - 7/3)' })).not.toBeInTheDocument();
  });

  it("selects another year's most recent week when that year is clicked", async () => {
    const onSelect = vi.fn();
    render(<WeekSelector availableWeeks={TWO_YEARS} currentWeekNumber={2} onSelect={onSelect} />);

    await userEvent.click(screen.getByRole('button', { name: '2027' }));
    expect(onSelect).toHaveBeenCalledWith(4);

    onSelect.mockClear();
    await userEvent.click(screen.getByRole('button', { name: '2026' }));
    expect(onSelect).not.toHaveBeenCalled();
  });
});
