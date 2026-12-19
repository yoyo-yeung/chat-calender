import type { CalendarEvent } from './event';

export interface EventRepository {
  load(): CalendarEvent[];
  save(events: CalendarEvent[]): void;
}
