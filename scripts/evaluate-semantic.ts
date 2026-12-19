import { env, pipeline } from '@huggingface/transformers';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  evaluationEvents,
  evaluationQueries,
} from '../src/features/semantic/domain/evaluationDataset';
import {
  MODEL_DTYPE,
  MODEL_ID,
  MODEL_REVISION,
} from '../src/features/semantic/domain/model';
import {
  eventText,
  rankEmbeddings,
} from '../src/features/semantic/domain/ranking';

const k = Number(process.argv[2] ?? 5);
if (!Number.isInteger(k) || k < 1)
  throw new Error(
    'Provide a positive integer K, for example: npm run evaluate:semantic -- 5',
  );

// Evaluation uses only the public synthetic fixture. Inference runs in this local Node process.
env.allowLocalModels = false;
env.cacheDir = join(tmpdir(), 'daypilot-semantic-evaluation');
const model = await pipeline('feature-extraction', MODEL_ID, {
  revision: MODEL_REVISION,
  dtype: MODEL_DTYPE,
  device: 'cpu',
});
try {
  const embeddings = (
    await model(evaluationEvents.map(eventText), {
      pooling: 'mean',
      normalize: true,
    })
  ).tolist() as number[][];
  const candidates = evaluationEvents.map((event, index) => ({
    id: event.id,
    vector: embeddings[index],
  }));
  let totalRecall = 0;
  for (const { query, relevantIds } of evaluationQueries) {
    const [vector] = (
      await model([query], { pooling: 'mean', normalize: true })
    ).tolist() as number[][];
    // Standard Recall@K uses the top K ranked items without a similarity threshold.
    const retrieved = rankEmbeddings(vector, candidates, k, -1).map(
      (result) => result.id,
    );
    const recall =
      relevantIds.filter((id) => retrieved.includes(id)).length /
      relevantIds.length;
    totalRecall += recall;
    console.log(
      JSON.stringify({ query, retrieved, expected: relevantIds, recall }),
    );
  }
  console.log(
    `Mean Recall@${k}: ${(totalRecall / evaluationQueries.length).toFixed(3)} (${evaluationQueries.length} synthetic queries)`,
  );
} finally {
  await model.dispose();
}
