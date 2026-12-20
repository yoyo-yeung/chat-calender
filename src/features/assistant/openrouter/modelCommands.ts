import { z } from 'zod';
import { categorySchema } from '../../calendar/domain/event';
import { commandRegistry, type CalendarCommand } from '../domain/commands';
import {
  OpenRouterError,
  type CompletionMessage,
  type ToolDefinition,
} from './OpenRouterClient';

const updateFields = {
  changes: z
    .strictObject({
      title: z.string().trim().min(1).optional(),
      description: z.string().optional(),
      category: categorySchema.optional(),
      tags: z.array(z.string().trim().min(1)).optional(),
      location: z.string().optional(),
      allDay: z.boolean().optional(),
      start: z.string().optional(),
      end: z.string().optional(),
    })
    .optional(),
  addTags: z.array(z.string().trim().min(1)).optional(),
  removeTags: z.array(z.string().trim().min(1)).optional(),
};

const hasChanges = ({
  changes,
  addTags,
  removeTags,
}: {
  changes?: object;
  addTags?: string[];
  removeTags?: string[];
}) =>
  Boolean(
    (changes && Object.keys(changes).length) ||
    addTags?.length ||
    removeTags?.length,
  );

const updatePatchSchema = z
  .strictObject(updateFields)
  .refine(hasChanges, 'Provide at least one change.');
export type ModelUpdatePatch = z.infer<typeof updatePatchSchema>;

const lookupFields = {
  lookup: z
    .boolean()
    .optional()
    .describe(
      'True when finding the target of a requested update or deletion. False for an ordinary read.',
    ),
  update: updatePatchSchema
    .optional()
    .describe(
      'The requested update to preview for each matching event. Include this when the user asks to add or remove tags or modify fields and the target is unknown.',
    ),
};
const searchFields = {
  keyword: z.string(),
  category: categorySchema.optional(),
  range: commandRegistry.get_events.optional(),
  ...lookupFields,
};

const updateSchema = z
  .strictObject({ id: z.string().min(1), ...updateFields })
  .refine(hasChanges, 'Provide at least one change.');

const modelRegistry = {
  ...commandRegistry,
  update_event: updateSchema,
  get_events: z
    .strictObject({
      start: z.iso.datetime({ offset: true }),
      end: z.iso.datetime({ offset: true }),
      ...lookupFields,
      summary: z.boolean().optional(),
    })
    .refine(({ start, end }) => Date.parse(start) < Date.parse(end)),
  search_events: z
    .strictObject(searchFields)
    .refine(({ keyword, category }) => Boolean(keyword.trim() || category)),
  search_similar_events: z
    .strictObject(searchFields)
    .refine(({ keyword }) => Boolean(keyword.trim())),
};

const descriptions: Record<keyof typeof modelRegistry, string> = {
  create_event:
    'Propose creating one complete event; user confirmation is required.',
  update_event:
    'Propose changing only specified fields of one known event ID. Use addTags or removeTags to change individual tags without replacing the existing list. Omit dates for non-scheduling edits. Confirmation is required.',
  delete_event:
    'Propose deleting one known event ID; confirmation is required.',
  get_events:
    'Retrieve actual events overlapping the requested date/time range. Set summary for a schedule summary. For an update with an unknown target, set lookup true and include the update patch to preview each matching event.',
  search_events:
    'Find events by exact keywords or category, optionally by date range. Set lookup true when identifying an event to update or delete, and include update for known field/tag changes. Set lookup false for ordinary searches.',
  search_similar_events:
    'Find conceptually related events using local semantic similarity, optionally filtered by category or date range. Use when exact wording is unknown, or to find related concepts. Set lookup true when identifying a mutation target, and include update for known field/tag changes. Set lookup false for ordinary searches.',
  check_conflicts: 'Check actual overlapping events in a date/time range.',
  find_free_slots:
    'Find actual available time intervals of at least the specified number of minutes.',
};

export const calendarTools: ToolDefinition[] = Object.entries(
  modelRegistry,
).map(([name, schema]) => {
  const parameters = z.toJSONSchema(schema, { io: 'input', target: 'draft-7' });
  delete parameters.$schema;
  return {
    type: 'function',
    function: {
      name,
      description: descriptions[name as keyof typeof descriptions],
      parameters,
    },
  };
});

const modelCommandSchema = z.discriminatedUnion('name', [
  z.strictObject({
    name: z.literal('create_event'),
    args: modelRegistry.create_event,
  }),
  z.strictObject({
    name: z.literal('update_event'),
    args: modelRegistry.update_event,
  }),
  z.strictObject({
    name: z.literal('delete_event'),
    args: modelRegistry.delete_event,
  }),
  z.strictObject({
    name: z.literal('get_events'),
    args: modelRegistry.get_events,
  }),
  z.strictObject({
    name: z.literal('search_events'),
    args: modelRegistry.search_events,
  }),
  z.strictObject({
    name: z.literal('search_similar_events'),
    args: modelRegistry.search_similar_events,
  }),
  z.strictObject({
    name: z.literal('check_conflicts'),
    args: modelRegistry.check_conflicts,
  }),
  z.strictObject({
    name: z.literal('find_free_slots'),
    args: modelRegistry.find_free_slots,
  }),
]);

export type ModelCommand = z.infer<typeof modelCommandSchema>;

export function toCalendarRead(
  command: Exclude<ModelCommand, { name: 'update_event' }>,
): CalendarCommand {
  if (
    command.name === 'search_similar_events' ||
    command.name === 'search_events'
  ) {
    const { keyword, category, range } = command.args;
    return {
      name: 'search_events',
      args: {
        keyword,
        category,
        range,
        semantic: command.name === 'search_similar_events',
      },
    };
  }
  if (command.name === 'get_events') {
    const { start, end } = command.args;
    return { name: 'get_events', args: { start, end } };
  }
  return command;
}

const responseSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('command'), command: modelCommandSchema }),
  z.strictObject({
    kind: z.literal('clarification'),
    question: z.string().trim().min(1).max(600),
  }),
  z.strictObject({ kind: z.literal('unsupported') }),
  z.strictObject({
    kind: z.literal('answer'),
    text: z.string().trim().min(1).max(2000),
  }),
]);

export type ModelDecision = z.infer<typeof responseSchema>;

export const jsonInstructions = `Tool calling is unavailable. Return exactly one JSON object:
{"kind":"command","command":{"name":"<one registered name>","args":{...}}}
or {"kind":"clarification","question":"<question>"} or {"kind":"answer","text":"<grounded answer>"} or {"kind":"unsupported"}.
Registered commands and argument schemas: ${JSON.stringify(calendarTools.map((tool) => tool.function))}`;

function parseJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  try {
    return JSON.parse(fenced?.[1] ?? trimmed);
  } catch {
    throw new OpenRouterError('invalid-response');
  }
}

export function parseDecision(message: CompletionMessage): ModelDecision {
  if (message.tool_calls?.length) {
    if (message.tool_calls.length !== 1)
      throw new OpenRouterError('invalid-response');
    const tool = message.tool_calls[0];
    const result = modelCommandSchema.safeParse({
      name: tool.function.name,
      args: parseJson(tool.function.arguments),
    });
    if (!result.success) throw new OpenRouterError('invalid-response');
    return { kind: 'command', command: result.data };
  }
  const result = responseSchema.safeParse(parseJson(message.content ?? ''));
  if (!result.success) throw new OpenRouterError('invalid-response');
  return result.data;
}
