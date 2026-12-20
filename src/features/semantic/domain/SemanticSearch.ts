import { z } from 'zod';
import {
  filterEventsInRange,
  filterEvents,
  type CalendarService,
} from '../../calendar/domain/CalendarService';
import {
  categorySchema,
  type CalendarEvent,
} from '../../calendar/domain/event';
import {
  IndexedDbEmbeddingCache,
  validEmbedding,
  type CachedEmbedding,
  type EmbeddingCache,
} from '../persistence/EmbeddingCache';
import { WorkerEmbedder } from '../worker/WorkerEmbedder';
import type { Embedder, ModelProgress } from '../worker/protocol';
import { isEmbeddingVector, MODEL_CACHE, MODEL_VERSION } from './model';
import { contentFingerprint, eventText, rankEmbeddings } from './ranking';

export const searchRangeSchema = z
  .strictObject({
    start: z.iso.datetime({ offset: true }),
    end: z.iso.datetime({ offset: true }),
  })
  .refine(
    ({ start, end }) => Date.parse(start) < Date.parse(end),
    'End must be after start.',
  );

export const semanticSearchSchema = z.strictObject({
  keyword: z.string().trim().min(1),
  category: categorySchema.optional(),
  range: searchRangeSchema.optional(),
});

export type SemanticQuery = z.infer<typeof semanticSearchSchema>;

export interface SemanticResult {
  events: CalendarEvent[];
  mode: 'semantic' | 'keyword';
  note?: string;
}

export interface SemanticSearchProvider {
  search(query: SemanticQuery): Promise<SemanticResult>;
  cancelSearch?(): void;
}

export interface SemanticStatus {
  enabled: boolean;
  phase:
    | 'idle'
    | 'loading'
    | 'downloading'
    | 'searching'
    | 'ready'
    | 'error'
    | 'clearing';
  detail?: string;
  percent?: number;
}

export function filterCandidates(
  events: CalendarEvent[],
  filters: Pick<SemanticQuery, 'category' | 'range'>,
): CalendarEvent[] {
  const matching = filterEvents(events, '', filters.category ?? 'all');
  if (!filters.range) return matching;
  const range = searchRangeSchema.parse(filters.range);
  return filterEventsInRange(
    matching,
    new Date(range.start),
    new Date(range.end),
  );
}

async function fingerprints(
  events: CalendarEvent[],
): Promise<Map<string, string>> {
  return new Map(
    await Promise.all(
      events.map(
        async (event) => [event.id, await contentFingerprint(event)] as const,
      ),
    ),
  );
}

async function deleteModelCache() {
  if (typeof caches !== 'undefined') await caches.delete(MODEL_CACHE);
}

type EmbedderFactory = (
  onProgress: (progress: ModelProgress) => void,
) => Embedder;

export class SemanticSearch implements SemanticSearchProvider {
  private state: SemanticStatus;
  private listeners = new Set<() => void>();
  private generation = 0;
  private cancellation = 0;
  private stopped = false;
  private syncVersion = 0;
  private cacheQueue: Promise<void> = Promise.resolve();
  private embedder: Embedder;

  constructor(
    private readonly calendar: Pick<CalendarService, 'list'>,
    enabled = true,
    private readonly cache: EmbeddingCache = new IndexedDbEmbeddingCache(),
    createEmbedder: EmbedderFactory = (onProgress) =>
      new WorkerEmbedder(onProgress),
    private readonly clearModelCache: () => Promise<void> = deleteModelCache,
  ) {
    this.state = { enabled, phase: 'idle' };
    this.embedder = createEmbedder((progress) => {
      if (!this.state.enabled || this.stopped) return;
      this.publish({
        enabled: true,
        phase: progress.phase === 'ready' ? 'searching' : progress.phase,
        detail: progress.file,
        percent: Number.isFinite(progress.percent)
          ? Math.max(0, Math.min(100, progress.percent!))
          : undefined,
      });
    });
  }

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private publish(state: SemanticStatus) {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }

  private withCache<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.cacheQueue.then(operation);
    this.cacheQueue = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  // Called even when search is disabled. Deletions and edits must prune old vectors.
  async sync(events: CalendarEvent[]): Promise<void> {
    this.stopped = false;
    ++this.generation;
    const version = ++this.syncVersion;
    try {
      await this.withCache(async () => {
        if (version !== this.syncVersion) return;
        const cachedIds = new Set(await this.cache.ids());
        if (!cachedIds.size || version !== this.syncVersion) return;
        const keys = await fingerprints(
          events.filter((event) => cachedIds.has(event.id)),
        );
        if (version !== this.syncVersion) return;
        await this.cache.prune(keys, MODEL_VERSION, cachedIds);
      });
    } catch {
      // Storage may be unavailable; every lookup independently checks the fingerprint.
    }
  }

  setEnabled(enabled: boolean) {
    if (this.state.phase === 'clearing' || enabled === this.state.enabled)
      return;
    ++this.generation;
    if (!enabled) {
      ++this.cancellation;
      this.embedder.stop();
    }
    this.publish({ enabled, phase: 'idle' });
  }

  cancelSearch() {
    ++this.generation;
    ++this.cancellation;
    this.embedder.stop();
    if (this.state.phase !== 'clearing')
      this.publish({ enabled: this.state.enabled, phase: 'idle' });
  }

  stop() {
    this.stopped = true;
    this.cancelSearch();
  }

