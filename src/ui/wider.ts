import type { Taxon } from '../core/types';

const SUPERFAMILY = 33;
/** Genus, family, superfamily, order and class: the groups people have names for. */
const LEVELS = [20, 30, SUPERFAMILY, 40, 50];

/** The groups to offer a person who cannot tell the species, narrowest first. At each rank the one with most of `species` in it. */
export function wider(species: Taxon[], known: Taxon[]): Taxon[] {
  const size = (group: Taxon) => species.filter((s) => s.ancestors.includes(group.id)).length;
  const enough = Math.min(2, species.length);
  return LEVELS.flatMap((level) =>
    known
      .filter((t) => t.rankLevel === level && (level !== SUPERFAMILY || t.common) && size(t) >= enough)
      .sort((a, b) => size(b) - size(a))
      .slice(0, 1),
  ).slice(0, 4);
}
