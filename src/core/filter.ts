export const GROUPS = [
  'Plantae', 'Aves', 'Insecta', 'Fungi', 'Mammalia', 'Reptilia',
  'Amphibia', 'Actinopterygii', 'Arachnida', 'Mollusca',
] as const;
export type Group = (typeof GROUPS)[number];

export type PackFilter = {
  group: Group | null;
  taxon: { id: number; label: string } | null;
  place: { id: number; label: string } | null;
  order: 'newest' | 'oldest' | 'random';
};

export const PACK_SIZES = [20, 50, 100] as const;

const scope = (f: PackFilter): Record<string, string> => ({
  ...(f.taxon ? { taxon_id: String(f.taxon.id) } : f.group ? { iconic_taxa: f.group } : {}),
  ...(f.place ? { place_id: String(f.place.id) } : {}),
});

export function observationParams(f: PackFilter, signedIn: boolean): Record<string, string> {
  return {
    ...scope(f),
    quality_grade: 'needs_id',
    photos: 'true',
    order_by: f.order === 'random' ? 'random' : 'created_at',
    order: f.order === 'oldest' ? 'asc' : 'desc',
    // The API ties "reviewed" to the signed-in user and rejects it without one.
    ...(signedIn ? { reviewed: 'false' } : {}),
  };
}

/** Species already recorded in the same scope: the names worth having offline. */
export const checklistParams = scope;
