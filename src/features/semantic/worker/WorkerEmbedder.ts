import { EMBEDDING_DIMENSIONS } from '../domain/model';
import type {
  Embedder,
  EmbeddingRequest,
  EmbeddingResponse,
  ModelProgress,
} from './protocol';

interface Pending {
  resolve: (vectors: number[][]) => void;
  reject: (error: Error) => void;
  count: number;
  timer: ReturnType<typeof setTimeout>;
}

export class WorkerEmbedder implements Embedder {
  private worker?: Worker;
  private pending = new Map<number, Pending>();
  private nextId = 0;

  constructor(private readonly onProgress: (progress: ModelProgress) => void) {}

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(
      new URL('./embedding.worker.ts', import.meta.url),
      { type: 'module' },
    );
    worker.onmessage = (event: MessageEvent<EmbeddingResponse>) => {
      const message = event.data;
      if (message.type === 'progress') {
        this.onProgress(message.progress);
        return;
      }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.type === 'error') {
        pending.reject(new Error(message.message));
        return;
      }
      if (
        !Array.isArray(message.vectors) ||
        message.vectors.length !== pending.count ||
        message.vectors.some(
          (vector) =>
            !Array.isArray(vector) ||
            vector.length !== EMBEDDING_DIMENSIONS ||
            !vector.every(Number.isFinite),
        )
      ) {
        pending.reject(new Error('Invalid embedding worker response.'));
        return;
      }
      pending.resolve(message.vectors);
    };
    worker.onerror = () =>
      this.fail(new Error('The semantic model worker could not run.'));
    worker.onmessageerror = () =>
      this.fail(
        new Error('The semantic model worker response could not be read.'),
      );
    this.worker = worker;
    return worker;
  }

  embed(texts: string[]): Promise<number[][]> {
    if (!texts.length) return Promise.resolve([]);
    return new Promise((resolve, reject) => {
      const worker = this.start();
      const id = ++this.nextId;
      const timer = setTimeout(
        () =>
          this.fail(new Error('The semantic model took too long to respond.')),
        300_000,
      );
      this.pending.set(id, { resolve, reject, count: texts.length, timer });
      const request: EmbeddingRequest = { id, texts };
      try {
        worker.postMessage(request);
      } catch (error) {
        this.fail(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private fail(error: Error) {
    this.worker?.terminate();
    this.worker = undefined;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  stop() {
    this.fail(new Error('Semantic search stopped.'));
  }
}
