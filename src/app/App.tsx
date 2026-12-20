import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useStore } from 'zustand';
import type FullCalendar from '@fullcalendar/react';
import { AssistantPanel } from '../features/assistant/components/AssistantPanel';
import { createAssistantSession } from '../features/assistant/application/assistantSession';
import type { OpenRouterConnection } from '../features/assistant/openrouter/OpenRouterAssistantEngine';
import {
  OpenRouterClient,
  DEFAULT_OPENROUTER_MODEL,
} from '../features/assistant/openrouter/OpenRouterClient';
import { OpenRouterSettings } from '../features/assistant/openrouter/components/OpenRouterSettings';
import { CalendarPanel } from '../features/calendar/components/CalendarPanel';
import { CalendarSidebar } from '../features/calendar/components/CalendarSidebar';
import { EventEditor } from '../features/calendar/components/EventEditor';
import { filterEvents } from '../features/calendar/domain/CalendarService';
import { addDays, localDate } from '../features/calendar/domain/dates';
import {
  errorMessage,
  type CalendarEvent,
  type Category,
} from '../features/calendar/domain/event';
import { STORAGE_KEY } from '../features/calendar/persistence/LocalStorageEventRepository';
import { createCalendarStore } from '../features/calendar/state/calendarStore';
import {
  filterCandidates,
  searchRangeSchema,
  SemanticSearch,
  type SemanticQuery,
  type SemanticResult,
} from '../features/semantic/domain/SemanticSearch';
import { SEMANTIC_PREFERENCE_KEY } from '../features/semantic/domain/model';

function semanticEnabled() {
  try {
    return localStorage.getItem(SEMANTIC_PREFERENCE_KEY) !== 'false';
  } catch {
    return true;
  }
}

function saveSemanticPreference(enabled: boolean) {
  try {
    localStorage.setItem(SEMANTIC_PREFERENCE_KEY, String(enabled));
  } catch {
    /* Calendar search still works when settings storage is unavailable. */
  }
}

