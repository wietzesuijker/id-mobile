export const GROUPS = [
  'Plantae', 'Aves', 'Insecta', 'Fungi', 'Mammalia', 'Reptilia',
  'Amphibia', 'Actinopterygii', 'Arachnida', 'Mollusca',
] as const;
export type Group = (typeof GROUPS)[number];

export type PackFilter = {
  group: Group | 'unnamed' | null;
  taxon: { id: number; label: string } | null;
  place: { id: number; label: string } | null;
  order: 'newest' | 'waited' | 'oldest' | 'random';
};

export const PACK_SIZES = [20, 50, 100] as const;

/**
 * In random records of July and of October to November 2026, about a third of those taken at an hour old were
 * research grade a week later without the name given offline. Of those taken at a week old it was one in 25.
 */
const WAITED_MS = 7 * 24 * 60 * 60 * 1000;

const scope = (f: PackFilter): Record<string, string> => ({
  ...(f.taxon ? { taxon_id: String(f.taxon.id) } : f.group && f.group !== 'unnamed' ? { iconic_taxa: f.group } : {}),
  ...(f.place ? { place_id: String(f.place.id) } : {}),
});

export function observationParams(f: PackFilter, signedIn: boolean): Record<string, string> {
  return {
    ...scope(f),
    quality_grade: 'needs_id',
    photos: 'true',
    // iNaturalist's own "unknown" group is mostly records that people have already called "Life".
    ...(!f.taxon && f.group === 'unnamed' ? { identified: 'false' } : {}),
    order_by: f.order === 'random' ? 'random' : 'created_at',
    order: f.order === 'oldest' ? 'asc' : 'desc',
    ...(f.order === 'waited' ? { created_d2: new Date(Date.now() - WAITED_MS).toISOString() } : {}),
    // The API ties "reviewed" to the signed-in user and rejects it without one.
    ...(signedIn ? { reviewed: 'false' } : {}),
  };
}

/** Species already recorded in the same scope: the names worth having offline. */
export const checklistParams = scope;
