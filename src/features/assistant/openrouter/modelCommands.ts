import { z } from 'zod';
import {
  commandRegistry,
  commandSchema,
  type CalendarCommand,
} from '../domain/commands';
import {
  OpenRouterError,
  type CompletionMessage,
  type ToolDefinition,
} from './OpenRouterClient';

const descriptions: Record<keyof typeof commandRegistry, string> = {
  create_event:
    'Propose creating one complete event; user confirmation is required.',
  update_event:
    'Propose updating one known event ID with its complete event fields; confirmation is required.',
  delete_event:
    'Propose deleting one known event ID; confirmation is required.',
  get_events:
    'Retrieve actual events overlapping the requested date/time range.',
  search_events:
    'Find events by keyword or category, optionally by date range or semantic meaning.',
  check_conflicts: 'Check actual overlapping events in a date/time range.',
  find_free_slots:
    'Find actual available time intervals of at least the specified number of minutes.',
};

export const calendarTools: ToolDefinition[] = Object.entries(
  commandRegistry,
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

const responseSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('command'), command: commandSchema }),
  z.strictObject({
    kind: z.literal('clarification'),
    question: z.string().trim().min(1).max(600),
  }),
  z.strictObject({ kind: z.literal('unsupported') }),
]);

export type ModelDecision =
  | { kind: 'command'; command: CalendarCommand }
  | { kind: 'clarification'; question: string }
  | { kind: 'unsupported' };

export const jsonInstructions = `Tool calling is unavailable. Return exactly one JSON object:
{"kind":"command","command":{"name":"<one registered name>","args":{...}}}
or {"kind":"clarification","question":"<question>"} or {"kind":"unsupported"}.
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
    const result = commandSchema.safeParse({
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
