import { isAncestor, sameLineage } from './reconcile';
import type { Identification, Observation, Taxon } from './types';

/** `other` is the newest name that made it so, by someone else. */
export type Since =
  | { kind: 'disagreed' | 'finer' | 'agreed'; mine: Identification; other: Identification }
  | { kind: 'waiting'; mine: Identification }
  /** Their name is no longer on the record, for example because they withdrew it on the website. */
  | { kind: 'withdrawn' };

/** The record is research grade as this name or a finer one. */
export const finishedAs = ({ grade, taxon }: Observation, name: Taxon): boolean =>
  grade === 'research' && taxon !== null && (taxon.id === name.id || isAncestor(name, taxon));

const at = (i: Identification) => Date.parse(i.createdAt);
const newest = (all: Identification[]) => all.reduce<Identification | undefined>((a, b) => (a && at(a) >= at(b) ? a : b), undefined);

/** What others did with someone's name for a record after they gave it. */
export function since(record: Observation, me: string): Since {
  const current = record.identifications.filter((i) => i.current);
  const mine = newest(current.filter((i) => i.login === me));
  if (!mine) return { kind: 'withdrawn' };
  const later = current.filter((i) => i.login !== me && at(i) > at(mine));
  const same = newest(later.filter((i) => i.taxon.id === mine.taxon.id));
  const finer = newest(later.filter((i) => isAncestor(mine.taxon, i.taxon)));
  const against = newest(later.filter((i) =>
    !sameLineage(i.taxon, mine.taxon) || (i.disagreement && isAncestor(i.taxon, mine.taxon))));
  // One dissenting name among many that agree leaves the record at their name.
  const stands = record.taxon?.id === mine.taxon.id || (record.taxon && isAncestor(mine.taxon, record.taxon));
  if (against && !(stands && (same || finer))) return { kind: 'disagreed', mine, other: against };
  if (finer) return { kind: 'finer', mine, other: finer };
  if (same) return { kind: 'agreed', mine, other: same };
  return { kind: 'waiting', mine };
}
