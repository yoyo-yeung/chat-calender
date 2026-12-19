import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { EMBEDDING_DIMENSIONS } from '../domain/model';

export interface CachedEmbedding {
  id: string;
  modelVersion: string;
  fingerprint: string;
  vector: number[];
}

export interface EmbeddingCache {
  list(): Promise<CachedEmbedding[]>;
  put(records: CachedEmbedding[]): Promise<void>;
  prune(
    fingerprints: ReadonlyMap<string, string>,
    modelVersion: string,
  ): Promise<void>;
  clear(): Promise<void>;
}

interface EmbeddingDatabase extends DBSchema {
  embeddings: { key: string; value: CachedEmbedding };
}

export function validEmbedding(
  record: CachedEmbedding,
  fingerprint: string,
  modelVersion: string,
): boolean {
  return (
    record.fingerprint === fingerprint &&
    record.modelVersion === modelVersion &&
    Array.isArray(record.vector) &&
    record.vector.length === EMBEDDING_DIMENSIONS &&
    record.vector.every(Number.isFinite) &&
    record.vector.some((value) => value !== 0)
  );
}

export class IndexedDbEmbeddingCache implements EmbeddingCache {
  private database?: Promise<IDBPDatabase<EmbeddingDatabase>>;

  constructor(private readonly name = 'daypilot-semantic-embeddings') {}

  private open() {
    this.database ??= openDB<EmbeddingDatabase>(this.name, 1, {
      upgrade(database) {
        database.createObjectStore('embeddings', { keyPath: 'id' });
      },
    }).catch((error) => {
      this.database = undefined;
      throw error;
    });
    return this.database;
  }

  async list(): Promise<CachedEmbedding[]> {
    return (await this.open()).getAll('embeddings');
  }

  async put(records: CachedEmbedding[]): Promise<void> {
    const tx = (await this.open()).transaction('embeddings', 'readwrite');
    await Promise.all([
      ...records.map((record) => tx.store.put(record)),
      tx.done,
    ]);
  }

  async prune(
    fingerprints: ReadonlyMap<string, string>,
    modelVersion: string,
  ): Promise<void> {
    const tx = (await this.open()).transaction('embeddings', 'readwrite');
    const records = await tx.store.getAll();
    const stale = records.filter((record) => {
      const fingerprint = fingerprints.get(record.id);
      return (
        fingerprint === undefined ||
        !validEmbedding(record, fingerprint, modelVersion)
      );
    });
    await Promise.all([
      ...stale.map((record) => tx.store.delete(record.id)),
      tx.done,
    ]);
  }

  async clear(): Promise<void> {
    await (await this.open()).clear('embeddings');
  }
}
