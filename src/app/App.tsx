import { AssistantPanel } from '../features/assistant/components/AssistantPanel';
import { CalendarPanel } from '../features/calendar/components/CalendarPanel';

export function App() {
  return (
    <div className="min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3"
      >
        Skip to calendar
      </a>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="grid size-10 place-items-center rounded-xl bg-teal-800 text-xl font-bold text-white"
            >
              D
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">DayPilot</h1>
              <p className="text-xs text-stone-600">Personal calendar</p>
            </div>
          </div>
          <span className="flex items-center gap-2 text-sm text-stone-600">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-teal-700"
            />
            Local to this browser
          </span>
        </div>
      </header>

      <div className="mx-auto grid max-w-screen-2xl items-start gap-5 px-4 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:py-10">
        <main id="main-content" tabIndex={-1} className="min-w-0">
          <CalendarPanel />
        </main>
        <AssistantPanel />
      </div>
    </div>
  );
}
