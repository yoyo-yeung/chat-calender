export function AssistantPanel() {
  return (
    <aside
      aria-labelledby="assistant-heading"
      className="rounded-2xl border border-stone-200 bg-white p-6"
    >
      <h2 id="assistant-heading" className="text-lg font-semibold">
        DayPilot assistant
      </h2>
      <div className="mt-5 rounded-xl bg-teal-50 p-4 text-sm leading-relaxed text-teal-950">
        <p className="font-medium">Coming in a future release</p>
        <p className="mt-2">
          Manage and search your schedule through conversation with an AI model
          running in your browser.
        </p>
      </div>
    </aside>
  );
}
