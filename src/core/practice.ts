import type { Taxon } from './types';

const SPECIES = 10;

/** The species a name sits at or below. `ancestors` are the ones of `taxon` that are known, in any order. */
export const speciesOf = (taxon: Taxon, ancestors: Taxon[]): Taxon =>
  taxon.rankLevel >= SPECIES ? taxon : (ancestors.find((a) => a.rankLevel === SPECIES && taxon.ancestors.includes(a.id)) ?? taxon);

/** A pick matches the community's name, the species that name sits below, or anything finer than that name. */
export const matches = (pick: Taxon, community: Taxon, species: Taxon): boolean =>
  pick.id === community.id || pick.id === species.id || pick.ancestors.includes(community.id);
