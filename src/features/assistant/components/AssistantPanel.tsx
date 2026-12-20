import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  categories,
  type CalendarEvent,
  type EventInput,
} from '../../calendar/domain/event';
import { addDays } from '../../calendar/domain/dates';
import { ModelStatus } from '../../semantic/components/ModelStatus';
import type { SemanticStatus } from '../../semantic/domain/SemanticSearch';
import type {
  AssistantEngine,
  AssistantInput,
  AssistantReply,
} from '../domain/AssistantEngine';

interface Props {
  expanded: boolean;
  onToggle: () => void;
  engine: AssistantEngine;
  mode: 'basic' | 'ai';
  onBasicMode: () => void;
  onAiSettings: () => void;
  redactMessage: (text: string) => string;
  semanticStatus: SemanticStatus;
  onEdit: (id: string) => void;
}

type Message =
  { role: 'user'; text: string } | { role: 'assistant'; reply: AssistantReply };

const prompts = [
  'Add lunch tomorrow at 12 pm',
  'What events do I have next week?',
  'When am I free tomorrow afternoon?',
  'Check conflicts tomorrow',
  'Find events related to career development',
];

function dateLabel(date: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function eventTime(event: EventInput) {
  if (event.allDay) {
    const lastDay = addDays(event.end, -1);
    return (
      (event.start === lastDay
        ? dateLabel(event.start)
        : `${dateLabel(event.start)} – ${dateLabel(lastDay)}`) + ' · All day'
    );
  }
  const start = new Date(event.start);
  const end = new Date(event.end);
  const timeOptions: Intl.DateTimeFormatOptions = {
    hour: 'numeric',
    minute: '2-digit',
  };
  const dateOptions: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  };
  return `${start.toLocaleDateString(undefined, dateOptions)}, ${start.toLocaleTimeString(undefined, timeOptions)} – ${start.toDateString() === end.toDateString() ? '' : end.toLocaleDateString(undefined, dateOptions) + ', '}${end.toLocaleTimeString(undefined, timeOptions)}`;
}

function EventCard({
  event,
  number,
  onOpen,
  onSelect,
  showDetails = false,
}: {
  event: EventInput;
  number?: number;
  onOpen?: () => void;
  onSelect?: () => void;
  showDetails?: boolean;
}) {
  const category = categories[event.category];
  return (
    <div
      className="assistant-event-card"
      style={{ borderLeftColor: category.color }}
    >
      <div className="assistant-card-title">
        {number !== undefined && <span className="muted">{number}. </span>}
        {onOpen ? (
          <button
            type="button"
            className="assistant-event-link"
            onClick={onOpen}
          >
            {event.title}
          </button>
        ) : (
          event.title
        )}
      </div>
      <p className="assistant-card-time">{eventTime(event)}</p>
      <p className="assistant-category">
        <span className="category-dot" style={{ background: category.color }} />
        {category.label}
      </p>
      {event.location && (
        <p className="assistant-card-time">{event.location}</p>
      )}
      {showDetails && event.description && (
        <p className="assistant-card-time whitespace-pre-wrap">
          Description: {event.description}
        </p>
      )}
      {showDetails && event.tags.length > 0 && (
        <p className="assistant-card-time">Tags: {event.tags.join(', ')}</p>
      )}
      {onSelect && (
        <button
          className="secondary-button assistant-select"
          onClick={onSelect}
        >
          Select {event.title}
        </button>
      )}
    </div>
  );
}

function labelFor(input: AssistantInput): string {
  switch (input.type) {
    case 'text':
      return input.text;
    case 'confirm':
      return 'Confirm';
    case 'cancel':
      return 'Cancel';
    case 'select':
      return 'Select event';
    case 'undo':
      return 'Undo last change';
  }
}

