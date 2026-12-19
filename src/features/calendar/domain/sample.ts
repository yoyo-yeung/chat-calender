import { addDays, localDate } from './dates';
import { serializeCalendarData, type CalendarEvent } from './event';

export function sampleCalendarJson(): string {
  const today = localDate(new Date());
  const tomorrow = addDays(today, 1);
  const events: CalendarEvent[] = [
    {
      id: crypto.randomUUID(),
      title: 'Weekly planning',
      description: 'Review priorities for the week.',
      category: 'work',
      tags: ['planning'],
      allDay: false,
      start: new Date(today + 'T09:00:00').toISOString(),
      end: new Date(today + 'T10:00:00').toISOString(),
    },
    {
      id: crypto.randomUUID(),
      title: 'Afternoon walk',
      description: '',
      category: 'health',
      tags: ['outdoors'],
      allDay: false,
      start: new Date(today + 'T16:00:00').toISOString(),
      end: new Date(today + 'T17:00:00').toISOString(),
      location: 'Local park',
    },
    {
      id: crypto.randomUUID(),
      title: 'Personal project',
      description: 'Set aside some creative time.',
      category: 'personal',
      tags: ['project'],
      allDay: true,
      start: tomorrow,
      end: addDays(tomorrow, 1),
    },
  ];
  return serializeCalendarData(events);
}
