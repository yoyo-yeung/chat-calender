import type { EventRepository } from './EventRepository';
import {
  calendarEventSchema,
  eventInputSchema,
  parseCalendarData,
  serializeCalendarData,
  type CalendarEvent,
  type Category,
} from './event';

function bounds(event: CalendarEvent): [number, number] {
  const suffix = event.allDay ? 'T00:00:00' : '';
  return [Date.parse(event.start + suffix), Date.parse(event.end + suffix)];
}

export function eventsOverlap(
  first: CalendarEvent,
  second: CalendarEvent,
): boolean {
  const [start, end] = bounds(first);
  const [otherStart, otherEnd] = bounds(second);
  return start < otherEnd && otherStart < end;
}

export function filterEvents(
  events: CalendarEvent[],
  keyword: string,
  category: Category | 'all',
): CalendarEvent[] {
  const query = keyword.trim().toLocaleLowerCase();
  return events.filter(
    (event) =>
      (category === 'all' || event.category === category) &&
      [
        event.title,
        event.description,
        event.location ?? '',
        event.category,
        ...event.tags,
      ].some((value) => value.toLocaleLowerCase().includes(query)),
  );
}

export class CalendarService {
  constructor(
    private readonly repository: EventRepository,
    private readonly createId: () => string = () => crypto.randomUUID(),
  ) {}

  list(): CalendarEvent[] {
    return this.repository.load();
  }

  get(id: string): CalendarEvent | undefined {
    return this.list().find((event) => event.id === id);
  }

  create(input: unknown): CalendarEvent {
    const data = eventInputSchema.parse(input);
    const events = this.list();
    const event = calendarEventSchema.parse({ ...data, id: this.createId() });
    if (events.some((existing) => existing.id === event.id)) {
      throw new Error('An event with this ID already exists.');
    }
    this.repository.save([...events, event]);
    return event;
  }

  update(id: string, input: unknown): CalendarEvent {
    const data = eventInputSchema.parse(input);
    const events = this.list();
    if (!events.some((event) => event.id === id))
      throw new Error('Event no longer exists.');
    const updated = calendarEventSchema.parse({ ...data, id });
    this.repository.save(
      events.map((event) => (event.id === id ? updated : event)),
    );
    return updated;
  }

  delete(id: string): void {
    const events = this.list();
    if (!events.some((event) => event.id === id))
      throw new Error('Event no longer exists.');
    this.repository.save(events.filter((event) => event.id !== id));
  }

  search(keyword: string, category: Category | 'all' = 'all'): CalendarEvent[] {
    return filterEvents(this.list(), keyword, category);
  }

  queryRange(start: Date, end: Date): CalendarEvent[] {
    if (
      !Number.isFinite(start.getTime()) ||
      !Number.isFinite(end.getTime()) ||
      start >= end
    ) {
      throw new Error('Invalid date range.');
    }
    return this.list().filter((event) => {
      const [eventStart, eventEnd] = bounds(event);
      return eventStart < end.getTime() && start.getTime() < eventEnd;
    });
  }

  findOverlaps(event: CalendarEvent): CalendarEvent[] {
    return this.list().filter(
      (other) => other.id !== event.id && eventsOverlap(event, other),
    );
  }

  exportJson(): string {
    return serializeCalendarData(this.list());
  }

  importJson(json: string): number {
    const incoming = parseCalendarData(json);
    const existing = this.list();
    const ids = new Set(existing.map((event) => event.id));
    if (incoming.some((event) => ids.has(event.id))) {
      throw new Error(
        'Import contains IDs already in your calendar. No events were imported.',
      );
    }
    this.repository.save([...existing, ...incoming]);
    return incoming.length;
  }
}
