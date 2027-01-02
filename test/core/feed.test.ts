import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS, openDb } from '../../src/db/db';
import { createStore } from '../../src/db/store';
import type { ChecklistEntry, Taxon } from '../../src/core/types';
import { connection, germanica, identify, memoryStore, observation, pack, taxon, vespidae, vespula, vulgaris } from './helpers';

const entry = (taxon: Taxon, count: number, photo: number | null): ChecklistEntry =>
  ({ taxon, count, photo: photo === null ? null : { id: photo, template: 't', attribution: '' } });
const practice = { ...pack, id: 'p', kind: 'practice' as const };

test('packs, names and photos from before feeds survive the update, and the packs do not start to grow', async () => {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of MIGRATIONS.slice(0, 4)) sqlite.exec(migration);
  const json = JSON.stringify;
  const photo = json(observation(1).photos[0]);
  sqlite.exec(`
    PRAGMA user_version = 4;
    INSERT INTO pack VALUES ('q', 'Wasps', '${json(pack.filter)}', 0, 5, 1);
    INSERT INTO observation VALUES ('obs-1', 1, '${json(observation(1))}', 5), ('obs-2', 2, '${json(observation(2))}', 5);
    INSERT INTO pack_item VALUES ('q', 'obs-1', 0), ('q', 'obs-2', 1);
    INSERT INTO taxon VALUES (4, '${json(germanica)}', 10, ' vespula germanica');
    INSERT INTO checklist VALUES ('q', 4, 7, '${photo}');
    INSERT INTO photo VALUES (10, 'large', 'file://10', 3), (10, 'medium', 'file://10-medium', 1);
    INSERT INTO decision (observation_uuid, json, seen, state, decided_at)
      VALUES ('obs-1', '${json(identify(germanica))}', '{"taxonId":3,"identifications":[],"photos":[10]}', 'pending', 6);
  `);

  const store = createStore(await openDb(connection(sqlite)));
  expect(await store.packs()).toMatchObject([{
    id: 'q', kind: 'identify', exhausted: true, namesReady: true, total: 2, decided: 1, photosMissing: 1, nearbyMissing: 1,
  }]);
  expect(await store.pending()).toMatchObject([{ observation: { id: 1 }, decision: { taxon: { id: 4 } }, state: 'pending' }]);
  expect(await store.photoBytes()).toBe(4);
  expect(await store.references([4])).toMatchObject(new Map([[4, { uri: 'file://10-medium' }]]));
  expect(await store.observations('q')).toMatchObject([{ id: 1 }, { id: 2 }]);
});

test('a feed starts empty and takes each record once, in the order they came', async () => {
  const store = await memoryStore();
  await store.addPack(pack);
  expect(await store.packs()).toMatchObject([{ total: 0, exhausted: false }]);
  expect(await store.held('q')).toBeNull();
  expect(await store.addRecords('q', [observation(5), observation(3)])).toBe(2);
  expect(await store.addRecords('q', [observation(3), observation(9)])).toBe(1);
  expect((await store.observations('q')).map((o) => o.id)).toEqual([5, 3, 9]);
  expect(await store.held('q')).toEqual({ min: 3, max: 9 });
});

test('the nearby species of a record come with their photos, and can be found by name', async () => {
  const store = await memoryStore();
  await store.addPack(pack, [observation(1), observation(2), observation(3)]);
  expect(await store.nearby('obs-1')).toBeNull();
  await store.saveNearby('obs-1', [], 50);
  await store.saveNearby('obs-2', [entry(germanica, 12, 77), entry(vulgaris, 3, 78)], 500);
  expect((await store.withoutNearby('q')).map((o) => o.id)).toEqual([3]);
  expect(await store.packs()).toMatchObject([{ nearbyMissing: 1, referencesMissing: 2 }]);
  await store.savePhoto(77, 'medium', 'file://77', 1);
  expect(await store.nearby('obs-1')).toEqual({ radiusKm: 50, species: [] });
  expect(await store.nearby('obs-2')).toMatchObject({
    radiusKm: 500, species: [{ taxon: germanica, count: 12, uri: 'file://77' }, { taxon: vulgaris, uri: null }],
  });
  expect(await store.searchTaxa('german', null)).toEqual([germanica]);
  expect([...(await store.references([4, 5])).keys()]).toEqual([4]);
});

test('on mobile data only the next records get their photos', async () => {
  const store = await memoryStore();
  const records = [1, 2, 3, 4].map((id) => observation(id));
  await store.addPack(pack, records);
  for (const o of records) await store.saveNearby(o.uuid, [entry(germanica, 1, 700 + o.id)], 50);
  await store.decide(records[0]!, identify(germanica));
  expect((await store.missingPhotos('q', 2)).map((w) => w.photo.id)).toEqual([20, 30, 702, 703]);
  expect((await store.missingPhotos('q')).map((w) => w.photo.id)).toEqual([10, 20, 30, 40, 702, 703, 704]);
});