export function AssistantPanel({
  expanded,
  onToggle,
  engine,
  mode,
  onBasicMode,
  onAiSettings,
  redactMessage,
  semanticStatus,
  onEdit,
}: Props) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      reply: {
        text: 'Hi! I can help manage your calendar. Choose a prompt or ask me in your own words.',
      },
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const inProgress = useRef(false);
  const transcript = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (expanded && transcript.current)
      transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [expanded, messages]);

  async function send(action: AssistantInput, label = labelFor(action)) {
    if (inProgress.current) return;
    if (action.type === 'text' && redactMessage(action.text) !== action.text) {
      setMessages((previous) => [
        ...previous,
        { role: 'user', text: redactMessage(label) },
        {
          role: 'assistant',
          reply: {
            text: 'API keys belong in AI settings. This message was not sent or executed.',
          },
        },
      ]);
      return;
    }
    inProgress.current = true;
    setBusy(true);
    setMessages((previous) => [
      ...previous,
      { role: 'user', text: redactMessage(label) },
    ]);
    try {
      const reply = await engine.handle(action);
      setMessages((previous) => [...previous, { role: 'assistant', reply }]);
    } catch {
      setMessages((previous) => [
        ...previous,
        {
          role: 'assistant',
          reply: {
            text: 'The assistant could not complete that request. Please try again.',
          },
        },
      ]);
    } finally {
      inProgress.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!input.trim()) return;
    const text = input.trim();
    setInput('');
    void send({ type: 'text', text });
  }

  function select(event: CalendarEvent) {
    void send({ type: 'select', id: event.id }, `Select ${event.title}`);
  }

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
        <div className={expanded ? 'assistant-title' : 'sr-only'}>
          <h2 id="assistant-heading">DayPilot assistant</h2>
          <p className="assistant-local">
            {mode === 'ai' ? 'OpenRouter · AI' : 'Local · Basic'}
          </p>
        </div>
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
        <div
          className="assistant-transcript"
          role="log"
          aria-label="Assistant conversation"
          aria-live="polite"
          ref={transcript}
        >
          {messages.map((message, index) => {
            if (message.role === 'user')
              return (
                <div key={index} className="chat-message chat-user">
                  <span className="sr-only">You: </span>
                  {message.text}
                </div>
              );
            const { reply } = message;
            const active = index === messages.length - 1 && !busy;
            return (
              <div key={index} className="chat-message chat-assistant">
                <span className="sr-only">Assistant: </span>
                <p className="chat-text">{reply.text}</p>
                {index === 0 && (
                  <div className="assistant-prompts">
                    {prompts.map((prompt) => (
                      <button
                        key={prompt}
                        className="assistant-prompt"
                        disabled={busy}
                        onClick={() =>
                          void send({ type: 'text', text: prompt })
                        }
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
                {reply.choices?.map((event, choice) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    number={choice + 1}
                    onSelect={active ? () => select(event) : undefined}
                  />
                ))}
                {reply.preview && (
                  <div className="assistant-preview">
                    <p className="assistant-preview-label">
                      {reply.preview.action === 'delete'
                        ? 'Event to delete'
                        : reply.preview.action === 'update'
                          ? 'Proposed update'
                          : 'New event'}
                    </p>
                    {reply.preview.action === 'update' &&
                      reply.preview.previous && (
                        <div className="assistant-before">
                          <p>Current event</p>
                          <EventCard
                            event={reply.preview.previous}
                            showDetails
                          />
                        </div>
                      )}
                    <EventCard event={reply.preview.event} showDetails />
                    {reply.preview.conflicts.length > 0 && (
                      <div className="assistant-conflicts">
                        <p>Scheduling conflict</p>
                        {reply.preview.conflicts.map((event) => (
                          <EventCard key={event.id} event={event} />
                        ))}
                      </div>
                    )}
                    {active && (
                      <div className="assistant-actions">
                        <button
                          className={
                            reply.preview.action === 'delete'
                              ? 'danger-button'
                              : 'primary-button'
                          }
                          onClick={() => void send({ type: 'confirm' })}
                        >
                          {reply.preview.action === 'delete'
                            ? 'Confirm deletion'
                            : 'Confirm'}
                        </button>
                        <button
                          className="secondary-button"
                          onClick={() => void send({ type: 'cancel' })}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {reply.events?.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    onOpen={() => onEdit(event.id)}
                    onSelect={active ? () => select(event) : undefined}
                  />
                ))}
                {reply.slots?.map((slot) => {
                  const start = new Date(slot.start);
                  const end = new Date(slot.end);
                  return (
                    <div className="assistant-slot" key={slot.start}>
                      <strong>
                        {start.toLocaleString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </strong>
                      <span>
                        Until{' '}
                        {end.toLocaleString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  );
                })}
                {active && reply.canCancel && !reply.preview && (
                  <button
                    className="secondary-button assistant-select"
                    onClick={() => void send({ type: 'cancel' })}
                  >
                    Cancel request
                  </button>
                )}
                {active && reply.canUndo && (
                  <button
                    className="secondary-button assistant-select"
                    onClick={() => void send({ type: 'undo' })}
                  >
                    Undo last change
                  </button>
                )}
              </div>
            );
          })}
          {busy &&
            (['loading', 'downloading', 'searching'].includes(
              semanticStatus.phase,
            ) ? (
              <ModelStatus status={semanticStatus} />
            ) : (
              <p className="muted text-xs" role="status">
                Working…
              </p>
            ))}
        </div>
        <form className="assistant-form" onSubmit={submit}>
          <label htmlFor="assistant-input" className="sr-only">
            Message DayPilot
          </label>
          <textarea
            id="assistant-input"
            placeholder="Ask about your calendar…"
            rows={2}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={busy}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                if (!busy && !event.nativeEvent.isComposing)
                  event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button
            type="submit"
            className="primary-button assistant-send"
            disabled={!input.trim() || busy}
          >
            Send <span aria-hidden="true">↑</span>
          </button>
        </form>
        {busy && engine.cancelRequest && (
          <button
            className="secondary-button mt-2 w-full"
            onClick={() => engine.cancelRequest?.()}
          >
            Stop request
          </button>
        )}
        {mode === 'ai' ? (
          <div className="assistant-privacy">
            <p>
              AI prompts and relevant event information are sent to OpenRouter
              and its model provider.
            </p>
            <button className="secondary-button mt-2" onClick={onBasicMode}>
              Switch to Basic mode
            </button>
          </div>
        ) : (
          <div className="assistant-privacy">
            <p>
              Basic mode uses offline rules. Your messages stay in this browser.
            </p>
            <button className="secondary-button mt-2" onClick={onAiSettings}>
              Use AI assistant
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
