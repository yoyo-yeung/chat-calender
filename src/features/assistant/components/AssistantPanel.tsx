interface Props {
  expanded: boolean;
  onToggle: () => void;
}

export function AssistantPanel({ expanded, onToggle }: Props) {
  return (
    <aside
      aria-labelledby="assistant-heading"
      className="panel assistant-panel"
      data-expanded={expanded}
    >
      <div className="assistant-header">
        <span aria-hidden="true" className="assistant-mark">
          ✦
        </span>
        <h2
          id="assistant-heading"
          className={expanded ? 'assistant-title' : 'sr-only'}
        >
          DayPilot assistant
        </h2>
        <button
          className="icon-button assistant-toggle"
          aria-label={expanded ? 'Collapse assistant' : 'Expand assistant'}
          aria-expanded={expanded}
          aria-controls="assistant-content"
          onClick={onToggle}
        >
          <span aria-hidden="true">{expanded ? '›' : '‹'}</span>
        </button>
      </div>
      <div
        id="assistant-content"
        hidden={!expanded}
        className="assistant-content"
      >
        <div className="assistant-illustration" aria-hidden="true">
          <span className="assistant-bubble">✦</span>
          <span className="assistant-orbit" />
        </div>
        <p className="assistant-heading">Coming in a future release</p>
        <p className="assistant-description">
          Manage and search your schedule through conversation with an AI model
          running in your browser.
        </p>
      </div>
    </aside>
  );
}
