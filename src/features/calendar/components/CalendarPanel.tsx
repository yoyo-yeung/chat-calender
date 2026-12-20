import { useMemo, type RefObject } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import { categories, type CalendarEvent } from '../domain/event';
import { localDate } from '../domain/dates';
import { formatEventTime } from './eventPresentation';

interface Props {
  calendarRef: RefObject<FullCalendar | null>;
  onDateChange: (date: string) => void;
  events: CalendarEvent[];
  onEdit: (event: CalendarEvent) => void;
  onCreate: () => void;
  onSamples: () => void;
  empty: boolean;
  blocked: boolean;
}

export function CalendarPanel({
  calendarRef,
  onDateChange,
  events,
  onEdit,
  onCreate,
  onSamples,
  empty,
  blocked,
}: Props) {
  const byId = useMemo(
    () => new Map(events.map((event) => [event.id, event])),
    [events],
  );
  const calendarEvents = useMemo(
    () =>
      events.map((event) => ({
        id: event.id,
        title: event.title,
        start: event.start,
        end: event.end,
        allDay: event.allDay,
        backgroundColor: `color-mix(in srgb, ${categories[event.category].color} 17%, var(--surface))`,
        borderColor: categories[event.category].color,
        textColor: 'var(--text)',
      })),
    [events],
  );
  return (
    <section
      aria-labelledby="calendar-heading"
      className="panel calendar-panel min-w-0"
    >
      <h2 id="calendar-heading" className="sr-only">
        Calendar
      </h2>
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin, timeGridPlugin]}
        initialView="dayGridMonth"
        headerToolbar={{
          left: 'title prev,next',
          center: '',
          right: 'today dayGridMonth,timeGridWeek,timeGridDay',
        }}
        height="auto"
        stickyHeaderDates={false}
        dayHeaderFormat={{ weekday: 'short' }}
        datesSet={({ view }) =>
          onDateChange(localDate(view.calendar.getDate()))
        }
        buttonText={{
          today: 'Today',
          month: 'Month',
          week: 'Week',
          day: 'Day',
        }}
        timeZone="local"
        eventInteractive
        eventDidMount={({ el, event }) => {
          const original = byId.get(event.id);
          if (original)
            el.setAttribute(
              'aria-label',
              `${original.title}, ${formatEventTime(original)}, ${categories[original.category].label}`,
            );
        }}
        eventDisplay="block"
        events={calendarEvents}
        eventClick={({ event }) => {
          const selected = byId.get(event.id);
          if (selected && !blocked) onEdit(selected);
        }}
        dayMaxEvents={3}
        fixedWeekCount={false}
      />
      <div className="calendar-footer">
        <span>
          {events.length} {events.length === 1 ? 'event' : 'events'} shown
        </span>
        <span>{Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
      </div>
      {!blocked && empty && (
        <div className="calendar-empty">
          <div className="empty-copy">
            <h3 className="font-semibold">Your calendar is empty</h3>
            <p className="muted mt-1 text-sm">
              Create your first event or try a sample calendar.
            </p>
          </div>
          <div className="empty-actions">
            <button className="primary-button" onClick={onCreate}>
              Create event
            </button>
            <button className="secondary-button" onClick={onSamples}>
              Load sample events
            </button>
          </div>
        </div>
      )}
      {!blocked && !empty && !events.length && (
        <p className="calendar-empty" role="status">
          No events match your filters.
        </p>
      )}
    </section>
  );
}
