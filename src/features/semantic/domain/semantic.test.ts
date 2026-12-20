import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalendarService } from '../../calendar/domain/CalendarService';
import type { CalendarEvent } from '../../calendar/domain/event';
import { RuleBasedAssistantEngine } from '../../assistant/domain/RuleBasedAssistantEngine';
import { parseDraft } from '../../assistant/domain/intent';
import { IndexedDbEmbeddingCache } from '../persistence/EmbeddingCache';
import { EMBEDDING_DIMENSIONS, MODEL_VERSION } from './model';
import { evaluationEvents, evaluationQueries } from './evaluationDataset';
import {
  contentFingerprint,
  cosineSimilarity,
  eventText,
  rankEmbeddings,
} from './ranking';
import { SemanticSearch } from './SemanticSearch';

beforeEach(() => vi.stubGlobal('crypto', webcrypto));
afterEach(() => vi.unstubAllGlobals());

function vector(x: number, y = 0): number[] {
  return [x, y, ...Array<number>(EMBEDDING_DIMENSIONS - 2).fill(0)];
}

function mockVector(text: string): number[] {
  if (text === 'career development') return vector(1);
  if (text.startsWith('Technical interview')) return vector(1, 0.1);
  if (text.startsWith('Coding practice')) return vector(1, 0.2);
  if (text.startsWith('Developer networking meetup')) return vector(1, 0.3);
  if (text.startsWith('Update CV')) return vector(1, 0.4);
  return vector(0, 1);
}

let databaseNumber = 0;
function fixture(events: CalendarEvent[] = evaluationEvents) {
  let stored = structuredClone(events);
  const calendar = new CalendarService({
    load: () => structuredClone(stored),
    save: (next) => {
      stored = structuredClone(next);
    },
  });
  const cache = new IndexedDbEmbeddingCache(
    'semantic-test-' + ++databaseNumber,
  );
  const embed = vi.fn(async (texts: string[]) => texts.map(mockVector));
  const stop = vi.fn();
  const clearModelCache = vi.fn(async () => {});
  const semantic = new SemanticSearch(
    calendar,
    true,
    cache,
    () => ({ embed, stop }),
    clearModelCache,
  );
  return { calendar, cache, embed, stop, clearModelCache, semantic };
}

