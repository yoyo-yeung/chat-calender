export const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';
export const MODEL_REVISION = '751bff37182d3f1213fa05d7196b954e230abad9';
export const MODEL_DTYPE = 'q8';
export const EMBEDDING_DIMENSIONS = 384;

// Include text representation and pooling so a change to either invalidates vectors.
export const MODEL_VERSION = `${MODEL_ID}@${MODEL_REVISION}:${MODEL_DTYPE}:mean:normalized:text-v1`;
export const MODEL_CACHE = 'daypilot-semantic-model-assets';
export const SEMANTIC_PREFERENCE_KEY = 'daypilot.semantic-enabled';

export const SEMANTIC_DOWNLOAD_NOTICE =
  'Search by meaning downloads a model (~24 MB) and browser runtime (~22 MB uncompressed) on first use. Inference runs locally without WebGPU.';

export function isEmbeddingVector(vector: unknown): vector is number[] {
  return (
    Array.isArray(vector) &&
    vector.length === EMBEDDING_DIMENSIONS &&
    vector.every(Number.isFinite) &&
    vector.some((value) => value !== 0)
  );
}
