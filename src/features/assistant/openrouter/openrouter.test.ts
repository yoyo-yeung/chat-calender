import { describe, expect, it, vi } from 'vitest';
import type { SemanticSearchProvider } from '../../semantic/domain/SemanticSearch';
import { CalendarService } from '../../calendar/domain/CalendarService';
import type { CalendarEvent, EventInput } from '../../calendar/domain/event';
import { eventInput } from '../domain/commands';
import { RuleBasedAssistantEngine } from '../domain/RuleBasedAssistantEngine';
import { OpenRouterAssistantEngine } from './OpenRouterAssistantEngine';
import {
  DEFAULT_OPENROUTER_MODEL,
  OPENROUTER_BASE_URL,
  OpenRouterClient,
  parseFreeModels,
  type CompletionMessage,
} from './OpenRouterClient';
import {
  calendarTools,
  jsonInstructions,
  parseDecision,
} from './modelCommands';

// Random non-secret test data; no real or reusable account credential is used.
const fakeCredential = () => crypto.randomUUID();
const now = new Date('2026-12-19T09:00:00Z');
const createInput: EventInput = {
  title: 'Lunch',
  description: '',
  tags: [],
  category: 'personal',
  allDay: false,
  start: '2026-12-20T12:00:00Z',
  end: '2026-12-20T13:00:00Z',
};

function model(
  id: string,
  parameters = ['tools', 'max_tokens', 'response_format'],
) {
  return {
    id,
    name: id,
    pricing: { prompt: '0', completion: '0', request: '0' },
    supported_parameters: parameters,
    architecture: { input_modalities: ['text'], output_modalities: ['text'] },
  };
}
const freeRouter = model(DEFAULT_OPENROUTER_MODEL);
const jsonModel = model('example/json:free', ['response_format', 'max_tokens']);

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function tool(name: string, args: unknown): CompletionMessage {
  return {
    content: null,
    tool_calls: [
      {
        id: 'call-1',
        type: 'function',
        function: { name, arguments: JSON.stringify(args) },
      },
    ],
  };
}

function completion(message: CompletionMessage) {
  return json({
    choices: [
      {
        message,
        finish_reason: message.tool_calls?.length ? 'tool_calls' : 'stop',
      },
    ],
  });
}

function mockApi(
  answers: (Response | (() => Promise<Response>))[],
  catalog = [freeRouter, jsonModel],
) {
  const bodies: Record<string, unknown>[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url.endsWith('/models')) return json({ data: catalog });
    if (url.endsWith('/key')) return json({ data: { label: 'test account' } });
    if (!url.endsWith('/chat/completions'))
      throw new Error('Unexpected endpoint');
    bodies.push(JSON.parse(String(init?.body)));
    const response = answers.shift();
    if (!response) throw new Error('Unexpected completion request');
    return typeof response === 'function' ? response() : response;
  });
  return { client: new OpenRouterClient(fetcher), fetcher, bodies };
}

function fixture(
  answers: Response[] = [],
  modelId = DEFAULT_OPENROUTER_MODEL,
  key: string = fakeCredential(),
  semanticSearch?: SemanticSearchProvider,
) {
  let records: CalendarEvent[] = [];
  let nextId = 0;
  const calendar = new CalendarService(
    {
      load: () => structuredClone(records),
      save: (next) => {
        records = structuredClone(next);
      },
    },
    () => String(++nextId),
  );
  const onMutation = vi.fn();
  const basic = new RuleBasedAssistantEngine(
    calendar,
    onMutation,
    () => now,
    semanticSearch,
  );
  const api = mockApi(answers);
  const engine = new OpenRouterAssistantEngine(
    basic,
    calendar,
    api.client,
    () => ({ key, model: modelId }),
    () => now,
  );
  const send = (text: string) => engine.handle({ type: 'text', text });
  const add = (
    title: string,
    description = '',
    start = '2026-12-20T12:00:00Z',
    end = '2026-12-20T13:00:00Z',
  ) => calendar.create({ ...createInput, title, description, start, end });
  return { calendar, basic, engine, send, add, onMutation, key, api };
}

