import { DatabaseSync } from 'node:sqlite';
import { openDb, type Connection } from '../../src/db/db';
import { createStore } from '../../src/db/store';
import type { Identification, Observation, Taxon } from '../../src/core/types';

export const taxon = (id: number, name: string, ancestors: Taxon[] = [], common: string | null = null): Taxon => ({
  id, name, common,
  rank: ['class', 'family', 'genus', 'species'][ancestors.length] ?? 'species',
  rankLevel: [50, 30, 20, 10][ancestors.length] ?? 10,
  ancestors: ancestors.map((a) => a.id),
});

export const insects = taxon(1, 'Insecta', [], 'Insects');
export const vespidae = taxon(2, 'Vespidae', [insects], 'Hornets, Paper Wasps, and Allies');
export const vespula = taxon(3, 'Vespula', [insects, vespidae], 'Ground Yellowjackets');
export const germanica = taxon(4, 'Vespula germanica', [insects, vespidae, vespula], 'German Yellowjacket');
export const vulgaris = taxon(5, 'Vespula vulgaris', [insects, vespidae, vespula], 'Common Yellowjacket');

export const identification = (login: string, t: Taxon, over: Partial<Identification> = {}): Identification => ({
  uuid: `${login}-${t.id}`, login, taxon: t, current: true, disagreement: false,
  createdAt: '2027-01-01T00:00:00Z', body: null, ...over,
});

export const observation = (id: number, over: Partial<Observation> = {}): Observation => ({
  id, uuid: `obs-${id}`, observedOn: '2026-08-01', place: 'Montréal', obscured: false, notes: null,
  observer: 'observer', grade: 'needs_id', taxon: vespula,
  photos: [{ id: id * 10, template: `https://photos.test/${id * 10}/{size}.jpg`, attribution: '' }],
  identifications: [identification('observer', vespula)], ...over,
});

export const connection = (sqlite = new DatabaseSync(':memory:')): Connection => ({
  all: async (sql, params) => sqlite.prepare(sql).all(...params),
  exec: async (sql) => sqlite.exec(sql),
});

export const memoryStore = async () => {
  let clock = 1_000;
  return createStore(await openDb(connection()), () => clock++);
};

export const pack = {
  id: 'q', label: 'Wasps', blind: false,
  filter: { group: null, taxon: null, place: null, order: 'newest' as const },
};

export const identify = (t: Taxon, disagreement: boolean | null = null) =>
  ({ kind: 'identify', taxon: t, disagreement, body: null }) as const;
