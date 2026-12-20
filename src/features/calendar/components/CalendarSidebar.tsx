import { useMemo, useState, type ChangeEvent } from 'react';
import { categories, type CalendarEvent, type Category } from '../domain/event';
import { formatEventTime } from './eventPresentation';
import { SEMANTIC_DOWNLOAD_NOTICE } from '../../semantic/domain/model';
import { MiniCalendar } from './MiniCalendar';
import { ModelStatus } from '../../semantic/components/ModelStatus';
import type { SemanticStatus } from '../../semantic/domain/SemanticSearch';

interface Props {
  query: string;
  category: Category | 'all';
  onQuery: (value: string) => void;
  onCategory: (value: Category | 'all') => void;
  selectedDate: string;
  onDate: (date: string) => void;
  onCreate: () => void;
  onImport: (file: File) => void;
  importing: boolean;
  onExport: () => void;
  events: CalendarEvent[];
  onEdit: (event: CalendarEvent) => void;
  blocked: boolean;
  dateFilter: { from: string; through: string };
  onDateFilter: (dates: { from: string; through: string }) => void;
  rangeError?: string;
  semanticStatus: SemanticStatus;
  semanticActive: boolean;
  semanticPending: boolean;
  semanticRanked: boolean;
  semanticNote?: string;
  onSemanticSearch: () => void;
  onKeywordSearch: () => void;
  onToggleSemantic: (enabled: boolean) => void;
  onClearSemantic: () => void;
}

