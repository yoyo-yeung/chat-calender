import { createStore } from 'zustand/vanilla';
import { CalendarService } from '../domain/CalendarService';
import {
  errorMessage,
  type CalendarEvent,
  type EventInput,
} from '../domain/event';
import { sampleCalendarJson } from '../domain/sample';
import { LocalStorageEventRepository } from '../persistence/LocalStorageEventRepository';

interface CalendarState {
  service: CalendarService;
  events: CalendarEvent[];
  storageError: string | null;
  reload: () => void;
  saveEvent: (input: EventInput, id?: string, expected?: CalendarEvent) => void;
  deleteEvent: (id: string, expected?: CalendarEvent) => void;
  importJson: (json: string) => number;
  exportJson: () => string;
  loadSamples: () => number;
  readRaw: () => string | null;
}

export function createCalendarStore(
  repository = new LocalStorageEventRepository(),
) {
  const service = new CalendarService(repository);
  return createStore<CalendarState>((set) => {
    function reload() {
      try {
        set({ events: service.list(), storageError: null });
      } catch (error) {
        set({ storageError: errorMessage(error) });
      }
    }
    let initialEvents: CalendarEvent[] = [];
    let storageError: string | null = null;
    try {
      initialEvents = service.list();
    } catch (error) {
      storageError = errorMessage(error);
    }

    return {
      service,
      events: initialEvents,
      storageError,
      reload,
      saveEvent: (input, id, expected) => {
        if (id) service.update(id, input, expected);
        else service.create(input);
        reload();
      },
      deleteEvent: (id, expected) => {
        service.delete(id, expected);
        reload();
      },
      importJson: (json) => {
        const count = service.importJson(json);
        reload();
        return count;
      },
      exportJson: () => service.exportJson(),
      loadSamples: () => {
        if (service.list().length)
          throw new Error(
            'Sample events are available when your calendar is empty.',
          );
        const count = service.importJson(sampleCalendarJson());
        reload();
        return count;
      },
      readRaw: () => repository.readRaw(),
    };
  });
}
