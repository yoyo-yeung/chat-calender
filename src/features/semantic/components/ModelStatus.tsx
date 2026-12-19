import type { SemanticStatus } from '../domain/SemanticSearch';

export function ModelStatus({ status }: { status: SemanticStatus }) {
  if (status.phase === 'idle' && !status.detail) return null;
  const message = {
    idle: status.detail,
    loading: 'Loading local model…',
    downloading: 'Downloading public model assets…',
    searching: 'Computing embeddings locally…',
    ready: status.detail ?? 'Local model ready.',
    error: status.detail ?? 'Semantic model unavailable.',
    clearing: 'Clearing local model assets…',
  }[status.phase];
  return (
    <div className="semantic-status" role="status">
      <p>{message}</p>
      {status.phase === 'downloading' && (
        <>
          {status.detail && <p className="semantic-file">{status.detail}</p>}
          <progress
            aria-label="Model download progress"
            max={100}
            value={status.percent}
          />
          {status.percent !== undefined && (
            <span>{Math.round(status.percent)}%</span>
          )}
        </>
      )}
    </div>
  );
}
