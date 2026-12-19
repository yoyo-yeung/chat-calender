import { z } from 'zod';
import {
  categorySchema,
  eventInputSchema,
  type CalendarEvent,
  type EventInput,
} from '../../calendar/domain/event';
import type {
  CalendarService,
  TimeSlot,
} from '../../calendar/domain/CalendarService';

const instant = z.iso.datetime({ offset: true });
const rangeFields = { start: instant, end: instant };
const validRange = ({ start, end }: { start: string; end: string }) =>
  Date.parse(start) < Date.parse(end);
const rangeError = { path: ['end'], message: 'End must be after start.' };
const rangeSchema = z.strictObject(rangeFields).refine(validRange, rangeError);
const id = z.string().min(1);

export const commandRegistry = {
  create_event: z.strictObject({ event: eventInputSchema }),
  update_event: z.strictObject({ id, event: eventInputSchema }),
  delete_event: z.strictObject({ id }),
  get_events: rangeSchema,
  search_events: z
    .strictObject({
      keyword: z.string(),
      semantic: z.boolean().optional(),
      category: categorySchema.optional(),
      range: rangeSchema.optional(),
    })
    .refine(
      ({ keyword, category, semantic }) =>
        Boolean(keyword.trim() || (!semantic && category)),
      'Provide a keyword or category.',
    ),
  check_conflicts: rangeSchema,
  find_free_slots: z
    .strictObject({
      ...rangeFields,
      minimumMinutes: z.number().int().positive(),
    })
    .refine(validRange, rangeError),
};

export const commandSchema = z.discriminatedUnion('name', [
  z.strictObject({
    name: z.literal('create_event'),
    args: commandRegistry.create_event,
  }),
  z.strictObject({
    name: z.literal('update_event'),
    args: commandRegistry.update_event,
  }),
  z.strictObject({
    name: z.literal('delete_event'),
    args: commandRegistry.delete_event,
  }),
  z.strictObject({
    name: z.literal('get_events'),
    args: commandRegistry.get_events,
  }),
  z.strictObject({
    name: z.literal('search_events'),
    args: commandRegistry.search_events,
  }),
  z.strictObject({
    name: z.literal('check_conflicts'),
    args: commandRegistry.check_conflicts,
  }),
  z.strictObject({
    name: z.literal('find_free_slots'),
    args: commandRegistry.find_free_slots,
  }),
]);

export type CalendarCommand = z.infer<typeof commandSchema>;
export type MutationCommand = Extract<
  CalendarCommand,
  { name: 'create_event' | 'update_event' | 'delete_event' }
>;
export type MutationResult = {
  kind: 'mutation';
  before?: CalendarEvent;
  after?: CalendarEvent;
};
export type CommandResult =
  | MutationResult
  | { kind: 'events'; events: CalendarEvent[] }
  | { kind: 'conflicts'; pairs: [CalendarEvent, CalendarEvent][] }
  | { kind: 'slots'; slots: TimeSlot[] };

export function eventInput(event: CalendarEvent): EventInput {
  const { title, description, category, tags, location, allDay, start, end } =
    event;
  return eventInputSchema.parse({
    title,
    description,
    category,
    tags,
    location,
    allDay,
    start,
    end,
  });
}

export function requireEvent(
  calendar: CalendarService,
  id: string,
): CalendarEvent {
  const event = calendar.get(id);
  if (!event) throw new Error('That event no longer exists.');
  return event;
}

export function executeCommand(
  calendar: CalendarService,
  input: unknown,
): CommandResult {
  const command = commandSchema.parse(input);
  switch (command.name) {
    case 'create_event':
      return { kind: 'mutation', after: calendar.create(command.args.event) };
    case 'update_event': {
      const before = requireEvent(calendar, command.args.id);
      return {
        kind: 'mutation',
        before,
        after: calendar.update(before.id, command.args.event),
      };
    }
    case 'delete_event': {
      const before = requireEvent(calendar, command.args.id);
      calendar.delete(before.id);
      return { kind: 'mutation', before };
    }
    case 'get_events':
      return {
        kind: 'events',
        events: calendar.queryRange(
          new Date(command.args.start),
          new Date(command.args.end),
        ),
      };
    case 'search_events': {
      const { keyword, category, range } = command.args;
      const matches = calendar.search(keyword, category ?? 'all');
      const ids =
        range &&
        new Set(
          calendar
            .queryRange(new Date(range.start), new Date(range.end))
            .map((event) => event.id),
        );
      return {
        kind: 'events',
        events: ids ? matches.filter((event) => ids.has(event.id)) : matches,
      };
    }
    case 'check_conflicts':
      return {
        kind: 'conflicts',
        pairs: calendar.conflictsInRange(
          new Date(command.args.start),
          new Date(command.args.end),
        ),
      };
    case 'find_free_slots':
      return {
        kind: 'slots',
        slots: calendar.findFreeSlots(
          new Date(command.args.start),
          new Date(command.args.end),
          command.args.minimumMinutes,
        ),
      };
  }
}
