import { addDays } from '../domain/dates';
import type { EventInput } from '../domain/event';

function dateLabel(date: string) {
  return new Date(date + 'T12:00:00Z').toLocaleDateString(undefined, {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatEventTime(event: EventInput) {
  if (event.allDay) {
    const lastDay = addDays(event.end, -1);
    return (
      (event.start === lastDay
        ? dateLabel(event.start)
        : `${dateLabel(event.start)} – ${dateLabel(lastDay)}`) + ' · All day'
    );
  }
  const start = new Date(event.start);
  const end = new Date(event.end);
  const timeOptions: Intl.DateTimeFormatOptions = {
    hour: 'numeric',
    minute: '2-digit',
  };
  const dateOptions: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  };
  return `${start.toLocaleDateString(undefined, dateOptions)}, ${start.toLocaleTimeString(undefined, timeOptions)} – ${start.toDateString() === end.toDateString() ? '' : end.toLocaleDateString(undefined, dateOptions) + ', '}${end.toLocaleTimeString(undefined, timeOptions)}`;
}
