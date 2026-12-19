import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';

export function CalendarPanel() {
  return (
    <section
      aria-labelledby="calendar-heading"
      className="rounded-2xl border border-stone-200 bg-white p-3 sm:p-6"
    >
      <div className="mb-5">
        <h2
          id="calendar-heading"
          className="text-2xl font-semibold tracking-tight"
        >
          Calendar
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Browse your schedule by month, week or day.
        </p>
      </div>
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin]}
        initialView="dayGridMonth"
        headerToolbar={{
          left: 'title',
          center: '',
          right: 'today prev,next dayGridMonth,timeGridWeek,timeGridDay',
        }}
        height="auto"
        events={[]}
        dayMaxEvents
      />
    </section>
  );
}
