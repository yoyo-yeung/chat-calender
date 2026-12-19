import { useRef, type KeyboardEvent } from 'react';
import { addDays, localDate } from '../domain/dates';

interface Props {
  selectedDate: string;
  onSelect: (date: string) => void;
}

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
const arrowSteps: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

export function MiniCalendar({ selectedDate, onSelect }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const selected = new Date(selectedDate + 'T12:00:00');
  const month = selected.getMonth();
  const first = new Date(selected);
  first.setDate(1);
  const last = new Date(first);
  last.setMonth(month + 1, 0);
  const offset = first.getDay();
  const cellCount = Math.ceil((offset + last.getDate()) / 7) * 7;
  const today = localDate(new Date());

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, value: string) {
    const step = arrowSteps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = addDays(value, step);
    onSelect(next);
    requestAnimationFrame(() => {
      grid.current
        ?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)
        ?.focus();
    });
  }

  return (
    <div className="mini-calendar">
      <p className="mini-calendar-title">
        {selected.toLocaleDateString(undefined, {
          month: 'long',
          year: 'numeric',
        })}
      </p>
      <div
        className="mini-calendar-grid"
        ref={grid}
        role="group"
        aria-label="Choose a date"
      >
        {weekdays.map((day) => (
          <span key={day} className="mini-weekday" title={day}>
            {day[0]}
          </span>
        ))}
        {Array.from({ length: cellCount }, (_, index) => {
          const date = new Date(first);
          date.setDate(index - offset + 1);
          const value = localDate(date);
          return (
            <button
              key={value}
              type="button"
              className="mini-day"
              data-date={value}
              data-outside={date.getMonth() !== month}
              data-today={value === today}
              aria-label={fullDate.format(date)}
              aria-current={value === today ? 'date' : undefined}
              aria-pressed={value === selectedDate}
              tabIndex={value === selectedDate ? 0 : -1}
              onClick={() => onSelect(value)}
              onKeyDown={(event) => onKeyDown(event, value)}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
