import { useRef, useState, type FormEvent } from 'react';
import { useModalDialog } from '../../../shared/ui/useModalDialog';
import { addDays, localDateTime, toInstant } from '../domain/dates';
import {
  categories,
  errorMessage,
  eventInputSchema,
  sameEventSchedule,
  type CalendarEvent,
  type Category,
  type EventInput,
} from '../domain/event';

interface Props {
  event?: CalendarEvent;
  date: Date;
  existingEvents: CalendarEvent[];
  onSave: (input: EventInput, id?: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

function initialTimes(event: CalendarEvent | undefined, date: Date) {
  if (event?.allDay) return { start: event.start, end: addDays(event.end, -1) };
  if (event)
    return {
      start: localDateTime(new Date(event.start)),
      end: localDateTime(new Date(event.end)),
    };
  const start = new Date(date);
  start.setHours(9, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return { start: localDateTime(start), end: localDateTime(end) };
}

export function EventEditor({
  event,
  date,
  existingEvents,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const dialog = useModalDialog('input');
  const [title, setTitle] = useState(event?.title ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  const [category, setCategory] = useState<Category>(
    event?.category ?? 'personal',
  );
  const [tags, setTags] = useState(event?.tags.join(', ') ?? '');
  const [location, setLocation] = useState(event?.location ?? '');
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [times, setTimes] = useState(() => initialTimes(event, date));
  const [error, setError] = useState('');
  const [duplicatePreview, setDuplicatePreview] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const keepButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);

  function toggleAllDay(checked: boolean) {
    setAllDay(checked);
    setTimes(({ start, end }) => {
      if (!checked)
        return {
          start: start ? start + 'T09:00' : '',
          end: end ? end + 'T10:00' : '',
        };
      const firstDay = start.slice(0, 10);
      const lastDay = end.slice(0, 10);
      const originalEnd =
        event && !event.allDay && end === initialTimes(event, date).end
          ? new Date(event.end)
          : undefined;
      const exactMidnight =
        end.endsWith('T00:00') &&
        (!originalEnd ||
          (!originalEnd.getSeconds() && !originalEnd.getMilliseconds()));
      return {
        start: firstDay,
        end:
          exactMidnight && lastDay > firstDay ? addDays(lastDay, -1) : lastDay,
      };
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (confirmDelete) return;
    try {
      const common = {
        title,
        description,
        category,
        tags:
          event && tags === event.tags.join(', ')
            ? event.tags
            : tags
                .split(',')
                .map((tag) => tag.trim())
                .filter(Boolean),
        location:
          event && location === (event.location ?? '')
            ? event.location
            : location.trim() || undefined,
      };
      // Preserve the precise original instant for unchanged times, including repeated DST hours.
      const original = initialTimes(event, date);
      const input: EventInput = allDay
        ? {
            ...common,
            allDay: true,
            start: times.start,
            end: addDays(times.end, 1),
          }
        : {
            ...common,
            allDay: false,
            start:
              event && !event.allDay && times.start === original.start
                ? event.start
                : toInstant(times.start),
            end:
              event && !event.allDay && times.end === original.end
                ? event.end
                : toInstant(times.end),
          };
      const valid = eventInputSchema.parse(input);
      const fingerprint = JSON.stringify(valid);
      if (
        !event &&
        existingEvents.some((existing) => sameEventSchedule(existing, valid)) &&
        duplicatePreview !== fingerprint
      ) {
        setDuplicatePreview(fingerprint);
        setError(
          'An event with the same title and dates already exists. Save again to create a separate event.',
        );
        return;
      }
      onSave(valid, event?.id);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  function remove() {
    if (!event) return;
    try {
      onDelete(event.id);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <dialog
      ref={dialog}
      className="editor-dialog"
      aria-labelledby="editor-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <form
        className="editor-form"
        onSubmit={submit}
        onChange={() => {
          if (duplicatePreview) {
            setDuplicatePreview('');
            setError('');
          }
        }}
      >
        <div className="editor-header flex items-center justify-between gap-4">
          <h2 id="editor-title" className="text-xl font-semibold">
            {event ? 'Edit event' : 'New event'}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close editor"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
        <label>
          Title
          <input
            required
            placeholder="e.g. Project planning"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={allDay}
            onChange={(e) => toggleAllDay(e.target.checked)}
          />{' '}
          All-day event
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Start
            <input
              required
              type={allDay ? 'date' : 'datetime-local'}
              value={times.start}
              onChange={(e) => setTimes({ ...times, start: e.target.value })}
            />
          </label>
          <label>
            {allDay ? 'Last day (inclusive)' : 'End'}
            <input
              required
              type={allDay ? 'date' : 'datetime-local'}
              value={times.end}
              onChange={(e) => setTimes({ ...times, end: e.target.value })}
            />
          </label>
        </div>
        {!allDay && (
          <p className="muted text-xs">
            Times use{' '}
            {Intl.DateTimeFormat().resolvedOptions().timeZone ||
              'your browser time zone'}
            .
          </p>
        )}
        <label>
          Category
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category)}
          >
            {Object.entries(categories).map(([key, value]) => (
              <option key={key} value={key}>
                {value.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Location (optional)
          <input
            placeholder="Add a location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </label>
        <label>
          Tags (comma separated)
          <input
            placeholder="e.g. work, planning"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </label>
        <label>
          Description
          <textarea
            rows={3}
            placeholder="Add notes or details"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        {confirmDelete && (
          <div
            className="error-message"
            role="group"
            aria-label="Confirm event deletion"
          >
            <p>Delete “{event?.title}” permanently?</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="danger-button" onClick={remove}>
                Confirm deletion
              </button>
              <button
                type="button"
                className="secondary-button"
                ref={keepButton}
                onClick={() => {
                  setConfirmDelete(false);
                  requestAnimationFrame(() => deleteButton.current?.focus());
                }}
              >
                Keep event
              </button>
            </div>
          </div>
        )}
        <div className="editor-footer flex flex-wrap items-center justify-end gap-2">
          {event && !confirmDelete && (
            <button
              type="button"
              className="danger-button mr-auto"
              ref={deleteButton}
              onClick={() => {
                setConfirmDelete(true);
                requestAnimationFrame(() => keepButton.current?.focus());
              }}
            >
              Delete event
            </button>
          )}
          <button type="button" className="secondary-button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="primary-button"
            disabled={confirmDelete}
          >
            {duplicatePreview ? 'Save duplicate' : 'Save event'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
