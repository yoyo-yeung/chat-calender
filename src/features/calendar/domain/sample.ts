import { addDays, localDate } from './dates';
import { serializeCalendarData, type CalendarEvent } from './event';

export function sampleCalendarJson(now = new Date()): string {
  const today = localDate(now);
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
      title: 'Technical interview',
      description: 'Practise system design and prepare interview questions.',
      category: 'work',
      tags: ['career', 'interview'],
      allDay: false,
      start: new Date(tomorrow + 'T10:00:00').toISOString(),
      end: new Date(tomorrow + 'T11:00:00').toISOString(),
    },
    {
      id: crypto.randomUUID(),
      title: 'Coding practice',
      description: 'Review algorithms and build portfolio skills.',
      category: 'study',
      tags: ['career', 'learning'],
      allDay: false,
      start: new Date(addDays(today, 2) + 'T14:00:00').toISOString(),
      end: new Date(addDays(today, 2) + 'T15:00:00').toISOString(),
    },
    {
      id: crypto.randomUUID(),
      title: 'Developer networking meetup',
      description: 'Meet other developers and explore career opportunities.',
      category: 'work',
      tags: ['career', 'networking'],
      allDay: false,
      start: new Date(addDays(today, 3) + 'T18:00:00').toISOString(),
      end: new Date(addDays(today, 3) + 'T19:00:00').toISOString(),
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
