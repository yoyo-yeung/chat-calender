/// <reference lib="webworker" />

import {
  env,
  pipeline,
  type FeatureExtractionPipeline,
} from '@huggingface/transformers';
import {
  MODEL_CACHE,
  MODEL_DTYPE,
  MODEL_ID,
  MODEL_REVISION,
  EMBEDDING_DIMENSIONS,
} from '../domain/model';
import type { EmbeddingRequest, EmbeddingResponse } from './protocol';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let extractor: Promise<FeatureExtractionPipeline> | undefined;

function post(response: EmbeddingResponse) {
  scope.postMessage(response);
}

async function loadModel() {
  env.allowLocalModels = false;
  env.allowRemoteModels = true;
  env.remoteHost = 'https://huggingface.co/';
  env.useBrowserCache = false;
  env.useFSCache = false;
  // The app owns this cache, so clearing it does not affect other models or apps.
  try {
    env.customCache = await caches.open(MODEL_CACHE);
    env.useCustomCache = true;
  } catch {
    env.useCustomCache = false;
  }
  const wasm = env.backends.onnx.wasm;
  if (wasm) {
    wasm.numThreads = 1;
    wasm.proxy = false;
    // Bundle the matching runtime with the static site instead of fetching it from a CDN.
    wasm.wasmPaths = {
      wasm: new URL(
        '../../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm',
        import.meta.url,
      ).href,
      mjs: new URL(
        '../../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs',
        import.meta.url,
      ).href,
    };
  }
  post({ type: 'progress', progress: { phase: 'loading' } });
  return pipeline('feature-extraction', MODEL_ID, {
    revision: MODEL_REVISION,
    dtype: MODEL_DTYPE,
    device: 'wasm',
    progress_callback: (progress) => {
      if (progress.status === 'progress') {
        post({
          type: 'progress',
          progress: {
            phase: 'downloading',
            file: progress.file,
            percent: progress.progress,
          },
        });
      } else if (progress.status === 'download') {
        post({
          type: 'progress',
          progress: { phase: 'downloading', file: progress.file },
        });
      } else if (progress.status === 'done') {
        post({ type: 'progress', progress: { phase: 'loading' } });
      }
    },
  });
}

async function handle({ id, texts }: EmbeddingRequest) {
  try {
    extractor ??= loadModel().catch((error) => {
      extractor = undefined;
      throw error;
    });
    const model = await extractor;
    post({ type: 'progress', progress: { phase: 'ready' } });
    const output = await model(texts, { pooling: 'mean', normalize: true });
    if (
      output.dims.length !== 2 ||
      output.dims[0] !== texts.length ||
      output.dims[1] !== EMBEDDING_DIMENSIONS
    ) {
      throw new Error('Unexpected model embedding dimensions.');
    }
    post({ type: 'result', id, vectors: output.tolist() as number[][] });
  } catch (error) {
    post({
      type: 'error',
      id,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

// Serialize inference on one model instance, even when search and chat overlap.
let queue = Promise.resolve();
scope.addEventListener('message', (event: MessageEvent<EmbeddingRequest>) => {
  queue = queue.then(() => handle(event.data));
});
