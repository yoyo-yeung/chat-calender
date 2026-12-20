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
    const date = new Date(value + 'T12:00:00Z');
    const step = arrowSteps[event.key];
    let next: string;
    if (step !== undefined) next = addDays(value, step);
    else if (event.key === 'Home' || event.key === 'End')
      next = addDays(
        value,
        event.key === 'Home' ? -date.getUTCDay() : 6 - date.getUTCDay(),
      );
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      const day = date.getUTCDate();
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth() + (event.key === 'PageUp' ? -1 : 1));
      const end = new Date(date);
      end.setUTCMonth(end.getUTCMonth() + 1, 0);
      date.setUTCDate(Math.min(day, end.getUTCDate()));
      next = date.toISOString().slice(0, 10);
    } else return;
    event.preventDefault();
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
      <p id="mini-calendar-keys" className="sr-only">
        Arrow keys move by day or week. Home and End move to the start or end of
        the week. Page Up and Page Down change the month.
      </p>
      <div
        className="mini-calendar-grid"
        ref={grid}
        role="group"
        aria-label="Choose a date"
        aria-describedby="mini-calendar-keys"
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
