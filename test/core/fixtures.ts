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

/** Takes a database back to how v0.1.0 made it. */
export const FIRST_VERSION = `
  DROP TABLE sent_name;
  DROP TABLE rejected;
  DROP TABLE nearby;
  DROP TABLE practice;
  ALTER TABLE pack DROP COLUMN kind;
  ALTER TABLE pack DROP COLUMN exhausted;
  DROP INDEX taxon_language;
  DROP INDEX observation_observer;
  ALTER TABLE pack DROP COLUMN read_at;
  DROP TABLE cut_off;
  ALTER TABLE decision DROP COLUMN sender;
  ALTER TABLE decision DROP COLUMN release_to;
  ALTER TABLE decision ADD COLUMN cut_off_at INTEGER;
  ALTER TABLE checklist DROP COLUMN photo;
  DROP TABLE photo;
  CREATE TABLE photo (id INTEGER PRIMARY KEY, uri TEXT NOT NULL, bytes INTEGER NOT NULL);
  PRAGMA user_version = 2;
`;