function downloadJson(data: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([data], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const [store] = useState(createCalendarStore);
  const calendar = useStore(store);
  const [semantic] = useState(
    () => new SemanticSearch(store.getState().service, semanticEnabled()),
  );
  const semanticStatus = useSyncExternalStore(
    semantic.subscribe,
    semantic.getSnapshot,
  );
  const [openRouterClient] = useState(() => new OpenRouterClient());
  const [connection, setConnection] = useState<OpenRouterConnection>({
    key: '',
    model: DEFAULT_OPENROUTER_MODEL,
  });
  const connectionRef = useRef(connection);
  const [assistantMode, setAssistantMode] = useState<'basic' | 'ai'>('basic');
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [assistantSession] = useState(() =>
    createAssistantSession(
      store.getState().service,
      () => store.getState().reload(),
      semantic,
      openRouterClient,
      () => connectionRef.current,
    ),
  );
  const calendarRef = useRef<FullCalendar>(null);
  const [selectedDate, setSelectedDate] = useState(() => localDate(new Date()));
  const [assistantOpen, setAssistantOpen] = useState(true);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [dateFilter, setDateFilter] = useState({ from: '', through: '' });
  const [semanticActive, setSemanticActive] = useState(false);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [semanticRun, setSemanticRun] = useState<{
    criteria: SemanticQuery;
    snapshot: CalendarEvent[];
    attempt: number;
    result: SemanticResult;
  } | null>(null);
  const [editor, setEditor] = useState<{
    event?: CalendarEvent;
    date: Date;
  } | null>(null);
  const [status, setStatus] = useState('');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!status || importing) return;
    const timeout = window.setTimeout(() => setStatus(''), 8000);
    return () => window.clearTimeout(timeout);
  }, [status, importing]);
  const [dark, setDark] = useState(() => {
    try {
      const preference = localStorage.getItem('daypilot.theme');
      if (preference === 'dark' || preference === 'light')
        return preference === 'dark';
    } catch {
      /* Theme remains usable if storage is blocked. */
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    try {
      localStorage.setItem('daypilot.theme', next ? 'dark' : 'light');
    } catch {
      /* Optional preference. */
    }
  }
  const blocked = calendar.storageError !== null;
  const rangeFilter = useMemo(() => {
    const { from, through } = dateFilter;
    if (!from && !through) return {};
    if (!from || !through)
      return { error: 'Choose both dates to filter by date range.' };
    if (from > through)
      return { error: 'The through date must be on or after the from date.' };
    const start = new Date(from + 'T00:00:00');
    let end: Date;
    try {
      end = new Date(addDays(through, 1) + 'T00:00:00');
      addDays(from, 0);
    } catch {
      return { error: 'Enter valid calendar dates.' };
    }
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()))
      return { error: 'Enter valid calendar dates.' };
    const range = searchRangeSchema.safeParse({
      start: start.toISOString(),
      end: end.toISOString(),
    });
    return range.success
      ? { range: range.data }
      : { error: 'Enter a valid date range.' };
  }, [dateFilter]);
  const criteria = useMemo<SemanticQuery>(
    () => ({
      keyword: query.trim(),
      category: category === 'all' ? undefined : category,
      range: rangeFilter.range,
    }),
    [query, category, rangeFilter],
  );
  const useSemantic =
    semanticActive &&
    semanticStatus.enabled &&
    Boolean(criteria.keyword) &&
    !rangeFilter.error &&
    !blocked;
  const currentRun =
    useSemantic &&
    semanticRun?.criteria === criteria &&
    semanticRun.snapshot === calendar.events &&
    semanticRun.attempt === searchAttempt
      ? semanticRun.result
      : undefined;
  const keywordEvents = useMemo(
    () =>
      filterEvents(filterCandidates(calendar.events, criteria), query, 'all'),
    [calendar.events, criteria, query],
  );
  const visibleEvents = currentRun?.events ?? keywordEvents;

  useEffect(() => {
    const sync = () => {
      const state = store.getState();
      if (!state.storageError) void semantic.sync(state.events);
    };
    sync();
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.events !== previous.events && !state.storageError) sync();
    });
    return () => {
      unsubscribe();
      semantic.stop();
    };
  }, [store, semantic]);

  useEffect(() => {
    if (!useSemantic) return;
    let cancelled = false;
    const snapshot = calendar.events;
    void semantic
      .search(criteria)
      .then((result) => {
        if (!cancelled)
          setSemanticRun({
            criteria,
            snapshot,
            attempt: searchAttempt,
            result,
          });
      })
      .catch((failure) => {
        if (!cancelled) {
          setSemanticRun({
            criteria,
            snapshot,
            attempt: searchAttempt,
            result: {
              mode: 'keyword',
              events: filterEvents(
                filterCandidates(snapshot, criteria),
                criteria.keyword,
                'all',
              ),
              note: errorMessage(failure),
            },
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [useSemantic, criteria, searchAttempt, calendar.events, semantic]);

  function toggleSemantic(enabled: boolean) {
    semantic.setEnabled(enabled);
    saveSemanticPreference(enabled);
    if (!enabled) setSemanticActive(false);
  }

  function clearSemantic() {
    setSemanticActive(false);
    saveSemanticPreference(false);
    void semantic.clear();
  }

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null)
        store.getState().reload();
      if (event.key === SEMANTIC_PREFERENCE_KEY || event.key === null) {
        const enabled = semanticEnabled();
        semantic.setEnabled(enabled);
        if (!enabled) setSemanticActive(false);
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [store, semantic]);

  useEffect(() => {
    calendarRef.current?.getApi().updateSize();
  }, [assistantOpen]);

  useEffect(() => () => assistantSession.cancel(), [assistantSession]);

  function changeAssistantMode(mode: 'basic' | 'ai') {
    if (mode === assistantMode) return;
    if (mode === 'ai' && !connectionRef.current.key) {
      setAiSettingsOpen(true);
      return;
    }
    assistantSession.reset();
    setAssistantMode(mode);
  }

  function changeOpenRouterConnection(next: OpenRouterConnection) {
    if (
      next.key === connectionRef.current.key &&
      next.model === connectionRef.current.model
    )
      return;
    connectionRef.current = next;
    setConnection(next);
    if (assistantMode === 'ai') {
      assistantSession.reset();
      setAssistantMode('basic');
    }
  }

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
    setImporting(true);
    setError('');
    setStatus('Reading calendar backup…');
    try {
      const json = await file.text();
      run(() => `Imported ${calendar.importJson(json)} events.`);
    } catch (failure) {
      setError(errorMessage(failure));
      setStatus('');
    } finally {
      setImporting(false);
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
              <p className="brand-subtitle">
                Personal calendar
                <span className="mobile-local"> · Local storage</span>
              </p>
            </div>
          </div>
          <div className="header-actions flex flex-wrap items-center gap-3">
            <span className="privacy-status">
              <span aria-hidden="true" className="privacy-dot" /> Calendar
              stored locally
            </span>
            <button
              className="secondary-button mobile-assistant-jump"
              onClick={() => {
                setAssistantOpen(true);
                requestAnimationFrame(() =>
                  document.getElementById('assistant-heading')?.focus(),
                );
              }}
            >
              Go to assistant
            </button>
            <button
              className="secondary-button"
              onClick={() => setAiSettingsOpen(true)}
            >
              AI settings
            </button>
            <button
              className="secondary-button theme-button"
              aria-label={dark ? 'Light theme' : 'Dark theme'}
              onClick={toggleTheme}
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
          onQuery={(value) => {
            setQuery(value);
            if (semanticActive) semantic.cancelSearch();
            setSemanticActive(false);
          }}
          onCategory={setCategory}
          dateFilter={dateFilter}
          onDateFilter={setDateFilter}
          rangeError={rangeFilter.error}
          semanticStatus={semanticStatus}
          semanticActive={useSemantic}
          semanticPending={useSemantic && !currentRun}
          semanticRanked={currentRun?.mode === 'semantic'}
          semanticNote={currentRun?.note}
          onSemanticSearch={() => {
            setSemanticActive(true);
            setSearchAttempt((attempt) => attempt + 1);
          }}
          onKeywordSearch={() => {
            semantic.cancelSearch();
            setSemanticActive(false);
          }}
          onToggleSemantic={toggleSemantic}
          onClearSemantic={clearSemantic}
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
          importing={importing}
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
          key={assistantMode}
          expanded={assistantOpen}
          engine={assistantSession[assistantMode]}
          mode={assistantMode}
          onBasicMode={() => changeAssistantMode('basic')}
          onAiSettings={() => setAiSettingsOpen(true)}
          redactMessage={(text) =>
            connection.key
              ? text.replaceAll(connection.key, '[redacted]')
              : text
          }
          semanticStatus={semanticStatus}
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
      {aiSettingsOpen && (
        <OpenRouterSettings
          connection={connection}
          mode={assistantMode}
          client={openRouterClient}
          onConnection={changeOpenRouterConnection}
          onMode={changeAssistantMode}
          onClose={() => setAiSettingsOpen(false)}
        />
      )}
      {editor && (
        <EventEditor
          {...editor}
          existingEvents={calendar.events}
          onClose={() => setEditor(null)}
          onSave={(input, id) => calendar.saveEvent(input, id, editor.event)}
          onDelete={(id) => calendar.deleteEvent(id, editor.event)}
        />
      )}
    </div>
  );
}