test('practice answers count as progress, are never queued to send, and outlive their feed', async () => {
  const store = await memoryStore();
  const [a, b, c] = [1, 2, 3].map((id) => observation(id, { grade: 'research', taxon: germanica }));
  await store.addPack(practice, [a!, b!, c!]);
  await store.saveTaxa([vespula, vespidae]);
  expect(await store.practise(a!, germanica, 4)).toMatchObject({ matched: true, species: germanica });
  expect(await store.practise(b!, vulgaris, 4)).toMatchObject({ matched: false });
  expect(await store.practise(c!, null, 2)).toMatchObject({ matched: false });
  expect(await store.practise(a!, vulgaris, 4)).toMatchObject({ matched: false });
  expect(await store.practiceAnswer(a!.uuid)).toMatchObject({ pick: germanica, matched: true });
  expect(await store.practiceAnswer(c!.uuid)).toMatchObject({ pick: null, matched: false });

  expect(await store.packs()).toMatchObject([{ kind: 'practice', total: 3, decided: 3 }]);
  expect(await store.practiceTally('p')).toEqual({ answered: 3, matched: 1 });
  expect(await store.pending()).toEqual([]);

  await store.removePack('p');
  expect(await store.practiceTally()).toEqual({ answered: 3, matched: 1 });
  expect(await store.practiceSpecies()).toMatchObject([{ taxon: germanica, matched: 1, asked: 3 }]);
  await store.addPack(practice);
  expect(await store.addRecords('p', [a!, observation(4)])).toBe(1);
});

test('clearing every feed keeps the names still to send and what practice taught', async () => {
  const store = await memoryStore();
  const [a, b] = [observation(1), observation(2)];
  await store.addPack(pack, [a, b]);
  await store.addPack(practice, [observation(3, { taxon: germanica })]);
  for (const id of [10, 20, 30]) await store.savePhoto(id, 'large', `file://${id}`, 1);
  await store.saveNearby(b.uuid, [entry(germanica, 1, 77)], 50);
  await store.savePhoto(77, 'medium', 'file://77', 1);
  await store.decide(a, identify(germanica));
  await store.practise(observation(3, { taxon: germanica }), germanica, 2);

  expect((await store.removePack(null)).sort()).toEqual(['file://20', 'file://30', 'file://77']);
  expect(await store.packs()).toEqual([]);
  expect(await store.pending()).toMatchObject([{ observation: { id: 1 } }]);
  expect(await store.practiceTally()).toEqual({ answered: 1, matched: 1 });
  expect(await store.nearby(b.uuid)).toBeNull();
});

test('answers come back oldest first for one family or for all, with how many there were to choose from', async () => {
  const store = await memoryStore();
  const bee = taxon(60, 'Apis mellifera', [taxon(1, 'Insecta'), taxon(61, 'Apidae', [taxon(1, 'Insecta')])]);
  await store.saveTaxa([vespidae, vespula, taxon(61, 'Apidae', [taxon(1, 'Insecta')])]);
  await store.practise(observation(1, { taxon: germanica }), vulgaris, 2);
  await store.practise(observation(2, { taxon: bee }), bee, 6);
  await store.practise(observation(3, { taxon: germanica }), germanica, 4);
  await store.practise(observation(4, { taxon: germanica }), null, 4);
  expect(await store.practiceAnswers(vespidae.id)).toEqual([
    { species: 4, family: 2, pick: 5, matched: false, of: 2 },
    { species: 4, family: 2, pick: 4, matched: true, of: 4 },
    { species: 4, family: 2, pick: null, matched: false, of: 4 },
  ]);
  expect((await store.practiceAnswers()).map((a) => [a.family, a.of])).toEqual([[2, 2], [61, 6], [2, 4], [2, 4]]);
});

test('a record gets its species looked up again for practice, or once its location is known', async () => {
  const store = await memoryStore();
  const here = { lat: 45.5, lng: -73.6 };
  const [known, bare, still] = [observation(1, { location: here }), observation(2), observation(3)];
  await store.addPack(pack, [known, bare, still]);
  await store.saveNearby(known.uuid, [entry(vulgaris, 2, null)], 50);
  await store.saveNearby(bare.uuid, [], 50);
  await store.saveNearby(still.uuid, [], 50);

  await store.addPack({ ...pack, id: 'r' });
  await store.addRecords('r', [known, { ...bare, location: here }, still]);
  expect((await store.withoutNearby('r')).map((o) => o.id)).toEqual([2]);

  await store.addPack(practice);
  await store.addRecords('p', [known]);
  expect((await store.withoutNearby('p')).map((o) => o.id)).toEqual([1]);
});

test('a record that is only for practice is never named, one that is also in another feed is', async () => {
  const store = await memoryStore();
  await store.addPack(pack, [observation(1)]);
  await store.addPack(practice, [observation(1), observation(2)]);
  await expect(store.decide(observation(2), identify(germanica))).rejects.toThrow('practice');
  await expect(store.decide(observation(2), { kind: 'pass' })).rejects.toThrow('practice');
  expect(await store.decide(observation(1), identify(germanica))).toBe(true);
  expect((await store.pending()).map((d) => d.observation.id)).toEqual([1]);
});
