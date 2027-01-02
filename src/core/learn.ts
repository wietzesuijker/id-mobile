import type { ChecklistEntry, Taxon } from './types';

/** One practice answer, oldest first in every list here. `pick` is null when the person asked to be shown, `of` is how many species there were to choose from. */
export type Answer = { species: number; family: number | null; pick: number | null; matched: boolean; of: number };

const WIDTHS = [2, 4, 6, 9] as const;
const READY_OF = 6;
const READY_MATCHES = 5;
/** In a simulation, 43% of pure guessers got five of six within 40 photos when pairs counted, and 1% from four species up. */
const READY_WIDTH = 4;

/** How many species to choose from: one step wider after two matches in a row, one step narrower after a miss. */
export function width(answers: Answer[]): number {
  let step = 0;
  let run = 0;
  for (const { matched } of answers) {
    run = matched ? run + 1 : 0;
    if (!matched) step = Math.max(0, step - 1);
    else if (run % 2 === 0) step = Math.min(WIDTHS.length - 1, step + 1);
  }
  return WIDTHS[step]!;
}

/** Five of the last six, as in a study of butterfly names, and not by meeting one easy species six times. */
export function ready(answers: Answer[]): boolean {
  const last = answers.filter((a) => a.of >= READY_WIDTH).slice(-READY_OF);
  const matched = last.filter((a) => a.matched);
  return matched.length >= READY_MATCHES && new Set(matched.map((a) => a.species)).size > 1;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** A lion and a southern lion are both right for the same photo, so they are never offered together. */
const related = (a: Taxon, b: Taxon) => a.id === b.id || a.ancestors.includes(b.id) || b.ancestors.includes(a.id);
const genus = (name: string) => name.split(' ', 1)[0];

/**
 * The species to choose from for one photo. Species the person took for each other come first. After that a narrow
 * choice is easy to tell apart (another genus) and a wide one is not (the same genus). The order on screen says
 * nothing about the answer and stays the same for the same photo.
 */
export function choices(uuid: string, truth: ChecklistEntry, nearby: ChecklistEntry[], wide: number, answers: Answer[]): ChecklistEntry[] {
  const confused = new Set(
    answers.flatMap((a) => (a.matched || a.pick === null ? [] : a.species === truth.taxon.id ? [a.pick] : a.pick === truth.taxon.id ? [a.species] : [])),
  );
  const rank = (e: ChecklistEntry) =>
    confused.has(e.taxon.id) ? 0 : (genus(e.taxon.name) === genus(truth.taxon.name)) === wide > 2 ? 1 : 2;
  const others = nearby
    .filter(({ taxon }) => taxon.rank === 'species' && !related(taxon, truth.taxon))
    .sort((a, b) => rank(a) - rank(b) || b.count - a.count)
    .slice(0, wide - 1);
  return [truth, ...others].sort((a, b) => hash(uuid + a.taxon.id) - hash(uuid + b.taxon.id));
}

/**
 * Which photo comes next. A missed species returns with another photo once two others have passed, one matched in
 * the last four waits, and everything else keeps its order.
 */
export function nextUp<T extends { species: number }>(queue: T[], answers: Answer[]): T | null {
  const since = new Map<number, { ago: number; matched: boolean }>();
  answers.slice(-12).reverse().forEach((a, ago) => since.has(a.species) || since.set(a.species, { ago, matched: a.matched }));
  const missed = queue.find((q) => { const s = since.get(q.species); return s && !s.matched && s.ago >= 2; });
  return missed ?? queue.find((q) => { const s = since.get(q.species); return !s || s.ago >= 4; }) ?? queue[0] ?? null;
}