describe('embedding text and cosine ranking', () => {
  it('uses all requested fields and fingerprints content changes', async () => {
    const event = evaluationEvents[0];
    expect(eventText(event)).toContain(event.title);
    expect(eventText(event)).toContain(event.description);
    expect(eventText(event)).toContain(event.category);
    expect(eventText(event)).toContain(event.tags[0]);
    expect(await contentFingerprint(event)).not.toBe(
      await contentFingerprint({ ...event, description: 'Changed' }),
    );
    expect(await contentFingerprint(event)).toBe(
      await contentFingerprint({ ...event, start: '2026-12-22T10:00:00Z' }),
    );
  });

  it('calculates cosine similarity and ranks with deterministic ties and threshold', () => {
    expect(cosineSimilarity([1, 0], [2, 0])).toBe(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBe(-1);
    expect(cosineSimilarity([0, 0], [1, 0])).toBe(0);
    expect(() => cosineSimilarity([1], [1, 2])).toThrow();
    expect(
      rankEmbeddings(
        [1, 0],
        [
          { id: 'b', vector: [1, 0] },
          { id: 'a', vector: [2, 0] },
          { id: 'unrelated', vector: [0, 1] },
          { id: 'close', vector: [0.9, 0.1] },
        ],
        3,
      ).map((result) => result.id),
    ).toEqual(['a', 'b', 'close']);
  });

  it('has a hand-labelled evaluation dataset with valid event IDs', () => {
    const ids = new Set(evaluationEvents.map((event) => event.id));
    expect(ids.size).toBe(evaluationEvents.length);
    expect(evaluationQueries).toHaveLength(5);
    for (const query of evaluationQueries) {
      expect(query.relevantIds.length).toBeGreaterThan(0);
      expect(query.relevantIds.every((id) => ids.has(id))).toBe(true);
    }
  });
});

describe('semantic retrieval and IndexedDB cache', () => {
  it('ranks conceptual matches and applies category and overlapping date ranges', async () => {
    const { semantic, embed } = fixture();
    const result = await semantic.search({ keyword: 'career development' });
    expect(result.mode).toBe('semantic');
    expect(result.events.map((event) => event.id)).toEqual([
      'interview',
      'coding',
      'networking',
      'cv',
    ]);
    const calls = embed.mock.calls.length;
    const filtered = await semantic.search({
      keyword: 'career development',
      category: 'work',
      range: { start: '2026-12-20T00:00:00Z', end: '2026-12-23T00:00:00Z' },
    });
    expect(filtered.events.map((event) => event.id)).toEqual([
      'networking',
      'cv',
    ]);
    expect(embed.mock.calls.length - calls).toBe(1); // Only the query is embedded again.
  });

  it('invalidates cached content and removes deleted events', async () => {
    const { semantic, calendar, cache, embed } = fixture(
      evaluationEvents.slice(0, 2),
    );
    await semantic.search({ keyword: 'career development' });
    expect(await cache.list()).toHaveLength(2);
    const before = (await cache.list()).find(
      (record) => record.id === 'interview',
    );
    const { id, ...input } = calendar.get('interview')!;
    calendar.update(id, { ...input, description: 'Updated description' });
    calendar.delete('coding');
    await semantic.sync(calendar.list());
    expect(await cache.list()).toEqual([]);
    const result = await semantic.search({ keyword: 'career development' });
    expect(result.events.map((event) => event.id)).toEqual(['interview']);
    expect((await cache.list())[0].fingerprint).not.toBe(before?.fingerprint);
    expect(embed.mock.calls.at(-1)?.[0][0]).toContain('Updated description');
  });

  it('rejects vectors from a different model version across cache instances', async () => {
    const name = 'semantic-version-test-' + ++databaseNumber;
    const first = new IndexedDbEmbeddingCache(name);
    const event = evaluationEvents[0];
    const fingerprint = await contentFingerprint(event);
    await first.put([
      {
        id: event.id,
        modelVersion: 'previous-model',
        fingerprint,
        vector: vector(1),
      },
    ]);
    const second = new IndexedDbEmbeddingCache(name);
    expect(await second.list()).toHaveLength(1);
    const { calendar, embed, stop } = fixture([event]);
    const semantic = new SemanticSearch(calendar, true, second, () => ({
      embed,
      stop,
    }));
    await semantic.search({ keyword: 'career development' });
    expect(embed).toHaveBeenCalledTimes(2);
    expect((await second.list())[0].modelVersion).toBe(MODEL_VERSION);
    await second.put([
      {
        id: 'obsolete',
        modelVersion: 'previous-model',
        fingerprint,
        vector: vector(1),
      },
    ]);
    await semantic.sync(calendar.list());
    expect((await second.list()).map((record) => record.id)).toEqual([
      event.id,
    ]);
  });

  it('discards an in-flight result for a deleted event and retries with current data', async () => {
    const { semantic, calendar, cache, embed } = fixture(
      evaluationEvents.slice(0, 2),
    );
    let release!: (vectors: number[][]) => void;
    let started!: () => void;
    const batchStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    embed.mockImplementationOnce(async (texts) => texts.map(mockVector));
    embed.mockImplementationOnce(
      (texts) =>
        new Promise((resolve) => {
          release = resolve;
          started();
          expect(texts).toHaveLength(2);
        }),
    );
    const pending = semantic.search({ keyword: 'career development' });
    await batchStarted;
    calendar.delete('coding');
    await semantic.sync(calendar.list());
    release([vector(1), vector(1)]);
    const result = await pending;
    expect(result.events.map((event) => event.id)).toEqual(['interview']);
    expect((await cache.list()).map((record) => record.id)).toEqual([
      'interview',
    ]);
  });

  it('falls back to keyword search on inference failure or when disabled', async () => {
    const { semantic, embed, stop } = fixture();
    embed.mockRejectedValueOnce(new Error('WASM unavailable'));
    const failed = await semantic.search({
      keyword: 'technical interview',
      category: 'work',
    });
    expect(failed.mode).toBe('keyword');
    expect(failed.events.map((event) => event.id)).toEqual(['interview']);
    expect(failed.note).toContain('unavailable');
    semantic.setEnabled(false);
    const calls = embed.mock.calls.length;
    const disabled = await semantic.search({ keyword: 'technical interview' });
    expect(disabled.events.map((event) => event.id)).toEqual(['interview']);
    expect(embed).toHaveBeenCalledTimes(calls);
    expect(stop).toHaveBeenCalled();
  });

  it('clears model assets and cached vectors and keeps deletion reconciliation active when disabled', async () => {
    const { semantic, calendar, cache, clearModelCache } = fixture(
      evaluationEvents.slice(0, 2),
    );
    await semantic.search({ keyword: 'career development' });
    semantic.setEnabled(false);
    calendar.delete('coding');
    await semantic.sync(calendar.list());
    expect((await cache.list()).map((record) => record.id)).toEqual([
      'interview',
    ]);
    await semantic.clear();
    expect(await cache.list()).toEqual([]);
    expect(clearModelCache).toHaveBeenCalledOnce();
    expect(semantic.getSnapshot().enabled).toBe(false);
  });
});

describe('assistant semantic integration', () => {
  it('parses conceptual requests and preserves category and range filters', async () => {
    const now = new Date('2026-12-19T09:00:00Z');
    expect(
      parseDraft('Find events related to career development.', now),
    ).toMatchObject({
      intent: 'search',
      semantic: true,
      keyword: 'career development',
    });
    const { calendar, semantic } = fixture();
    const engine = new RuleBasedAssistantEngine(
      calendar,
      () => {},
      () => now,
      semantic,
    );
    const reply = await engine.handle({
      type: 'text',
      text: 'Find work events related to career development next week.',
    });
    expect(reply.events?.map((event) => event.id)).toEqual([
      'networking',
      'cv',
    ]);
    const selected = await engine.handle({ type: 'select', id: 'networking' });
    expect(selected.text).toContain('Selected');
    const move = await engine.handle({
      type: 'text',
      text: 'Move it to Friday',
    });
    expect(move.preview?.previous?.id).toBe('networking');
    expect(calendar.get('networking')?.start).toBe('2026-12-21T10:00:00Z');
  });

  it('reports keyword fallback when a semantic request cannot use the model', async () => {
    const { calendar, semantic } = fixture();
    semantic.setEnabled(false);
    const engine = new RuleBasedAssistantEngine(
      calendar,
      () => {},
      () => new Date('2026-12-19T09:00:00Z'),
      semantic,
    );
    const reply = await engine.handle({
      type: 'text',
      text: 'Find events related to technical interview',
    });
    expect(reply.text).toContain('Semantic search is disabled');
    expect(reply.events?.map((event) => event.id)).toEqual(['interview']);
  });
});

it('stops interrupted semantic inference without automatically restarting the model', async () => {
  const { semantic, embed, stop } = fixture(evaluationEvents.slice(0, 1));
  let release!: (vectors: number[][]) => void;
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  embed.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
        started();
      }),
  );
  const pending = semantic.search({ keyword: 'career development' });
  await ready;
  semantic.cancelSearch();
  release([vector(1)]);
  const result = await pending;
  expect(result.mode).toBe('keyword');
  expect(result.note).toContain('stopped');
  expect(embed).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledOnce();
  expect(semantic.getSnapshot().phase).toBe('idle');
  expect((await semantic.search({ keyword: 'career development' })).mode).toBe(
    'semantic',
  );
});