describe('OpenRouter catalog, transport and command validation', () => {
  it('allows only verified zero-price free text models', () => {
    const options = parseFreeModels({
      data: [
        freeRouter,
        jsonModel,
        model('example/paid'),
        {
          ...model('example/paid-variant:free'),
          pricing: { prompt: '0.000001', completion: '0' },
        },
        {
          ...model('example/request:free'),
          pricing: { prompt: '0', completion: '0', request: '1' },
        },
        {
          ...model('example/underflow:free'),
          pricing: { prompt: '1e-999', completion: '0' },
        },
        { ...model('example/missing:free'), pricing: { prompt: '0' } },
        {
          ...model('example/audio:free'),
          architecture: {
            input_modalities: ['text'],
            output_modalities: ['audio'],
          },
        },
      ],
    });
    expect(options.map((option) => option.id)).toEqual([
      DEFAULT_OPENROUTER_MODEL,
      jsonModel.id,
    ]);
    expect(options[0].supportsTools).toBe(true);
    expect(options[1].supportsTools).toBe(false);
  });

  it('checks the current catalog and sends only a zero-price free model request', async () => {
    const api = mockApi([
      completion(tool('create_event', { event: createInput })),
    ]);
    const credential = fakeCredential();
    const result = await api.client.complete({
      key: credential,
      model: DEFAULT_OPENROUTER_MODEL,
      messages: [{ role: 'user', content: 'Add lunch tomorrow at noon' }],
      tools: calendarTools,
      jsonInstructions,
    });
    expect(parseDecision(result)).toMatchObject({
      kind: 'command',
      command: { name: 'create_event' },
    });
    expect(api.fetcher.mock.calls[0][0]).toBe(OPENROUTER_BASE_URL + '/models');
    const request = api.fetcher.mock.calls[1][1]!;
    expect(request.headers).toMatchObject({
      Authorization: 'Bearer ' + credential,
    });
    expect(request.credentials).toBe('omit');
    expect(request.body).not.toContain(credential);
    expect(api.bodies[0]).toMatchObject({
      model: DEFAULT_OPENROUTER_MODEL,
      provider: {
        require_parameters: true,
        max_price: { prompt: 0, completion: 0, request: 0, image: 0 },
      },
    });
    expect(api.bodies[0]).not.toHaveProperty('models');
    expect(api.bodies[0].tools).toEqual(calendarTools);
  });

  it('uses structured JSON only when the selected model does not support tools', async () => {
    const response = {
      kind: 'command',
      command: { name: 'create_event', args: { event: createInput } },
    };
    const api = mockApi([completion({ content: JSON.stringify(response) })]);
    await api.client.complete({
      key: fakeCredential(),
      model: jsonModel.id,
      messages: [{ role: 'user', content: 'Add lunch' }],
      tools: calendarTools,
      jsonInstructions,
    });
    expect(api.bodies[0]).not.toHaveProperty('tools');
    expect(api.bodies[0]).toMatchObject({
      response_format: { type: 'json_object' },
    });
    expect(api.bodies[0].messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ content: jsonInstructions }),
      ]),
    );
  });

  it('never posts to an unverified, paid or disappeared model', async () => {
    const api = mockApi([]);
    const options = {
      key: fakeCredential(),
      messages: [],
      tools: calendarTools,
      jsonInstructions,
    };
    await expect(
      api.client.complete({ ...options, model: 'example/paid' }),
    ).rejects.toMatchObject({ code: 'unavailable' });
    await expect(
      api.client.complete({ ...options, model: 'example/gone:free' }),
    ).rejects.toMatchObject({ code: 'unavailable' });
    expect(api.bodies).toHaveLength(0);
  });

  it('tests authentication without making a completion request', async () => {
    const api = mockApi([]);
    await api.client.testConnection(fakeCredential());
    expect(api.fetcher).toHaveBeenCalledOnce();
    expect(api.fetcher.mock.calls[0][0]).toBe(OPENROUTER_BASE_URL + '/key');
    expect(api.bodies).toEqual([]);
  });

  it('returns the daily free allowance when the key endpoint provides it', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      json({
        data: {
          free_model_daily_requests: { used: 1, limit: 1000, remaining: 999 },
        },
      }),
    );
    expect(
      await new OpenRouterClient(fetcher).testConnection(fakeCredential()),
    ).toEqual({ used: 1, limit: 1000, remaining: 999 });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it.each([
    ['upstream_provider_shared_pool', 'temporarily overloaded'],
    ['openrouter_free_tier_per_minute', 'shared free-model per-minute limit'],
    ['unknown-source', 'daily allowance'],
  ])(
    'explains rate-limit source %s using safe text',
    async (source, message) => {
      const credential = fakeCredential();
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
        json(
          {
            error: {
              message: credential,
              metadata: { limit_source: source, remedy_hint: credential },
            },
          },
          429,
        ),
      );
      const result = new OpenRouterClient(fetcher).testConnection(credential);
      await expect(result).rejects.toMatchObject({
        code: 'rate-limit',
        message: expect.stringContaining(message),
      });
      await expect(result).rejects.toMatchObject({
        message: expect.not.stringContaining(credential),
      });
      expect(fetcher).toHaveBeenCalledOnce();
    },
  );

  it.each([
    [401, 'authentication'],
    [403, 'authentication'],
    [429, 'rate-limit'],
    [402, 'unavailable'],
    [503, 'unavailable'],
  ])(
    'handles HTTP %s without exposing raw response content',
    async (status, code) => {
      const credential = fakeCredential();
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValue(json({ error: credential }, status as number));
      const client = new OpenRouterClient(fetcher);
      await expect(client.testConnection(credential)).rejects.toMatchObject({
        code,
        message: expect.not.stringContaining(credential),
      });
    },
  );

  it('handles network errors, request timeouts and cancellation safely', async () => {
    const credential = fakeCredential();
    const broken = new OpenRouterClient(
      vi.fn<typeof fetch>().mockRejectedValue(new Error(credential)),
    );
    await expect(broken.testConnection(credential)).rejects.toMatchObject({
      code: 'network',
      message: expect.not.stringContaining(credential),
    });
    const waiting = vi.fn<typeof fetch>(
      (_, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          );
        }),
    );
    await expect(
      new OpenRouterClient(waiting, 10).testConnection(credential),
    ).rejects.toMatchObject({ code: 'timeout' });
    const controller = new AbortController();
    const pending = new OpenRouterClient(waiting).testConnection(
      credential,
      controller.signal,
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
  });

  it('rejects invalid arguments, unknown commands, multiple calls and malformed structured output', () => {
    expect(calendarTools).toHaveLength(8);
    expect(() => parseDecision(tool('delete_event', { id: '' }))).toThrow();
    expect(() =>
      parseDecision(tool('execute_code', { code: 'anything' })),
    ).toThrow();
    expect(() =>
      parseDecision(
        tool('create_event', { event: { title: 'Missing fields' } }),
      ),
    ).toThrow();
    expect(() =>
      parseDecision({
        tool_calls: [
          tool('delete_event', { id: '1' }).tool_calls![0],
          tool('delete_event', { id: '2' }).tool_calls![0],
        ],
      }),
    ).toThrow();
    expect(() =>
      parseDecision({ content: 'You have 10 fabricated events.' }),
    ).toThrow();
    expect(() =>
      parseDecision({
        content:
          '{"kind":"command","command":{"name":"delete_event","args":{}}}',
      }),
    ).toThrow();
  });
});

