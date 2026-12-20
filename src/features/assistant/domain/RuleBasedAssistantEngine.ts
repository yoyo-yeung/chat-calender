import type { SemanticSearchProvider } from '../../semantic/domain/SemanticSearch';
import type { CalendarService } from '../../calendar/domain/CalendarService';
import { addDays, localDate, localDateTime } from '../../calendar/domain/dates';
import {
  categories,
  errorMessage,
  eventInputSchema,
  sameCalendarEvent,
  sameEventSchedule,
  type CalendarEvent,
  type EventInput,
} from '../../calendar/domain/event';
import { assistantControl } from './AssistantEngine';
import type {
  AssistantEngine,
  AssistantInput,
  AssistantReply,
  CalendarCommandSession,
  MutationPreview,
} from './AssistantEngine';
import {
  commandSchema,
  eventInput,
  executeCommand,
  requireEvent,
  type CalendarCommand,
  type MutationCommand,
  type MutationResult,
} from './commands';
import {
  addMinutes,
  dateRange,
  extractDate,
  extractDuration,
  instantFor,
  mergeDate,
  type DateSelection,
} from './dates';
import {
  classifyIntent,
  cleanTitle,
  parseDraft,
  parseTarget,
  type Draft,
  type Target,
} from './intent';

type Field = 'title' | 'when' | 'target' | 'targetWhen' | 'rename' | 'search';
type TargetDraft = Extract<Draft, { intent: 'update' | 'delete' }>;
type Pending =
  | { kind: 'followup'; draft: Draft; field: Field }
  | { kind: 'choose'; draft: TargetDraft; choices: CalendarEvent[] }
  | {
      kind: 'confirm';
      command: MutationCommand;
      preview: MutationPreview;
      before?: CalendarEvent;
    };

const unsupported =
  'I can create, move, rename, delete, find and summarise calendar events, check conflicts, or find free time. Try one calendar request at a time.';
const ordered = (events: CalendarEvent[]) =>
  [...events].sort((a, b) => a.start.localeCompare(b.start));

function newEvent(draft: Extract<Draft, { intent: 'create' }>): EventInput {
  const when = draft.when!;
  const common = {
    title: draft.title,
    description: '',
    category: draft.category,
    tags: [],
  };
  const date = when.date!;
  if (draft.allDay) {
    if (when.time || when.endTime || draft.duration)
      throw new Error(
        'Choose either an all-day event or a specific time and duration.',
      );
    return eventInputSchema.parse({
      ...common,
      allDay: true,
      start: date,
      end: addDays(when.endDate ?? date, 1),
    });
  }
  if (when.endDate && !when.endTime && when.endDate !== date)
    throw new Error(
      'For a timed multi-day event, specify both the start and end times.',
    );
  if (when.endTime && draft.duration)
    throw new Error('Specify an end time or a duration.');
  const start = instantFor(date, when.time!, when.offset);
  const end = when.endTime
    ? instantFor(
        when.endDate ?? date,
        when.endTime,
        when.endOffset ?? when.offset,
      )
    : addMinutes(start, draft.duration ?? 60);
  return eventInputSchema.parse({ ...common, allDay: false, start, end });
}

function moveEvent(
  event: CalendarEvent,
  when: DateSelection,
  duration?: number,
): EventInput {
  const input = eventInput(event);
  if (event.allDay) {
    if (when.time || when.endTime || duration)
      throw new Error(
        'This is an all-day event. Choose a date, or use the event editor to change it to a timed event.',
      );
    const days = (Date.parse(event.end) - Date.parse(event.start)) / 86_400_000;
    const start = when.date!;
    return eventInputSchema.parse({
      ...input,
      start,
      end: when.endDate ? addDays(when.endDate, 1) : addDays(start, days),
    });
  }
  if (when.endDate && !when.endTime && when.endDate !== when.date)
    throw new Error('Specify the exact end time for a multi-day timed event.');
  if (when.endTime && duration)
    throw new Error('Specify an end time or a duration.');
  const original = new Date(event.start);
  const originalDate = localDate(original);
  const date = when.date ?? originalDate;
  const time = when.time ?? localDateTime(original).slice(11);
  let start =
    !when.time && date === originalDate
      ? event.start
      : instantFor(date, time, when.offset);
  if (!when.time && date !== originalDate) {
    start = new Date(
      Date.parse(start) +
        original.getSeconds() * 1000 +
        original.getMilliseconds(),
    ).toISOString();
  }
  const minutes =
    duration ?? (Date.parse(event.end) - Date.parse(event.start)) / 60_000;
  const end = when.endTime
    ? instantFor(
        when.endDate ?? date,
        when.endTime,
        when.endOffset ?? when.offset,
      )
    : addMinutes(start, minutes);
  return eventInputSchema.parse({ ...input, start, end });
}

