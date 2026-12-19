import type { EventRepository } from '../domain/EventRepository';
import {
  errorMessage,
  parseCalendarData,
  serializeCalendarData,
  type CalendarEvent,
} from '../domain/event';

export const STORAGE_KEY = 'daypilot.calendar';

export class LocalStorageEventRepository implements EventRepository {
  constructor(
    private readonly getStorage: () => Storage = () => window.localStorage,
  ) {}

  readRaw(): string | null {
    try {
      return this.getStorage().getItem(STORAGE_KEY);
    } catch (error) {
      throw new Error(
        'Calendar storage could not be read: ' + errorMessage(error),
      );
    }
  }

  load(): CalendarEvent[] {
    const raw = this.readRaw();
    if (raw === null) return [];
    try {
      return parseCalendarData(raw);
    } catch (error) {
      throw new Error(
        'Stored calendar data is invalid. Existing data is preserved. ' +
          errorMessage(error),
      );
    }
  }

  save(events: CalendarEvent[]): void {
    // Refuse to overwrite an unreadable or unsupported existing calendar.
    this.load();
    const data = serializeCalendarData(events);
    try {
      this.getStorage().setItem(STORAGE_KEY, data);
    } catch (error) {
      throw new Error('Calendar could not be saved. ' + errorMessage(error));
    }
  }
}
