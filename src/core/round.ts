import type { Question } from './question';
import type { Taxon } from './types';

/** A practice round ends after this many photos. */
export const ROUND = 8;

export type Asked = { question: Question; pick: Taxon | null; matched: boolean };

/**
 * The next photo of a fixed set. A missed species comes back once with another photo, two photos later, in the
 * place of the last of the set. Null at the end of the round.
 */
export function nextOfSet(set: Question[], again: Record<string, Question>, asked: Asked[]): Question | null {
  if (asked.length >= ROUND) return null;
  const seen = new Set(asked.map((a) => a.question.observation.uuid));
  const missed = asked.slice(0, -2).find((a) => !a.matched && !seen.has(again[a.question.observation.uuid]?.observation.uuid ?? ''));
  const second = missed && again[missed.question.observation.uuid];
  return second ?? set.find((q) => !seen.has(q.observation.uuid)) ?? null;
}