export class RuleBasedAssistantEngine
  implements AssistantEngine, CalendarCommandSession
{
  private pending: Pending | null = null;
  private semanticPending = 0;
  private selectedId?: string;
  private selectableIds = new Set<string>();
  private history: MutationResult[] = [];

  constructor(
    private readonly calendar: CalendarService,
    private readonly onMutation: () => void = () => {},
    private readonly now: () => Date = () => new Date(),
    private readonly semanticSearch?: SemanticSearchProvider,
  ) {}

  handle(input: AssistantInput): AssistantReply | Promise<AssistantReply> {
    try {
      switch (input.type) {
        case 'confirm':
          return this.confirm();
        case 'cancel':
          return this.cancel();
        case 'undo':
          return this.undo();
        case 'select':
          return this.select(input.id);
        case 'confirm-update':
          return this.reply(
            'There is no matching update awaiting confirmation.',
          );
        case 'text':
          return this.handleText(input.text.trim());
      }
    } catch (error) {
      return this.reply(errorMessage(error));
    }
  }

  cancelRequest(): void {
    if (this.semanticPending) this.semanticSearch?.cancelSearch?.();
  }

  get hasPendingRequest(): boolean {
    return Boolean(this.pending);
  }

  pendingPreview(): AssistantReply {
    return this.reply(
      'Confirm or cancel the proposed change before continuing.',
    );
  }

  resetConversation(): void {
    this.pending = null;
    this.selectedId = undefined;
    this.selectableIds.clear();
    // Keep shared undo history when switching assistant modes.
  }

  // Remote planners enter through the same validated preview/read path as the
  // deterministic assistant. This method never confirms a mutation.
  proposeCommand(
    input: unknown,
    summary = false,
  ): AssistantReply | Promise<AssistantReply> {
    if (this.pending?.kind === 'confirm') {
      return this.reply(
        'Confirm or cancel the proposed change before continuing.',
      );
    }
    const command = commandSchema.parse(input);
    this.pending = null;
    switch (command.name) {
      case 'create_event':
        return this.preview(command);
      case 'update_event':
      case 'delete_event':
        return this.preview(
          command,
          requireEvent(this.calendar, command.args.id),
        );
      default:
        return this.read(command, summary);
    }
  }

  private reply(
    text: string,
    details: Partial<AssistantReply> = {},
  ): AssistantReply {
    this.selectableIds = new Set(
      details.events?.map((event) => event.id) ?? [],
    );
    return {
      text,
      canUndo: this.history.length > 0 && !this.pending,
      canCancel: Boolean(this.pending),
      ...(this.pending?.kind === 'confirm'
        ? { preview: this.pending.preview }
        : {}),
      ...(this.pending?.kind === 'choose'
        ? { choices: this.pending.choices }
        : {}),
      ...details,
    };
  }

  private handleText(text: string): AssistantReply | Promise<AssistantReply> {
    if (!text) return this.reply('Enter a calendar request.');
    const control = assistantControl(text);
    if (control === 'confirm') return this.confirm();
    if (control === 'cancel') return this.cancel();
    if (control === 'undo') return this.undo();
    if (this.pending?.kind === 'confirm')
      return this.reply(
        'Confirm or cancel the proposed change before continuing.',
      );
    if (this.pending?.kind === 'choose') {
      const choices = this.pending.choices;
      const number = /^\d+$/.test(text) ? Number(text) : undefined;
      if (number !== undefined && choices[number - 1])
        return this.select(choices[number - 1].id);
      const target = parseTarget(text, this.now());
      const range = target.when?.date ? dateRange(target.when) : undefined;
      const rangeIds =
        range &&
        new Set(
          this.calendar
            .queryRange(new Date(range.start), new Date(range.end))
            .map((event) => event.id),
        );
      const matching = choices.filter(
        (event) =>
          (!target.title ||
            event.title.toLowerCase().includes(target.title.toLowerCase())) &&
          (!rangeIds || rangeIds.has(event.id)),
      );
      if (matching.length === 1 && (target.title || range))
        return this.select(matching[0].id);
      return this.reply(
        'Please select one of these events or enter its number.',
      );
    }
    if (
      this.pending?.kind === 'followup' &&
      classifyIntent(text) === 'unsupported'
    ) {
      return this.followUp(text, this.pending);
    }
    const draft = parseDraft(text, this.now());
    if (!draft) return this.reply(unsupported);
    return this.advance(draft);
  }

  private ask(draft: Draft, field: Field, text: string): AssistantReply {
    this.pending = { kind: 'followup', draft, field };
    return this.reply(text);
  }

  private followUp(
    text: string,
    pending: Extract<Pending, { kind: 'followup' }>,
  ): AssistantReply | Promise<AssistantReply> {
    const { draft, field } = pending;
    if (field === 'title' && draft.intent === 'create') {
      const title = cleanTitle(text);
      if (!title || /\bor\b/i.test(title))
        return this.reply('Please provide one event title.');
      return this.advance({ ...draft, title });
    }
    if (field === 'rename' && draft.intent === 'update') {
      const title = cleanTitle(text);
      if (!title || /\bor\b/i.test(title))
        return this.reply('Please provide one new title.');
      return this.advance({ ...draft, title });
    }
    if (
      field === 'target' &&
      (draft.intent === 'update' || draft.intent === 'delete')
    ) {
      return this.advance({ ...draft, target: parseTarget(text, this.now()) });
    }
    if (
      field === 'targetWhen' &&
      (draft.intent === 'update' || draft.intent === 'delete')
    ) {
      const { when, remainder } = extractDate(text, this.now());
      if (!when || cleanTitle(remainder))
        return this.reply(
          'Please give the date or exact time of the existing event.',
        );
      return this.advance({
        ...draft,
        target: { ...draft.target, when: mergeDate(draft.target.when, when) },
      });
    }
    if (field === 'search' && draft.intent === 'search') {
      const next = parseDraft('find ' + text, this.now());
      if (next?.intent === 'search')
        return this.advance({
          ...next,
          semantic: draft.semantic || next.semantic,
          category: next.category ?? draft.category,
          when: next.when ?? draft.when,
        });
    }
    if (field === 'when' && draft.intent !== 'delete') {
      if (/\bor\b/i.test(text))
        return this.reply('Please choose one date or time.');
      const { duration, remainder } = extractDuration(text);
      const allDay = /\ball[ -]day\b/i.test(remainder);
      const extracted = extractDate(
        remainder.replace(/\ball[ -]day\b/gi, ''),
        this.now(),
      );
      if (!extracted.when && !allDay)
        return this.reply(
          'Please give a date or time, such as “tomorrow” or “12 pm”.',
        );
      if (cleanTitle(extracted.remainder))
        return this.reply('Please provide just the requested date or time.');
      let when = extracted.when
        ? mergeDate(draft.when, extracted.when)
        : draft.when;
      if (draft.intent === 'create') {
        if (allDay && when) when = { date: when.date, endDate: when.endDate };
        return this.advance({
          ...draft,
          when,
          allDay: allDay || (draft.allDay && !extracted.when?.time),
          duration: duration ?? draft.duration,
        });
      }
      if (
        draft.intent === 'update' ||
        draft.intent === 'free' ||
        draft.intent === 'retrieve' ||
        draft.intent === 'summary' ||
        draft.intent === 'conflicts'
      ) {
        return this.advance({
          ...draft,
          when,
          duration: duration ?? draft.duration,
        });
      }
      return this.advance({ ...draft, when });
    }
    return this.reply('Please provide the requested information or cancel.');
  }

  private advance(draft: Draft): AssistantReply | Promise<AssistantReply> {
    this.pending = null;
    switch (draft.intent) {
      case 'create':
        if (!draft.title)
          return this.ask(draft, 'title', 'What should I call the event?');
        if (!draft.when?.date)
          return this.ask(draft, 'when', 'What date should I schedule it?');
        if (!draft.allDay && (!draft.when.time || draft.when.ambiguousTime)) {
          return this.ask(
            draft,
            'when',
            'What time should it start? Use AM/PM or a 24-hour time, or say “all day”.',
          );
        }
        if (draft.allDay && draft.when.time)
          return this.ask(
            draft,
            'when',
            'Should this be all day or start at a specific time?',
          );
        return this.preview({
          name: 'create_event',
          args: { event: newEvent(draft) },
        });
      case 'update':
      case 'delete':
        return this.resolveTarget(draft);
      case 'search': {
        if (!draft.keyword && (!draft.category || draft.semantic))
          return this.ask(
            draft,
            'search',
            'Which keyword or category should I search for?',
          );
        if (draft.when && (!draft.when.date || draft.when.ambiguousTime))
          return this.ask(
            draft,
            'when',
            'Which date or date range should I search?',
          );
        return this.read({
          name: 'search_events',
          args: {
            keyword: draft.keyword,
            semantic: draft.semantic,
            category: draft.category,
            range: draft.when ? dateRange(draft.when) : undefined,
          },
        });
      }
      default: {
        if (!draft.when?.date || draft.when.ambiguousTime)
          return this.ask(
            draft,
            'when',
            'Which date or date range should I check?',
          );
        const range = dateRange(draft.when);
        if (draft.intent === 'free')
          return this.read({
            name: 'find_free_slots',
            args: { ...range, minimumMinutes: draft.duration ?? 30 },
          });
        if (draft.intent === 'conflicts')
          return this.read({ name: 'check_conflicts', args: range });
        return this.read(
          { name: 'get_events', args: range },
          draft.intent === 'summary',
        );
      }
    }
  }

  private targetMatches(target: Target): CalendarEvent[] {
    if (target.id) return [requireEvent(this.calendar, target.id)];
    if (
      /^(?:it|that(?: event)?|this(?: event)?|selected event)$/i.test(
        target.title,
      )
    ) {
      return this.selectedId
        ? [requireEvent(this.calendar, this.selectedId)]
        : [];
    }
    const title = target.title.toLowerCase();
    const range = target.when ? dateRange(target.when) : undefined;
    return ordered(
      this.calendar
        .search(
          target.title,
          'all',
          range && {
            start: new Date(range.start),
            end: new Date(range.end),
          },
        )
        .filter((event) => event.title.toLowerCase().includes(title)),
    );
  }

  private resolveTarget(draft: TargetDraft): AssistantReply {
    if (!draft.target.title && !draft.target.id)
      return this.ask(
        draft,
        'target',
        'Which event do you mean? Give its title and, if needed, its date.',
      );
    if (
      draft.target.when &&
      (!draft.target.when.date || draft.target.when.ambiguousTime)
    ) {
      return this.ask(
        draft,
        'targetWhen',
        'What date or exact time is the existing event scheduled for?',
      );
    }
    const matches = this.targetMatches(draft.target);
    if (!matches.length)
      return this.ask(
        draft,
        'target',
        'I could not find that event. What is its exact title or date?',
      );
    if (matches.length > 1) {
      this.pending = { kind: 'choose', draft, choices: matches };
      return this.reply(
        'Several events match. Which one do you mean? Select a card or enter its number.',
      );
    }
    const event = matches[0];
    const selected = { ...draft, target: { ...draft.target, id: event.id } };
    if (selected.intent === 'delete')
      return this.preview(
        { name: 'delete_event', args: { id: event.id } },
        event,
      );
    if (selected.rename) {
      if (!selected.title)
        return this.ask(selected, 'rename', 'What should the new title be?');
      return this.preview(
        {
          name: 'update_event',
          args: {
            id: event.id,
            event: { ...eventInput(event), title: selected.title },
          },
        },
        event,
      );
    }
    if (
      !selected.when ||
      (!selected.when.date && !selected.when.time) ||
      selected.when.ambiguousTime ||
      (selected.when.part && !selected.when.time)
    ) {
      return this.ask(
        selected,
        'when',
        'When should I move the event? Give a new date or an exact time.',
      );
    }
    if (event.allDay && !selected.when.date)
      return this.ask(
        selected,
        'when',
        'This is an all-day event. What new date should I use?',
      );
    return this.preview(
      {
        name: 'update_event',
        args: {
          id: event.id,
          event: moveEvent(event, selected.when, selected.duration),
        },
      },
      event,
    );
  }

  previewCommand(input: unknown): MutationPreview {
    const command = commandSchema.parse(input);
    if (
      command.name !== 'create_event' &&
      command.name !== 'update_event' &&
      command.name !== 'delete_event'
    )
      throw new Error('Only mutations can be previewed.');
    const before =
      command.name === 'create_event'
        ? undefined
        : requireEvent(this.calendar, command.args.id);
    return this.buildPreview(command, before);
  }

  private buildPreview(
    command: MutationCommand,
    before?: CalendarEvent,
  ): MutationPreview {
    const event =
      command.name === 'delete_event'
        ? eventInput(before!)
        : command.args.event;
    const conflicts =
      command.name === 'delete_event'
        ? []
        : ordered(this.calendar.findOverlaps({ ...event, id: before?.id }));
    const action =
      command.name === 'create_event'
        ? 'create'
        : command.name === 'update_event'
          ? 'update'
          : 'delete';
    return { action, event, previous: before, conflicts };
  }

  private preview(
    command: MutationCommand,
    before?: CalendarEvent,
  ): AssistantReply {
    const valid = commandSchema.parse(command) as MutationCommand;
    const preview = this.buildPreview(valid, before);
    const { action, event, conflicts } = preview;
    const duplicate =
      action === 'create' &&
      conflicts.some((existing) => sameEventSchedule(existing, event));
    this.pending = { kind: 'confirm', command: valid, before, preview };
    return this.reply(
      `Review the proposed ${action === 'delete' ? 'deletion' : action === 'create' ? 'event' : 'change'} and confirm.${conflicts.length ? ` It overlaps ${conflicts.length} existing event(s).` : ''}${duplicate ? ' An event with the same title and dates already exists.' : ''}`,
    );
  }

  private confirm(): AssistantReply {
    if (this.pending?.kind !== 'confirm')
      return this.reply('There is no action awaiting confirmation.');
    const { command, before, preview } = this.pending;
    if (before && !sameCalendarEvent(this.calendar.get(before.id), before)) {
      this.pending = null;
      return this.reply(
        'The event changed since the preview. Please request the change again.',
      );
    }
    if (command.name !== 'delete_event') {
      const current = ordered(
        this.calendar.findOverlaps({ ...command.args.event, id: before?.id }),
      );
      if (JSON.stringify(current) !== JSON.stringify(preview.conflicts)) {
        return this.preview(command, before);
      }
    }
    const result = executeCommand(this.calendar, command);
    if (result.kind !== 'mutation')
      throw new Error('Unexpected command result.');
    this.pending = null;
    this.history.push(result);
    this.onMutation();
    const event = result.after ?? result.before!;
    const action =
      command.name === 'delete_event'
        ? 'Deleted'
        : command.name === 'create_event'
          ? 'Created'
          : 'Updated';
    return this.reply(`${action} “${event.title}”.`, {
      events: result.after ? [result.after] : [],
    });
  }

  private cancel(): AssistantReply {
    const hadPending = Boolean(this.pending);
    this.pending = null;
    return this.reply(
      hadPending
        ? 'Cancelled the pending request.'
        : 'There is no pending request.',
    );
  }

  private select(id: string): AssistantReply | Promise<AssistantReply> {
    if (this.pending?.kind === 'choose') {
      const { draft, choices } = this.pending;
      if (!choices.some((event) => event.id === id))
        return this.reply('Please select one of the matching events.');
      return this.advance({ ...draft, target: { ...draft.target, id } });
    }
    if (this.pending)
      return this.reply('Finish or cancel the pending request first.');
    if (!this.selectableIds.has(id))
      return this.reply('Search for the event again before selecting it.');
    const event = requireEvent(this.calendar, id);
    this.selectedId = id;
    return this.reply(
      `Selected “${event.title}”. You can now say “move it to Friday” or “delete it”.`,
      { events: [event] },
    );
  }

  private undo(): AssistantReply {
    if (this.pending)
      return this.reply('Cancel the pending request before undoing a change.');
    const mutation = this.history.at(-1);
    if (!mutation) return this.reply('There is no assistant change to undo.');
    const { before, after } = mutation;
    if (after && !sameCalendarEvent(this.calendar.get(after.id), after)) {
      return this.reply(
        'That event has changed since the assistant operation. Undo would overwrite newer changes.',
      );
    }
    if (after && before) this.calendar.update(before.id, eventInput(before));
    else if (after) this.calendar.delete(after.id);
    else if (before) this.calendar.restore(before);
    this.history.pop();
    this.onMutation();
    return this.reply('Undid the last assistant change.', {
      events: before ? [before] : [],
    });
  }

  private read(
    command: CalendarCommand,
    summary = false,
  ): AssistantReply | Promise<AssistantReply> {
    if (command.name === 'search_events' && command.args.semantic) {
      const args = commandSchema.parse(command);
      if (args.name !== 'search_events')
        throw new Error('Invalid search command.');
      const { keyword, category, range } = args.args;
      if (this.semanticSearch) {
        this.semanticPending++;
        return this.semanticSearch
          .search({ keyword, category, range })
          .then((result) => {
            const label =
              result.mode === 'semantic' ? 'related' : 'keyword matching';
            const text = result.events.length
              ? `Found ${result.events.length} ${label} event(s).`
              : `No ${label} events found.`;
            return this.reply([result.note, text].filter(Boolean).join(' '), {
              events: result.events,
            });
          })
          .catch((error) => this.reply(errorMessage(error)))
          .finally(() => {
            this.semanticPending--;
          });
      }
      const fallback = executeCommand(this.calendar, command);
      if (fallback.kind === 'events') {
        return this.reply(
          `Semantic search unavailable. Found ${fallback.events.length} keyword matching event(s).`,
          { events: ordered(fallback.events) },
        );
      }
    }
    const result = executeCommand(this.calendar, command);
    if (result.kind === 'events') {
      const events = ordered(result.events);
      if (!events.length) return this.reply('No matching events found.');
      const counts = Object.entries(categories)
        .map(([key, category]) => {
          const count = events.filter((event) => event.category === key).length;
          return count ? `${count} ${category.label}` : '';
        })
        .filter(Boolean);
      return this.reply(
        summary
          ? `You have ${events.length} scheduled event(s): ${counts.join(', ')}.`
          : `Found ${events.length} matching event(s).`,
        { events },
      );
    }
    if (result.kind === 'conflicts') {
      if (!result.pairs.length)
        return this.reply('No overlapping events in that range.');
      const events = [
        ...new Map(
          result.pairs.flat().map((event) => [event.id, event]),
        ).values(),
      ];
      return this.reply(
        `Found ${result.pairs.length} conflict(s):\n${result.pairs.map(([a, b]) => `• ${a.title} overlaps ${b.title}`).join('\n')}`,
        { events: ordered(events) },
      );
    }
    if (result.kind === 'slots') {
      return this.reply(
        result.slots.length
          ? `Found ${result.slots.length} available time slot(s).`
          : 'No available time slots of the requested duration.',
        { slots: result.slots },
      );
    }
    throw new Error('Unexpected mutation in read-only command.');
  }
}
