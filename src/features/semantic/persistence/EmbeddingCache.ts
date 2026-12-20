import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { isEmbeddingVector } from '../domain/model';

export interface CachedEmbedding {
  id: string;
  modelVersion: string;
  fingerprint: string;
  vector: number[];
}

export interface EmbeddingCache {
  list(): Promise<CachedEmbedding[]>;
  ids(): Promise<string[]>;
  put(records: CachedEmbedding[]): Promise<void>;
  prune(
    fingerprints: ReadonlyMap<string, string>,
    modelVersion: string,
    cachedIds: ReadonlySet<string>,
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
    isEmbeddingVector(record.vector)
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

  async ids(): Promise<string[]> {
    return (await this.open()).getAllKeys('embeddings');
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
    cachedIds: ReadonlySet<string>,
  ): Promise<void> {
    const tx = (await this.open()).transaction('embeddings', 'readwrite');
    const records = await tx.store.getAll();
    const stale = records.filter((record) => {
      if (!cachedIds.has(record.id)) return false;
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
