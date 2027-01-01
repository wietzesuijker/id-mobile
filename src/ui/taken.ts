import type { Taxon } from '../core/types';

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