export function CalendarSidebar(props: Props) {
  const [showTools, setShowTools] = useState(
    () => window.matchMedia?.('(min-width: 850px)').matches ?? true,
  );
  const [visibleCount, setVisibleCount] = useState(50);
  const listedEvents = useMemo(
    () =>
      props.semanticRanked
        ? props.events
        : [...props.events].sort((a, b) => a.start.localeCompare(b.start)),
    [props.events, props.semanticRanked],
  );
  function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) props.onImport(file);
    e.target.value = '';
  }

  return (
    <aside className="panel sidebar" aria-label="Calendar controls">
      <button
        disabled={props.blocked}
        className="primary-button new-event-button w-full"
        onClick={props.onCreate}
      >
        <span aria-hidden="true" className="new-event-plus">
          +
        </span>{' '}
        New event
      </button>
      <section
        className="sidebar-section mini-calendar-section"
        aria-label="Date navigation"
      >
        <MiniCalendar
          selectedDate={props.selectedDate}
          onSelect={props.onDate}
        />
        <label className="date-jump">
          Go to date
          <input
            type="date"
            value={props.selectedDate}
            onChange={(e) => {
              if (e.target.value) props.onDate(e.target.value);
            }}
          />
        </label>
      </section>
      <details
        className="sidebar-section"
        open={showTools}
        onToggle={(e) => setShowTools(e.currentTarget.open)}
      >
        <summary className="sidebar-tools-summary">Calendar tools</summary>
        <section className="mt-4" aria-label="Search and filters">
          <label>
            Search
            <div className="search-field">
              <span aria-hidden="true" className="search-icon" />
              <input
                type="search"
                placeholder="Title, tag, location…"
                value={props.query}
                onChange={(e) => props.onQuery(e.target.value)}
              />
            </div>
          </label>
          <div className="semantic-controls">
            <button
              className="secondary-button w-full"
              disabled={
                !props.query.trim() ||
                !props.semanticStatus.enabled ||
                props.semanticPending ||
                Boolean(props.rangeError) ||
                props.blocked
              }
              onClick={props.onSemanticSearch}
            >
              Search by meaning
            </button>
            {props.semanticActive && (
              <button
                className="secondary-button w-full"
                onClick={props.onKeywordSearch}
              >
                Return to keyword search
              </button>
            )}
            <p className="muted text-xs">{SEMANTIC_DOWNLOAD_NOTICE}</p>
            <ModelStatus status={props.semanticStatus} />
            {props.semanticPending && (
              <p className="muted text-xs" role="status">
                Showing keyword matches while searching by meaning.
              </p>
            )}
            {props.semanticNote && (
              <p className="muted text-xs" role="status">
                {props.semanticNote}
              </p>
            )}
            <details className="semantic-settings">
              <summary className="sidebar-tools-summary">
                Semantic model settings
              </summary>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={props.semanticStatus.enabled}
                  disabled={props.semanticStatus.phase === 'clearing'}
                  onChange={(event) =>
                    props.onToggleSemantic(event.target.checked)
                  }
                />
                Enable semantic search
              </label>
              <button
                className="secondary-button w-full"
                disabled={props.semanticStatus.phase === 'clearing'}
                onClick={props.onClearSemantic}
              >
                Clear model and embeddings
              </button>
            </details>
          </div>
          <details className="sidebar-section">
            <summary className="sidebar-tools-summary">
              Date range (optional)
            </summary>
            <label className="mt-2">
              From date
              <input
                type="date"
                value={props.dateFilter.from}
                onChange={(event) =>
                  props.onDateFilter({
                    ...props.dateFilter,
                    from: event.target.value,
                  })
                }
              />
            </label>
            <label className="mt-2">
              Through date
              <input
                type="date"
                value={props.dateFilter.through}
                onChange={(event) =>
                  props.onDateFilter({
                    ...props.dateFilter,
                    through: event.target.value,
                  })
                }
              />
            </label>
            {props.rangeError && (
              <p className="muted text-xs mt-2" role="status">
                {props.rangeError}
              </p>
            )}
            <button
              className="secondary-button mt-2 w-full"
              onClick={() => props.onDateFilter({ from: '', through: '' })}
            >
              Clear dates
            </button>
          </details>
          <fieldset className="category-filters">
            <legend className="section-title">Category</legend>
            <label className="checkbox-label filter-option">
              <input
                type="radio"
                name="category-filter"
                checked={props.category === 'all'}
                onChange={() => props.onCategory('all')}
              />{' '}
              All categories
            </label>
            {Object.entries(categories).map(([key, value]) => (
              <label className="checkbox-label filter-option" key={key}>
                <input
                  type="radio"
                  name="category-filter"
                  checked={props.category === key}
                  onChange={() => props.onCategory(key as Category)}
                />
                <span
                  className="category-dot"
                  style={{ background: value.color }}
                  aria-hidden="true"
                />
                {value.label}
              </label>
            ))}
          </fieldset>
        </section>
        <section className="sidebar-section" aria-labelledby="results-heading">
          <h2 id="results-heading" className="section-title">
            {props.semanticRanked ? 'Related events' : 'Events'}{' '}
            <span className="muted font-normal">({props.events.length})</span>
          </h2>
          {props.events.length === 0 ? (
            <p className="muted text-sm">No events to display.</p>
          ) : (
            <ul className="event-list">
              {listedEvents.slice(0, visibleCount).map((event) => (
                <li key={event.id}>
                  <button
                    disabled={props.blocked}
                    className="event-list-button"
                    onClick={() => props.onEdit(event)}
                  >
                    <span
                      className="category-dot"
                      style={{ background: categories[event.category].color }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">
                        {event.title}
                      </span>
                      <span className="muted block text-xs">
                        {formatEventTime(event)} ·{' '}
                        {categories[event.category].label}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {listedEvents.length > visibleCount && (
            <button
              className="secondary-button mt-2 w-full"
              onClick={() => setVisibleCount((count) => count + 50)}
            >
              Show more events
            </button>
          )}
        </section>
        <section className="sidebar-section" aria-labelledby="backup-heading">
          <h2 id="backup-heading" className="section-title">
            Calendar backup
          </h2>
          <button
            disabled={props.blocked}
            className="secondary-button w-full"
            onClick={props.onExport}
          >
            Export JSON
          </button>
          <label className="mt-3">
            Import JSON
            <input
              disabled={props.blocked || props.importing}
              type="file"
              accept=".json,application/json"
              onChange={importFile}
            />
          </label>
          <p
            className="muted mt-2 text-xs"
            role={props.importing ? 'status' : undefined}
          >
            {props.importing
              ? 'Reading backup…'
              : 'Imports merge with existing events.'}
          </p>
        </section>
      </details>
    </aside>
  );
}
