import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import type { OpenRouterConnection } from '../OpenRouterAssistantEngine';
import {
  DEFAULT_OPENROUTER_MODEL,
  type OpenRouterClient,
  OpenRouterError,
  type FreeModel,
} from '../OpenRouterClient';

interface Props {
  connection: OpenRouterConnection;
  mode: 'basic' | 'ai';
  client: OpenRouterClient;
  onConnection: (connection: OpenRouterConnection) => void;
  onMode: (mode: 'basic' | 'ai') => void;
  onClose: () => void;
}

export function OpenRouterSettings({
  connection,
  mode,
  client,
  onConnection,
  onMode,
  onClose,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [draft, setDraft] = useState('');
  const [models, setModels] = useState<FreeModel[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  const run = useCallback(
    async (operation: (signal: AbortSignal) => Promise<string>) => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setBusy(true);
      setMessage('');
      setFailed(false);
      try {
        const result = await operation(controller.signal);
        if (!controller.signal.aborted) setMessage(result);
      } catch (error) {
        if (!controller.signal.aborted) {
          setFailed(true);
          setMessage(
            error instanceof OpenRouterError
              ? error.message
              : 'Could not complete the OpenRouter settings request.',
          );
        }
      } finally {
        if (request.current === controller) {
          request.current = null;
          setBusy(false);
        }
      }
    },
    [],
  );

  const refresh = useCallback(
    () =>
      run(async (signal) => {
        const available = await client.listFreeModels(signal);
        if (!signal.aborted) setModels(available);
        return available.length
          ? `Found ${available.length} verified free text models.`
          : 'No verified free text models are currently available.';
      }),
    [client, run],
  );

  useEffect(() => {
    void refresh();
    return () => request.current?.abort();
  }, [refresh]);

  function save(event: FormEvent) {
    event.preventDefault();
    const key = draft.trim();
    if (!key) return;
    request.current?.abort();
    setBusy(false);
    onConnection({ ...connection, key });
    setDraft('');
    setFailed(false);
    setMessage('Key saved in memory for this page session.');
    if (!models.length) void refresh();
  }

  function remove() {
    request.current?.abort();
    setBusy(false);
    setDraft('');
    setFailed(false);
    onConnection({ key: '', model: DEFAULT_OPENROUTER_MODEL });
    setMessage('Key removed. Basic mode is available without a key.');
  }

  function test() {
    void run(async (signal) => {
      const allowance = await client.testConnection(connection.key, signal);
      return (
        'API key authenticated successfully. ' +
        (allowance
          ? `${allowance.remaining.toLocaleString()} of ${allowance.limit.toLocaleString()} free requests remaining today. `
          : '') +
        'Connection test did not request a completion.'
      );
    });
  }

  const selected = models.find((model) => model.id === connection.model);
  const madeSafe = Boolean(connection.key && selected && !busy);

  return (
    <dialog
      ref={dialog}
      className="editor-dialog"
      aria-labelledby="ai-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="editor-form ai-settings">
        <div className="editor-header flex items-center justify-between gap-4">
          <div>
            <h2 id="ai-settings-title" className="text-xl font-semibold">
              AI assistant settings
            </h2>
            <p className="muted mt-1 text-xs">Optional OpenRouter connection</p>
          </div>
          <button
            className="icon-button"
            aria-label="Close AI settings"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <section className="ai-disclosure">
          <p className="font-semibold">Basic mode stays on your device.</p>
          <p className="mt-1 text-sm">
            AI mode sends your prompts, recent AI conversation and relevant
            calendar event information to OpenRouter and its selected model
            provider. Calendar storage stays in your browser.
          </p>
          <p className="muted mt-2 text-xs">
            Review{' '}
            <a
              className="assistant-event-link"
              href="https://openrouter.ai/privacy"
              target="_blank"
              rel="noreferrer"
            >
              OpenRouter’s privacy policy
            </a>{' '}
            and provider settings before enabling AI.
          </p>
        </section>
        <form onSubmit={save} className="grid gap-2">
          <label>
            OpenRouter API key
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="Enter your own API key"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
          <p className="muted text-xs">
            Stored in memory only. Reloading the page removes it.{' '}
            <a
              className="assistant-event-link"
              href="https://openrouter.ai/keys"
              target="_blank"
              rel="noreferrer"
            >
              Create an OpenRouter key
            </a>
            .
          </p>
          <div className="flex flex-wrap gap-2 items-center">
            <button
              type="submit"
              className="primary-button"
              disabled={!draft.trim()}
            >
              Save key
            </button>
            <span className="muted text-xs">
              {connection.key ? 'Key saved' : 'No key saved'}
            </span>
          </div>
        </form>
        <div className="flex flex-wrap gap-2">
          <button
            className="secondary-button"
            disabled={!connection.key || busy}
            onClick={test}
          >
            Test connection
          </button>
          <button
            className="danger-button"
            disabled={!connection.key}
            onClick={remove}
          >
            Remove API key
          </button>
        </div>
        <section className="ai-model-settings">
          <label>
            Free model
            <select
              value={connection.model}
              disabled={!models.length || busy}
              onChange={(event) =>
                onConnection({ ...connection, model: event.target.value })
              }
            >
              {!selected && (
                <option value={connection.model}>
                  {connection.model} (unverified)
                </option>
              )}
              {models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.name} ·{' '}
                  {model.id === DEFAULT_OPENROUTER_MODEL
                    ? 'Auto-select'
                    : model.id === 'recursive/flint-v1.1:free'
                      ? 'Calendar workflow tested'
                      : model.supportsTools
                        ? 'Tools'
                        : 'JSON'}
                </option>
              ))}
            </select>
          </label>
          <p className="muted mt-2 text-xs">
            Only zero-priced text models with a free ID are listed. Pricing and
            capabilities are rechecked before each completion. Free Models
            Router automatically selects a compatible free model. All free
            models share your account allowance.
          </p>
          {models.some((model) => model.id === 'recursive/flint-v1.1:free') && (
            <p className="muted mt-2 text-xs">
              Flint 1.1 passed a live semantic search and tag-edit test on 19
              December 2026. Availability may vary.
            </p>
          )}
          <button
            className="secondary-button mt-2"
            disabled={busy}
            onClick={() => void refresh()}
          >
            Refresh free models
          </button>
        </section>
        {busy && (
          <p className="muted text-sm" role="status">
            Checking OpenRouter…
          </p>
        )}
        {message && (
          <p
            className={failed ? 'error-message' : 'ai-settings-status'}
            role={failed ? 'alert' : 'status'}
          >
            {message}
          </p>
        )}
        <div className="editor-footer">
          <p className="muted mb-2 text-xs">
            Switching modes starts a fresh conversation and discards outstanding
            previews. Calendar events and undo history are preserved.
          </p>
          <div className="flex flex-wrap gap-2 justify-end">
            <button
              className="secondary-button"
              aria-pressed={mode === 'basic'}
              onClick={() => onMode('basic')}
            >
              Use Basic mode
            </button>
            <button
              className="primary-button"
              aria-pressed={mode === 'ai'}
              disabled={!madeSafe}
              onClick={() => {
                onMode('ai');
                onClose();
              }}
            >
              Enable AI mode
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
