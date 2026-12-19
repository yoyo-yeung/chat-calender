export interface EmbeddingRequest {
  id: number;
  texts: string[];
}

export type ModelProgress = {
  phase: 'loading' | 'downloading' | 'ready';
  file?: string;
  percent?: number;
};

export type EmbeddingResponse =
  | { type: 'progress'; progress: ModelProgress }
  | { type: 'result'; id: number; vectors: number[][] }
  | { type: 'error'; id: number; message: string };

export interface Embedder {
  embed(texts: string[]): Promise<number[][]>;
  stop(): void;
}