  async clear(): Promise<void> {
    ++this.generation;
    ++this.cancellation;
    this.embedder.stop();
    this.publish({ enabled: false, phase: 'clearing' });
    const results = await Promise.allSettled([
      this.withCache(() => this.cache.clear()),
      this.clearModelCache(),
    ]);
    if (results.some((result) => result.status === 'rejected')) {
      this.publish({
        enabled: false,
        phase: 'error',
        detail: 'Could not clear all local semantic data. Try again.',
      });
      return;
    }
    this.publish({
      enabled: false,
      phase: 'idle',
      detail: 'Model assets and embeddings cleared.',
    });
  }

  private keywordResult(query: SemanticQuery, note: string): SemanticResult {
    const candidates = filterCandidates(this.calendar.list(), query);
    return {
      mode: 'keyword',
      events: filterEvents(candidates, query.keyword, 'all'),
      note,
    };
  }

  async search(input: SemanticQuery): Promise<SemanticResult> {
    const query = semanticSearchSchema.parse(input);
    const cancellation = this.cancellation;
    if (!this.state.enabled || this.stopped)
      return this.keywordResult(
        query,
        'Semantic search is disabled. Showing keyword matches.',
      );

    // Retry once if calendar contents change while inference is in flight.
    for (let attempt = 0; attempt < 2; attempt++) {
      if (cancellation !== this.cancellation)
        return this.keywordResult(
          query,
          'Semantic search stopped. Showing keyword matches.',
        );
      if (!this.state.enabled || this.stopped)
        return this.keywordResult(
          query,
          'Semantic search is disabled. Showing keyword matches.',
        );
      const generation = this.generation;
      const allEvents = this.calendar.list();
      const snapshot = JSON.stringify(allEvents);
      const candidates = filterCandidates(allEvents, query);
      if (!candidates.length) return { mode: 'semantic', events: [] };
      try {
        const result = await this.rank(query, candidates, generation, snapshot);
        if (result) return result;
      } catch (error) {
        if (!this.state.enabled || this.stopped)
          return this.keywordResult(
            query,
            'Semantic search is disabled. Showing keyword matches.',
          );
        if (generation !== this.generation) continue;
        this.embedder.stop();
        const detail =
          error instanceof Error ? error.message : 'The model could not run.';
        this.publish({ enabled: true, phase: 'error', detail });
        return this.keywordResult(
          query,
          'Semantic model unavailable. Showing keyword matches.',
        );
      }
    }
    if (cancellation !== this.cancellation)
      return this.keywordResult(
        query,
        'Semantic search stopped. Showing keyword matches.',
      );
    if (this.state.enabled && !this.stopped)
      this.publish({ enabled: true, phase: 'idle' });
    return this.keywordResult(
      query,
      'Calendar changed during semantic search. Showing current keyword matches.',
    );
  }

  private stillCurrent(generation: number, snapshot: string): boolean {
    return (
      this.state.enabled &&
      !this.stopped &&
      generation === this.generation &&
      snapshot === JSON.stringify(this.calendar.list())
    );
  }

  private async rank(
    query: SemanticQuery,
    candidates: CalendarEvent[],
    generation: number,
    snapshot: string,
  ): Promise<SemanticResult | null> {
    this.publish({ enabled: true, phase: 'searching' });
    const keys = await fingerprints(candidates);
    let cacheWarning = false;
    let records: CachedEmbedding[] = [];
    try {
      records = await this.withCache(() => this.cache.list());
    } catch {
      cacheWarning = true;
    }
    const cached = new Map(records.map((record) => [record.id, record]));
    const ranked: { id: string; vector: number[] }[] = [];
    const missing: CalendarEvent[] = [];
    for (const event of candidates) {
      const record = cached.get(event.id);
      if (
        record &&
        validEmbedding(record, keys.get(event.id)!, MODEL_VERSION)
      ) {
        ranked.push({ id: event.id, vector: record.vector });
      } else {
        missing.push(event);
      }
    }

    if (!this.stillCurrent(generation, snapshot)) return null;
    const [queryVector] = await this.embedder.embed([query.keyword]);
    if (!isEmbeddingVector(queryVector))
      throw new Error('The model returned an invalid query embedding.');

    // Bounded batches limit temporary memory use on smaller devices.
    for (let offset = 0; offset < missing.length; offset += 8) {
      if (!this.stillCurrent(generation, snapshot)) return null;
      const batch = missing.slice(offset, offset + 8);
      const vectors = await this.embedder.embed(batch.map(eventText));
      if (
        vectors.length !== batch.length ||
        vectors.some((vector) => !isEmbeddingVector(vector))
      ) {
        throw new Error('The model returned invalid event embeddings.');
      }
      const fresh = batch.map((event, i) => ({
        id: event.id,
        modelVersion: MODEL_VERSION,
        fingerprint: keys.get(event.id)!,
        vector: vectors[i],
      }));
      ranked.push(...fresh);
      try {
        await this.withCache(async () => {
          if (this.stillCurrent(generation, snapshot))
            await this.cache.put(fresh);
        });
      } catch {
        cacheWarning = true;
      }
    }
    if (!this.stillCurrent(generation, snapshot)) return null;
    const byId = new Map(candidates.map((event) => [event.id, event]));
    const events = rankEmbeddings(queryVector, ranked).map((result) =>
      byId.get(result.id)!,
    );
    const note = cacheWarning
      ? 'Local embedding cache is unavailable; search ran without reliable persistence.'
      : undefined;
    this.publish({ enabled: true, phase: 'ready', detail: note });
    return { mode: 'semantic', events, note };
  }
}
