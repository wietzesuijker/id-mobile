import { isAncestor } from './reconcile';
import type { Taxon } from './types';

export type Agreement = 'same' | 'finer' | 'coarser' | 'different';

/** How a name given without seeing the existing one relates to it. */
export function compare(pick: Taxon, existing: Taxon): Agreement {
  if (pick.id === existing.id) return 'same';
  if (isAncestor(existing, pick)) return 'finer';
  if (isAncestor(pick, existing)) return 'coarser';
  return 'different';
}
