import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type FullCalendar from '@fullcalendar/react';
import { AssistantPanel } from '../features/assistant/components/AssistantPanel';
import { RuleBasedAssistantEngine } from '../features/assistant/domain/RuleBasedAssistantEngine';
import { CalendarPanel } from '../features/calendar/components/CalendarPanel';
import { CalendarSidebar } from '../features/calendar/components/CalendarSidebar';
import { EventEditor } from '../features/calendar/components/EventEditor';
import { filterEvents } from '../features/calendar/domain/CalendarService';
import { localDate } from '../features/calendar/domain/dates';
import {
  errorMessage,
  type CalendarEvent,
  type Category,
} from '../features/calendar/domain/event';
import { STORAGE_KEY } from '../features/calendar/persistence/LocalStorageEventRepository';
import { createCalendarStore } from '../features/calendar/state/calendarStore';

function downloadJson(data: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([data], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const [store] = useState(createCalendarStore);
  const calendar = useStore(store);
  const [assistant] = useState(
    () =>
      new RuleBasedAssistantEngine(store.getState().service, () =>
        store.getState().reload(),
      ),
  );
  const calendarRef = useRef<FullCalendar>(null);
  const [selectedDate, setSelectedDate] = useState(() => localDate(new Date()));
  const [assistantOpen, setAssistantOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [editor, setEditor] = useState<{
    event?: CalendarEvent;
    date: Date;
  } | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [dark, setDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  );
  const visibleEvents = filterEvents(calendar.events, query, category);
  const blocked = calendar.storageError !== null;

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null)
        store.getState().reload();
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [store]);

  useEffect(() => {
    calendarRef.current?.getApi().updateSize();
  }, [assistantOpen]);

  function createEvent() {
    setEditor({ date: calendarRef.current?.getApi().getDate() ?? new Date() });
  }

  function editEvent(event: CalendarEvent) {
    setEditor({ event, date: new Date() });
  }

  function run(action: () => string) {
    try {
      setStatus(action());
      setError('');
    } catch (failure) {
      setError(errorMessage(failure));
      setStatus('');
    }
  }

  async function importFile(file: File) {
    try {
      const json = await file.text();
      run(() => `Imported ${calendar.importJson(json)} events.`);
    } catch (failure) {
      setError(errorMessage(failure));
      setStatus('');
    }
  }

  return (
    <div className="daypilot min-h-screen" data-theme={dark ? 'dark' : 'light'}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3 focus:text-black"
      >
        Skip to calendar
      </a>
      <header className="app-header">
        <div className="header-inner">
          <div className="flex items-center gap-3">
            <div aria-hidden="true" className="brand-mark">
              <span className="brand-calendar" />
            </div>
            <div>
              <h1 className="brand-title">DayPilot</h1>
              <p className="brand-subtitle">Personal calendar</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="privacy-status">
              <span aria-hidden="true" className="privacy-dot" /> Local to this
              browser
            </span>
            <button
              className="secondary-button theme-button"
              aria-label={dark ? 'Light theme' : 'Dark theme'}
              onClick={() => setDark(!dark)}
            >
              <span aria-hidden="true" className="theme-glyph">
                {dark ? '☀' : '☾'}
              </span>
              <span className="theme-label">
                {dark ? 'Light theme' : 'Dark theme'}
              </span>
            </button>
          </div>
        </div>
      </header>
      <div className="workspace-notices">
        {blocked && (
          <div role="alert" className="error-message mb-3">
            <p>{calendar.storageError}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button className="secondary-button" onClick={calendar.reload}>
                Retry storage
              </button>
              <button
                className="secondary-button"
                onClick={() =>
                  run(() => {
                    const raw = calendar.readRaw();
                    if (raw === null)
                      throw new Error('No stored data to download.');
                    downloadJson(raw, 'daypilot-recovery.json');
                    return 'Recovery file downloaded.';
                  })
                }
              >
                Download stored data
              </button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="error-message mb-3">
            {error}
          </p>
        )}
      </div>
      <div className="workspace" data-assistant-open={assistantOpen}>
        <CalendarSidebar
          query={query}
          category={category}
          onQuery={setQuery}
          onCategory={setCategory}
          events={visibleEvents}
          blocked={blocked}
          onCreate={createEvent}
          onEdit={editEvent}
          selectedDate={selectedDate}
          onDate={(date) => {
            calendarRef.current?.getApi().gotoDate(date);
            setSelectedDate(date);
          }}
          onImport={importFile}
          onExport={() =>
            run(() => {
              downloadJson(calendar.exportJson(), 'daypilot-calendar.json');
              return 'Calendar exported.';
            })
          }
        />
        <main id="main-content" tabIndex={-1} className="min-w-0">
          <CalendarPanel
            calendarRef={calendarRef}
            onDateChange={setSelectedDate}
            events={visibleEvents}
            onEdit={editEvent}
            onCreate={createEvent}
            empty={calendar.events.length === 0}
            blocked={blocked}
            onSamples={() =>
              run(() => `Loaded ${calendar.loadSamples()} sample events.`)
            }
          />
        </main>
        <AssistantPanel
          expanded={assistantOpen}
          engine={assistant}
          onEdit={(id) => {
            const event = store
              .getState()
              .events.find((item) => item.id === id);
            if (event) editEvent(event);
            else setError('This event no longer exists.');
          }}
          onToggle={() => setAssistantOpen((open) => !open)}
        />
      </div>
      {status && (
        <div className="notice">
          <span role="status">{status}</span>
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setStatus('')}
          >
            ×
          </button>
        </div>
      )}
      {editor && (
        <EventEditor
          {...editor}
          onClose={() => setEditor(null)}
          onSave={calendar.saveEvent}
          onDelete={calendar.deleteEvent}
        />
      )}
    </div>
  );
}
