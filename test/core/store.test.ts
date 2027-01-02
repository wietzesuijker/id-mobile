import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Api } from '../../src/api/client';
import { openDb } from '../../src/db/db';
import { createStore, SENT_SHOWN } from '../../src/db/store';
import { sync } from '../../src/sync/sync';
import {
  FIRST_VERSION, connection, germanica, identification, identify, insects, memoryStore, observation, pack, vespidae, vespula, vulgaris,
} from './helpers';

test('everything survives closing and reopening the file', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'idm-')), 'app.db');
  const first = new DatabaseSync(path);
  const store = createStore(await openDb(connection(first)));
  await store.addPack(pack, [observation(1), observation(2)]);
  await store.decide(observation(2), identify(germanica));
  first.close();

  const again = createStore(await openDb(connection(new DatabaseSync(path))));
  expect(await again.packs()).toMatchObject([{ id: 'q', total: 2, decided: 1, photosMissing: 2 }]);
  expect(await again.pending()).toMatchObject([{ decision: { taxon: { id: 4 } }, state: 'pending' }]);
});

test('a name given in the first version survives the update', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const store = createStore(await openDb(connection(sqlite)));
  await store.addPack(pack, [observation(1)]);
  await store.decide(observation(1), identify(germanica));
  sqlite.exec(FIRST_VERSION);
  sqlite.exec(`INSERT INTO photo VALUES (10, 'file://10', 7)`);

  const updated = createStore(await openDb(connection(sqlite)));
  expect(await updated.pending()).toMatchObject([{ decision: { taxon: { id: 4 } }, cutOff: null }]);
  expect(await updated.photoUris()).toEqual(new Map([[10, 'file://10']]));
  expect(await updated.packs()).toMatchObject([{ photosMissing: 0 }]);
});

test.each([
  ['never finished', `state = 'sending'`],
  ['got no answer to', `cut_off_at = 9`],
])('a name the first version %s can go on after the update, but not if it was withdrawn since', async (_, left) => {
  const sqlite = new DatabaseSync(':memory:');
  const store = createStore(await openDb(connection(sqlite)));
  await store.addPack(pack, [observation(1)]);
  await store.decide(observation(1), identify(germanica));
  sqlite.exec(FIRST_VERSION);
  sqlite.exec(`UPDATE decision SET ${left}`);

  const updated = createStore(await openDb(connection(sqlite)));
  await updated.recover();
  expect(await updated.pending()).toMatchObject([{ state: 'pending', cutOff: { by: '' } }]);

  const withdrawn = observation(1, {
    identifications: [...observation(1).identifications, { ...identification('me', germanica), current: false }],
  });
  const posted: string[] = [];
  const api = {
    observations: async () => new Map([[1, withdrawn]]), send: async (id: string) => void posted.push(id),
  } as unknown as Api;
  await sync(updated, api, 'me');
  expect(posted).toEqual([]);
  expect(await updated.decisions()).toMatchObject([{ state: 'held', reason: 'withdrawn' }]);
});

test('a photo can be kept large to name and medium to compare, and each goes when nothing needs it', async () => {
  const store = await memoryStore();
  const o = observation(1);
  const entry = { taxon: germanica, count: 5, photo: o.photos[0]! };
  await store.addPack(pack, [o]);
  await store.addPack({ ...pack, id: 'other' }, [observation(2, { photos: [] })]);
  for (const uuid of [o.uuid, 'obs-2']) await store.saveNearby(uuid, [entry, { taxon: vulgaris, count: 9, photo: null }], 50);
  expect((await store.missingPhotos('q')).map((w) => w.size)).toEqual(['large', 'medium']);
  expect(await store.references([4, 5])).toEqual(new Map());

  await store.savePhoto(10, 'medium', 'file://10-medium', 1);
  expect(await store.photoUris()).toEqual(new Map());
  expect(await store.packPhotos('q')).toEqual([]);
  expect(await store.packs('q')).toMatchObject([{ photosMissing: 1 }]);
  await store.savePhoto(10, 'large', 'file://10', 1);
  expect(await store.missingPhotos('q')).toEqual([]);
  expect(await store.references([4, 5])).toEqual(new Map([[4, { taxon: germanica, photo: entry.photo, uri: 'file://10-medium' }]]));

  expect(await store.removePack('q')).toEqual(['file://10']);
  await store.forgetPhotos(['file://10']);
  expect(await store.removePack('other')).toEqual(['file://10-medium']);
});

test('data from a newer version is refused, not damaged', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA user_version = 99');
  await expect(openDb(connection(sqlite))).rejects.toThrow('newer version');
});

test('a failing statement undoes the ones before it', async () => {
  const db = await openDb(connection());
  await expect(
    db.write([`INSERT INTO setting VALUES ('a', '1')`], ['INSERT INTO nowhere VALUES (1)']),
  ).rejects.toThrow();
  expect(await db.all('SELECT * FROM setting')).toEqual([]);
  await db.write([`INSERT INTO setting VALUES ('b', '2')`]);
  expect(await db.all('SELECT key FROM setting')).toEqual([{ key: 'b' }]);
});