describe('AI assistant conversation and shared safety', () => {
  it('previews a valid tool command and confirms it locally without another request', async () => {
    const { engine, send, calendar, api, onMutation } = fixture([
      completion(tool('create_event', { event: createInput })),
    ]);
    const preview = await send(
      'Could you put lunch on my schedule tomorrow at noon?',
    );
    expect(preview.preview?.action).toBe('create');
    expect(calendar.list()).toEqual([]);
    expect((await engine.handle({ type: 'confirm' })).text).toContain(
      'Created',
    );
    expect(calendar.list()).toHaveLength(1);
    expect(api.bodies).toHaveLength(1);
    expect(onMutation).toHaveBeenCalledOnce();
    await engine.handle({ type: 'undo' });
    expect(calendar.list()).toEqual([]);
  });

  it('previews a validated JSON command and maintains clarification history', async () => {
    const { send, engine, calendar, api } = fixture(
      [
        completion({
          content: JSON.stringify({
            kind: 'clarification',
            question: 'What time should lunch start?',
          }),
        }),
        completion({
          content: JSON.stringify({
            kind: 'command',
            command: { name: 'create_event', args: { event: createInput } },
          }),
        }),
      ],
      jsonModel.id,
    );
    expect((await send('Put lunch in tomorrow’s schedule')).text).toContain(
      'What time',
    );
    const result = await send('Noon please');
    expect(result.preview?.event.title).toBe('Lunch');
    expect(calendar.list()).toEqual([]);
    const messages = JSON.stringify(api.bodies[1].messages);
    expect(messages).toContain('Put lunch in tomorrow');
    expect(messages).toContain('What time should lunch start');
    await engine.handle({ type: 'confirm' });
    expect(calendar.list()).toHaveLength(1);
  });

  it('looks up a unique existing event and requires confirmation before deleting', async () => {
    const answers = [
      completion(tool('search_events', { keyword: 'Dentist', lookup: true })),
      completion(tool('delete_event', { id: '1' })),
    ];
    const { send, engine, calendar, add, api } = fixture(answers);
    const event = add('Dentist appointment', 'Sensitive clinical details');
    add('Unrelated event', 'Unrelated private information');
    const pending = await send('Delete my dentist appointment');
    expect(pending.preview?.previous).toEqual(event);
    expect(calendar.list()).toHaveLength(2);
    const context = JSON.stringify(api.bodies[1].messages);
    expect(context).toContain('Dentist appointment');
    expect(context).not.toContain('Sensitive clinical details');
    expect(context).not.toContain('Unrelated private information');
    expect(api.bodies[0].messages).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          content: expect.stringContaining('Unrelated private information'),
        }),
      ]),
    );
    await engine.handle({ type: 'confirm' });
    expect(calendar.get(event.id)).toBeUndefined();
    expect(api.bodies).toHaveLength(2);
    await engine.handle({ type: 'undo' });
    expect(calendar.get(event.id)).toEqual(event);
  });

  it('asks the user to select between ambiguous matches before proposing a destructive action', async () => {
    const { add, send, engine, calendar, api } = fixture([
      completion(tool('search_events', { keyword: 'Gym', lookup: true })),
      completion(tool('delete_event', { id: '2' })),
    ]);
    add('Gym session');
    const second = add(
      'Gym session',
      '',
      '2026-12-21T12:00:00Z',
      '2026-12-21T13:00:00Z',
    );
    const ambiguous = await send('Delete my gym session');
    expect(ambiguous.choices).toHaveLength(2);
    expect(api.bodies).toHaveLength(2);
    expect(calendar.list()).toHaveLength(2);
    expect((await send('yes')).choices).toHaveLength(2);
    expect(calendar.list()).toHaveLength(2);
    const proposal = await engine.handle({ type: 'select', id: second.id });
    expect(proposal.preview?.previous?.id).toBe(second.id);
    expect(calendar.list()).toHaveLength(2);
    await engine.handle({ type: 'confirm' });
    expect(calendar.get(second.id)).toBeUndefined();
  });

  it('rejects guessed event IDs and prevents stale destructive confirmations', async () => {
    const { send, add, calendar, engine } = fixture([
      completion(tool('delete_event', { id: '1' })),
      completion(tool('search_events', { keyword: 'Lunch', lookup: true })),
      completion(tool('delete_event', { id: '1' })),
    ]);
    const first = add('Lunch');
    expect((await send('Delete my lunch')).preview).toBeUndefined();
    expect(calendar.get(first.id)).toEqual(first);
    const reply = await send('Delete lunch');
    expect(reply.preview?.action).toBe('delete');
    calendar.update(first.id, { ...createInput, title: 'Changed lunch' });
    expect((await engine.handle({ type: 'confirm' })).text).toContain(
      'changed since the preview',
    );
    expect(calendar.get(first.id)?.title).toBe('Changed lunch');
  });

  it('summarises only actual results and does not send calendar contents in the initial request', async () => {
    const { send, add, api } = fixture([
      completion(
        tool('get_events', {
          start: '2026-12-20T00:00:00Z',
          end: '2026-12-21T00:00:00Z',
          summary: true,
        }),
      ),
    ]);
    const actual = add('Lunch', 'Private appointment detail');
    const reply = await send('Summarise tomorrow’s scheduled events');
    expect(reply.events).toEqual([actual]);
    expect(reply.text).toContain('1 scheduled event');
    expect(JSON.stringify(api.bodies[0])).not.toContain(
      'Private appointment detail',
    );
  });

  it.each([401, 429, 503])(
    'reports HTTP %s without invoking the rule-based parser',
    async (status) => {
      const { send, calendar, engine } = fixture([
        json({ error: 'raw provider payload' }, status),
      ]);
      const reply = await send('Add lunch tomorrow at 12 pm');
      expect(reply.text).toContain('switch to Basic mode');
      expect(reply.text).not.toContain('raw provider payload');
      expect(reply.preview).toBeUndefined();
      expect(calendar.list()).toEqual([]);
      await engine.handle({ type: 'confirm' });
      expect(calendar.list()).toHaveLength(0);
    },
  );

  it('reports a missing key or invalid structured response without executing model data', async () => {
    const missing = fixture([], DEFAULT_OPENROUTER_MODEL, '');
    expect(
      (await missing.send('Add lunch tomorrow at 12 pm')).preview,
    ).toBeUndefined();
    expect(missing.api.fetcher).not.toHaveBeenCalled();
    const invalid = fixture([
      completion(tool('create_event', { event: { title: 'Invalid' } })),
    ]);
    const reply = await invalid.send('Tell me a joke');
    expect(reply.text).toContain('switch to Basic mode');
    expect(reply.preview).toBeUndefined();
    expect(invalid.calendar.list()).toEqual([]);
  });

  it('uses semantic search to identify an event and adds a tag without changing dates or existing tags', async () => {
    const { send, calendar, engine, api } = fixture(
      [
        completion(
          tool('search_similar_events', {
            keyword: 'career development',
            lookup: true,
          }),
        ),
        completion(tool('update_event', { id: '1', addTags: ['yes'] })),
      ],
      DEFAULT_OPENROUTER_MODEL,
      fakeCredential(),
      { search: async () => ({ mode: 'semantic', events: [event] }) },
    );
    const event = calendar.create({
      ...createInput,
      title: 'Technical interview',
      tags: ['career'],
    });
    const preview = await send('Add "yes" tag to my career development item');
    expect(preview.preview?.event).toEqual({
      ...eventInput(event),
      tags: ['career', 'yes'],
    });
    expect(calendar.get(event.id)).toEqual(event);
    expect(api.bodies).toHaveLength(2);
    await engine.handle({ type: 'confirm' });
    expect(calendar.get(event.id)).toEqual({
      ...event,
      tags: ['career', 'yes'],
    });
  });

  it('handles a short tag-edit follow-up on a selected item without date clarification', async () => {
    const { send, engine, calendar } = fixture([
      completion(tool('search_events', { keyword: 'Lunch', lookup: false })),
      completion({
        content: JSON.stringify({ kind: 'answer', text: 'Found lunch.' }),
      }),
      completion(tool('update_event', { id: '1', addTags: ['yes'] })),
    ]);
    const event = calendar.create({
      ...createInput,
      tags: ['existing'],
      location: 'Cafe',
    });
    await send('Find lunch');
    await engine.handle({ type: 'select', id: event.id });
    const preview = await send('add "yes" tag');
    expect(preview.preview?.event).toEqual({
      ...eventInput(event),
      tags: ['existing', 'yes'],
    });
    expect(calendar.get(event.id)).toEqual(event);
    await engine.handle({ type: 'confirm' });
    expect(calendar.get(event.id)).toEqual({
      ...event,
      tags: ['existing', 'yes'],
    });
  });

  it('previews a tag edit for every matching event and confirms only the selected update locally', async () => {
    const { send, engine, calendar, api, onMutation } = fixture([
      completion(
        tool('get_events', {
          start: '2026-12-20T00:00:00Z',
          end: '2026-12-21T00:00:00Z',
          lookup: true,
          update: { addTags: ['follow-up'] },
        }),
      ),
    ]);
    const first = calendar.create({
      ...createInput,
      title: 'Interview',
      tags: ['career'],
    });
    const second = calendar.create({
      ...createInput,
      title: 'Review',
      tags: ['work'],
      start: '2026-12-20T15:00:00Z',
      end: '2026-12-20T16:00:00Z',
    });
    const reply = await send("Add the tag follow-up to tomorrow's event");
    expect(reply.updateChoices?.map((choice) => choice.id)).toEqual([
      first.id,
      second.id,
    ]);
    expect(reply.updateChoices?.map((choice) => choice.preview.event)).toEqual([
      { ...eventInput(first), tags: ['career', 'follow-up'] },
      { ...eventInput(second), tags: ['work', 'follow-up'] },
    ]);
    expect(calendar.list()).toEqual([first, second]);
    expect((await send('yes')).updateChoices).toHaveLength(2);
    expect(calendar.list()).toEqual([first, second]);

    const changed = await engine.handle({
      type: 'confirm-update',
      id: second.id,
    });
    expect(changed.text).toContain('Updated');
    expect(calendar.get(first.id)).toEqual(first);
    expect(calendar.get(second.id)).toEqual({
      ...second,
      tags: ['work', 'follow-up'],
    });
    expect(onMutation).toHaveBeenCalledOnce();
    expect(api.bodies).toHaveLength(1);
    expect(
      (await engine.handle({ type: 'confirm-update', id: first.id })).text,
    ).toContain('no matching update');
    await engine.handle({ type: 'undo' });
    expect(calendar.list()).toEqual([first, second]);
  });

  it('retains the original edit request when a model omits the lookup flag and answers with a list', async () => {
    const { send, engine, calendar, api, add } = fixture([
      completion(
        tool('get_events', {
          start: '2026-12-20T00:00:00Z',
          end: '2026-12-21T00:00:00Z',
        }),
      ),
      completion({
        content: JSON.stringify({
          kind: 'answer',
          text: 'Which event should I tag?',
        }),
      }),
      completion(tool('update_event', { id: '2', addTags: ['follow-up'] })),
    ]);
    add('Interview');
    const selected = add('Review');
    const prompt = "Add the tag follow-up to tomorrow's event";
    expect((await send(prompt)).events).toHaveLength(2);
    const reply = await engine.handle({ type: 'select', id: selected.id });
    expect(reply.preview?.event.tags).toEqual(['follow-up']);
    expect(reply.preview?.previous?.id).toBe(selected.id);
    expect(calendar.get(selected.id)).toEqual(selected);
    expect(JSON.stringify(api.bodies[2].messages)).toContain(prompt);
    expect(JSON.stringify(api.bodies[2].messages)).toContain(
      'I selected event ID',
    );
    await engine.handle({ type: 'confirm' });
    expect(calendar.get(selected.id)?.tags).toEqual(['follow-up']);
  });

  it('resolves an explicit ambiguous lookup into confirmation cards even when the first tool omitted the patch', async () => {
    const { send, calendar, engine, add, api } = fixture([
      completion(
        tool('get_events', {
          start: '2026-12-20T00:00:00Z',
          end: '2026-12-21T00:00:00Z',
          lookup: true,
        }),
      ),
      completion(tool('update_event', { id: '1', addTags: ['follow-up'] })),
    ]);
    const first = add('Interview');
    const second = add('Review');
    const reply = await send("Add the tag follow-up to tomorrow's event");
    expect(reply.updateChoices?.map((candidate) => candidate.id)).toEqual([
      first.id,
      second.id,
    ]);
    await engine.handle({ type: 'confirm-update', id: second.id });
    expect(calendar.get(second.id)?.tags).toEqual(['follow-up']);
    expect(calendar.get(first.id)).toEqual(first);
    expect(api.bodies).toHaveLength(2);
  });

  it('accepts a validated update proposal after a read tool omitted the lookup flag', async () => {
    const { send, calendar, engine, add } = fixture([
      completion(
        tool('get_events', {
          start: '2026-12-20T00:00:00Z',
          end: '2026-12-21T00:00:00Z',
        }),
      ),
      completion(tool('update_event', { id: '1', addTags: ['follow-up'] })),
    ]);
    const first = add('Interview');
    const second = add('Review');
    const reply = await send("Add the tag follow-up to tomorrow's event");
    expect(reply.updateChoices).toHaveLength(2);
    await engine.handle({ type: 'confirm-update', id: second.id });
    expect(calendar.get(first.id)).toEqual(first);
    expect(calendar.get(second.id)?.tags).toEqual(['follow-up']);
  });

  it('rejects stale update choices and cancels the entire choice list safely', async () => {
    const lookup = () =>
      completion(
        tool('get_events', {
          start: '2026-12-20T00:00:00Z',
          end: '2026-12-21T00:00:00Z',
          lookup: true,
          update: { addTags: ['follow-up'] },
        }),
      );
    const { send, calendar, engine, add } = fixture([lookup(), lookup()]);
    const first = add('Interview');
    const second = add('Review');
    await send("Add the tag follow-up to tomorrow's event");
    const changed = calendar.update(first.id, {
      ...eventInput(first),
      title: 'Changed manually',
    });
    expect(
      (await engine.handle({ type: 'confirm-update', id: first.id })).text,
    ).toContain('changed since the preview');
    expect(calendar.get(first.id)).toEqual(changed);
    expect(calendar.get(second.id)).toEqual(second);
    await send("Add the tag follow-up to tomorrow's event");
    await engine.handle({ type: 'cancel' });
    expect(
      (await engine.handle({ type: 'confirm-update', id: second.id })).text,
    ).toContain('no matching update');
    expect(calendar.get(second.id)).toEqual(second);
  });

  it('asks for renewed confirmation when a candidate preview gains a conflict', async () => {
    const { send, calendar, engine, add } = fixture([
      completion(
        tool('get_events', {
          start: '2026-12-20T00:00:00Z',
          end: '2026-12-21T00:00:00Z',
          lookup: true,
          update: { addTags: ['follow-up'] },
        }),
      ),
    ]);
    const first = add('Interview');
    add('Review', '', '2026-12-20T15:00:00Z', '2026-12-20T16:00:00Z');
    await send("Add the tag follow-up to tomorrow's event");
    add('New conflict');
    const refreshed = await engine.handle({
      type: 'confirm-update',
      id: first.id,
    });
    expect(refreshed.preview?.conflicts).toHaveLength(1);
    expect(calendar.get(first.id)).toEqual(first);
    await engine.handle({ type: 'confirm' });
    expect(calendar.get(first.id)?.tags).toEqual(['follow-up']);
  });

  it('lets the LLM answer using actual read results and preserves event cards', async () => {
    const { send, add, api } = fixture([
      completion(tool('search_events', { keyword: 'Lunch' })),
      completion({
        content: JSON.stringify({
          kind: 'answer',
          text: 'Lunch is on your calendar tomorrow.',
        }),
      }),
    ]);
    const event = add('Lunch');
    const reply = await send('Is lunch on my schedule?');
    expect(reply.text).toBe('Lunch is on your calendar tomorrow.');
    expect(reply.events).toEqual([event]);
    expect(JSON.stringify(api.bodies[1].messages)).toContain(event.id);
  });

  it('cancels in-flight AI requests without falling back to a mutation proposal', async () => {
    const { calendar, basic } = fixture();
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const fetcher = vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).endsWith('/models')) return json({ data: [freeRouter] });
      started();
      return new Promise((_, reject) =>
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        ),
      );
    });
    const engine = new OpenRouterAssistantEngine(
      basic,
      calendar,
      new OpenRouterClient(fetcher),
      () => ({ key: fakeCredential(), model: DEFAULT_OPENROUTER_MODEL }),
      () => now,
    );
    const pending = engine.handle({
      type: 'text',
      text: 'Add lunch tomorrow at 12 pm',
    });
    await ready;
    engine.cancelRequest();
    expect((await pending).text).toContain('cancelled');
    expect(calendar.list()).toEqual([]);
    expect((await engine.handle({ type: 'confirm' })).text).toContain(
      'no action',
    );
  });
});
