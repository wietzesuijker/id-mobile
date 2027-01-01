import { useCallback } from 'react';
import type { Taxon } from '../core/types';
import type { Store } from '../db/store';
import { useLive } from './app-state';

/** Not in the address of the name screen, where a link from outside the app could name a record. */
let taken: { uuid: string; taxon: Taxon } | null = null;

/** Hands the name taken while comparing to the name screen underneath. */
export const take = (uuid: string, taxon: Taxon) => {
  taken = { uuid, taxon };
};

/** The name taken for this record, once. */
export function takenFor(uuid: string): Taxon | null {
  const taxon = taken?.uuid === uuid ? taken.taxon : null;
  taken = null;
  return taxon;
}

/** With fewer species near a record than this, a list of them would give the hidden name away. */
export const ENOUGH = 4;

/** The species near the record on the screen, and the first pick for the one before it. Undefined until known. */
export function useAround(uuid: string, last: string) {
  const load = useCallback(async (s: Store) => (
    { uuid, last, near: await s.nearby(uuid), pick: await s.blindPick(last) }), [uuid, last]);
  const found = useLive(load);
  return { near: found?.uuid === uuid ? found.near : undefined, lastPick: found?.last === last ? found.pick : undefined };
}
