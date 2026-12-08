import type { WeekOption } from '@/api/attendanceApi.ts';
import './WeekSelector.scss';

interface WeekSelectorProps {
  availableWeeks: Pick<WeekOption, 'weekNumber' | 'year' | 'label'>[] | undefined;
  currentWeekNumber?: number;
  onSelect: (weekNumber: number) => void;
}

// A row of year buttons, then the selected year's weeks. The shown
// year is always the current week's — picking another year selects
// that year's most recent week, so there's no separate year state.
export default function WeekSelector({ availableWeeks, currentWeekNumber, onSelect }: WeekSelectorProps) {
  if (!availableWeeks || availableWeeks.length === 0) {
    return null;
  }

  const years = Array.from(new Set(availableWeeks.map((week) => week.year)));
  const currentWeek = availableWeeks.find((week) => week.weekNumber === currentWeekNumber);
  const selectedYear = currentWeek ? currentWeek.year : years[years.length - 1];

  function selectYear(year: number) {
    if (year === selectedYear) {
      return;
    }

    const weeksInYear = availableWeeks!.filter((week) => week.year === year);
    onSelect(weeksInYear[weeksInYear.length - 1].weekNumber);
  }

  return (
    <>
      <div className="week-selector year-selector">
        {years.map((year) => (
          <button
            key={year}
            type="button"
            className={year === selectedYear ? 'week-button active' : 'week-button'}
            onClick={() => selectYear(year)}
          >
            {year}
          </button>
        ))}
      </div>

      <div className="week-selector">
        {availableWeeks
          .filter((week) => week.year === selectedYear)
          .map((week) => (
            <button
              key={week.weekNumber}
              type="button"
              className={week.weekNumber === currentWeekNumber ? 'week-button active' : 'week-button'}
              onClick={() => onSelect(week.weekNumber)}
            >
              {week.label}
            </button>
          ))}
      </div>
    </>
  );
}
