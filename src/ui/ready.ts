import { ready } from '../core/learn';
import { FAMILY } from '../core/nearby';
import type { Asked } from '../core/round';
import type { Taxon } from '../core/types';
import type { Store } from '../db/store';

/** The family that this round and the ones before it show someone can tell apart, the most asked first, or null. */
export async function readyFamily(store: Store, asked: Asked[]): Promise<Taxon | null> {
  const lines = asked.map((a) => a.question.observation.taxon?.ancestors ?? []);
  const times = (t: Taxon) => lines.filter((line) => line.includes(t.id)).length;
  const families = (await store.taxa([...new Set(lines.flat())])).filter((t) => t.rankLevel === FAMILY);
  for (const family of families.sort((a, b) => times(b) - times(a)))
    if (ready(await store.practiceAnswers(family.id))) return family;
  return null;
}