test('offline name search matches word starts in either name, ignoring accents, commonest first', async () => {
  const store = await memoryStore();
  await store.addPack(pack, [observation(1)]);
  const accented = { ...vulgaris, common: 'Guêpe commune' };
  await store.saveChecklist('q', [{ taxon: germanica, count: 5, photo: null }, { taxon: accented, count: 50, photo: null }]);
  await store.saveTaxa([vespula, vespidae, insects]);
  const names = async (q: string) => (await store.searchTaxa(q, 'q')).map((t) => t.name);
  expect(await names('vespul')).toEqual(['Vespula vulgaris', 'Vespula germanica', 'Vespula']);
  expect(await names('Vespula ')).toEqual(['Vespula', 'Vespula vulgaris', 'Vespula germanica']);
  expect(await names('yellow germ')).toEqual(['Vespula germanica']);
  expect(await names('guepe')).toEqual(['Vespula vulgaris']);
  expect(await names('espula')).toEqual([]);
  expect(await names('  %_ ')).toEqual([]);
});

test('names still to fetch are the ancestors nobody has yet', async () => {
  const store = await memoryStore();
  await store.addPack(pack, [observation(1, { taxon: null, identifications: [] })]);
  await store.saveChecklist('q', [{ taxon: germanica, count: 5, photo: null }]);
  expect((await store.unknownAncestors()).sort()).toEqual([1, 2, 3]);
  await store.saveTaxa([insects, vespidae, vespula]);
  expect(await store.unknownAncestors()).toEqual([]);
});

test('a decision can be changed and undone until it is being sent', async () => {
  const store = await memoryStore();
  const o = observation(1);
  await store.addPack(pack, [o]);
  await store.decide(o, identify(germanica));
  await store.decide(o, identify(vulgaris));
  expect((await store.pending()).map((d) => d.decision)).toEqual([identify(vulgaris)]);

  await store.claim((await store.decisionFor(o.uuid))!, 'me');
  await store.decide(o, identify(germanica));
  await store.undo(o.uuid);
  expect(await store.decisionFor(o.uuid)).toMatchObject({ state: 'sending', decision: identify(vulgaris) });

  await store.recover();
  await store.undo(o.uuid);
  expect(await store.decisionFor(o.uuid)).toBeNull();
});

test('deleting a pack keeps unsent work and anything another pack uses', async () => {
  const store = await memoryStore();
  const [a, b, c, d] = [observation(1), observation(2), observation(3), observation(4)];
  await store.addPack(pack, [a, b, c, d]);
  await store.addPack({ ...pack, id: 'other' }, [b]);
  for (const o of [a, b, c, d]) await store.savePhoto(o.photos[0]!.id, 'large', `file://${o.id}`, 1);
  await store.decide(c, identify(germanica));
  await store.decide(d, identify(germanica));
  await store.markSent(d.uuid, null, true);

  const orphans = await store.removePack('q');
  expect(orphans.sort()).toEqual(['file://1', 'file://4']);
  expect((await store.pending()).map((p) => p.observation.uuid)).toEqual([c.uuid]);
  expect((await store.observations('other')).map((o) => o.uuid)).toEqual([b.uuid]);
});

test('the first blind name stands', async () => {
  const store = await memoryStore();
  const o = observation(1);
  await store.addPack({ ...pack, blind: true }, [o]);
  expect(await store.pickBlind(o, germanica)).toMatchObject({ agreement: 'finer' });
  expect(await store.pickBlind(o, vespula)).toMatchObject({ pick: germanica, agreement: 'finer' });
});

test('undoing a change to a sent name leaves it sent', async () => {
  const store = await memoryStore();
  const o = observation(1);
  await store.addPack(pack, [o]);
  await store.decide(o, identify(germanica));
  await store.markSent(o.uuid, null, true);
  const sent = (await store.decisionFor(o.uuid))!;
  await store.decide(o, identify(vulgaris));
  await store.restore(sent);
  expect(await store.decisionFor(o.uuid)).toEqual(sent);
  expect(await store.pending()).toEqual([]);
});

test('a pack card shows first photos that are stored, undecided observations first', async () => {
  const store = await memoryStore();
  const all = [1, 2, 3, 4].map((n) => observation(n));
  await store.addPack(pack, all);
  for (const n of [1, 3, 4]) await store.savePhoto(n * 10, 'large', `file://${n}`, 1);
  await store.decide(all[0]!, identify(germanica));
  expect(await store.packPhotos('q')).toEqual(['file://3', 'file://4', 'file://1']);
  expect(await store.packPhotos('q', 1)).toEqual(['file://3']);
});

test('the outbox keeps every unsent name and only the latest sent ones', async () => {
  const store = await memoryStore();
  const all = Array.from({ length: SENT_SHOWN + 2 }, (_, i) => observation(i + 1));
  await store.addPack(pack, all);
  for (const o of all) await store.decide(o, identify(germanica));
  for (const o of all.slice(1).reverse()) await store.markSent(o.uuid, null, true);

  const shown = (await store.decisions()).map((d) => d.observation.id);
  expect(shown).toHaveLength(SENT_SHOWN + 1);
  expect(shown).toContain(1);
  expect(shown).toContain(2);
  expect(shown).not.toContain(SENT_SHOWN + 2);
  expect(await store.decisionTally()).toEqual({ pending: 1, sent: SENT_SHOWN + 1 });
});

test('a pack is read with its own decisions only', async () => {
  const store = await memoryStore();
  await store.addPack(pack, [observation(1)]);
  await store.addPack({ ...pack, id: 'other' }, [observation(2)]);
  await store.decide(observation(1), identify(germanica));
  await store.decide(observation(2), identify(germanica));
  expect((await store.packDecisions('q')).map((d) => d.observation.id)).toEqual([1]);
  expect((await store.packs('q')).map((p) => p.id)).toEqual(['q']);
  expect(await store.packs('nowhere')).toEqual([]);
});
