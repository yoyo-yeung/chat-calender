import type { CalendarEvent } from '../../calendar/domain/event';

export function eventText(event: CalendarEvent): string {
  return [
    event.title,
    `Category: ${event.category}`,
    `Tags: ${event.tags.join(', ')}`,
    `Description: ${event.description}`,
  ].join('\n');
}

export async function contentFingerprint(
  event: CalendarEvent,
): Promise<string> {
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      event.title,
      event.description,
      event.category,
      event.tags,
    ]),
  );
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export function cosineSimilarity(first: number[], second: number[]): number {
  if (first.length !== second.length || !first.length)
    throw new Error('Embedding dimensions must match.');
  let dot = 0;
  let firstNorm = 0;
  let secondNorm = 0;
  for (let i = 0; i < first.length; i++) {
    if (!Number.isFinite(first[i]) || !Number.isFinite(second[i]))
      throw new Error('Invalid embedding value.');
    dot += first[i] * second[i];
    firstNorm += first[i] ** 2;
    secondNorm += second[i] ** 2;
  }
  if (!firstNorm || !secondNorm) return 0;
  return Math.max(-1, Math.min(1, dot / Math.sqrt(firstNorm * secondNorm)));
}

export const SEARCH_LIMIT = 10;
export const MINIMUM_SIMILARITY = 0.2;

export function rankEmbeddings(
  query: number[],
  candidates: { id: string; vector: number[] }[],
  limit = SEARCH_LIMIT,
  minimum = MINIMUM_SIMILARITY,
): { id: string; score: number }[] {
  return candidates
    .map(({ id, vector }) => ({ id, score: cosineSimilarity(query, vector) }))
    .filter((result) => result.score >= minimum)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit);
}
