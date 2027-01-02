import type { Position } from './types';

export const GROUPS = [
  'Plantae', 'Aves', 'Insecta', 'Fungi', 'Mammalia', 'Reptilia',
  'Amphibia', 'Actinopterygii', 'Arachnida', 'Mollusca',
] as const;
export type Group = (typeof GROUPS)[number];

/** A practice feed shows records whose name is settled, and never sends anything. */
export type PackKind = 'identify' | 'practice';

export type PackFilter = {
  group: Group | 'unnamed' | null;
  taxon: { id: number; label: string } | null;
  place: { id: number; label: string } | null;
  order: 'newest' | 'waited' | 'oldest' | 'random';
  /** Within `NEAR_KM` of here. Missing from packs made by early builds. */
  near?: Position | null;
  /** Missing for everything that waits. */
  focus?: Focus | null;
  /** How many records to save at once, to name without signal. Missing for a feed that refills as it goes. */
  trip?: number | null;
};

/**
 * Records that stop at a species and still wait, which one more person with the same name nearly always settles
 * (497 of 500 random ones in January 2027), or only those of threatened or of introduced species, or of species that
 * iNaturalist's range model does not expect at the place (`unexpected`). `stuck` is the rest: nobody got them to a
 * species yet.
 */
export type Focus = 'finish' | 'stuck' | 'threatened' | 'introduced' | 'unexpected';

export const NEAR_KM = 50;

/** Wide enough for a blurred position, which is off by tens of kilometres, and for places where few people look. */
export const FAR_FROM_KNOWN_KM = 200;

/** The lowest and highest record id a feed holds, which is where its next batch goes on. */
export type Held = { min: number; max: number };

/**
 * In random records of July and of October to November 2026, about a third of those taken at an hour old were
 * research grade a week later without the name given offline. Of those taken at a week old it was one in 25.
 */
const WAITED_MS = 7 * 24 * 60 * 60 * 1000;

const scope = (f: PackFilter): Record<string, string> => ({
  ...(f.taxon ? { taxon_id: String(f.taxon.id) } : f.group && f.group !== 'unnamed' ? { iconic_taxa: f.group } : {}),
  ...(f.place ? { place_id: String(f.place.id) } : {}),
  ...(f.near ? { lat: String(f.near.lat), lng: String(f.near.lng), radius: String(NEAR_KM) } : {}),
});

const needsName = (f: PackFilter): Record<string, string> => ({
  ...scope(f),
  quality_grade: 'needs_id',
  photos: 'true',
  ...(f.focus === 'stuck' ? { lrank: 'genus' } : f.focus ? { hrank: 'species' } : {}),
  ...(f.focus === 'threatened' || f.focus === 'introduced' ? { [f.focus]: 'true' } : {}),
  ...(f.focus === 'unexpected' ? { expected_nearby: 'false' } : {}),
  // iNaturalist's own "unknown" group is mostly records that people have already called "Life".
  ...(!f.taxon && f.group === 'unnamed' ? { identified: 'false' } : {}),
});

/** Ids grow with the time of upload, so they page through both orders by upload. A random order has no pages. */
const after = (order: PackFilter['order'], held: Held | null): Record<string, string> =>
  !held || order === 'random' ? {} : order === 'oldest' ? { id_above: String(held.max) } : { id_below: String(held.min) };

export function observationParams(
  f: PackFilter, signedIn: boolean, kind: PackKind = 'identify', held: Held | null = null,
): Record<string, string> {
  // Only a name that stops at a species can be matched against a pick.
  if (kind === 'practice')
    return { ...scope(f), quality_grade: 'research', hrank: 'species', photos: 'true', geo: 'true', order_by: 'random' };
  return {
    ...needsName(f),
    order_by: f.order === 'random' ? 'random' : 'created_at',
    order: f.order === 'oldest' ? 'asc' : 'desc',
    ...(f.order === 'waited' ? { created_d2: new Date(Date.now() - WAITED_MS).toISOString() } : {}),
    ...after(f.order, held),
    // The API ties "reviewed" to the signed-in user and rejects it without one.
    ...(signedIn ? { reviewed: 'false' } : {}),
  };
}

/** What still needs a name in a scope, whatever the order. */
export const waitingParams = needsName;

/** Species already recorded in the same scope: the names worth having offline. */
export const checklistParams = scope;
