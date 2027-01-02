import type { Api } from '../../src/api/client';
import { masked, maskedSince, SOMEONE } from '../../src/core/hidden';
import { openDb } from '../../src/db/db';
import { createStore } from '../../src/db/store';
import { fillPack, topUp } from '../../src/sync/download';
import { connection, germanica, identification, identify, memoryStore, observation, pack, vulgaris } from './helpers';

const by = (observer: string, id: number) => observation(id, { observer, location: { lat: 45, lng: -73 } });
const comment = (login: string) => ({ id: 1, uuid: login, login, createdAt: '2027-01-01T00:00:00Z', body: `${login} wrote this` });

test('the records of someone hidden leave every reading of a feed, and come back with them', async () => {
  const store = await memoryStore();
  await store.addPack(pack, [by('ann', 1), by('bo', 2), by('ann', 3)]);
  for (const id of [10, 20, 30]) await store.savePhoto(id, 'large', `file://${id}`, 1);
  const seen = async () => ({
    records: (await store.observations('q')).map((o) => o.id),
    total: (await store.packs())[0]!.total,
    photos: await store.packPhotos('q'),
    lookUps: (await store.withoutNearby('q')).map((o) => o.id),
  });
  const before = await seen();
  expect(before).toEqual({ records: [1, 2, 3], total: 3, photos: ['file://10', 'file://20', 'file://30'], lookUps: [1, 2, 3] });

  await store.hide('ann');
  expect(await store.hidden()).toEqual(['ann']);
  expect(await seen()).toEqual({ records: [2], total: 1, photos: ['file://20'], lookUps: [2] });
  expect((await store.packs())[0]).toMatchObject({ nearbyMissing: 1, photosMissing: 0 });
  expect(await store.sweep()).toEqual([]);

  await store.unhide('ann');
  expect(await store.hidden()).toEqual([]);
  expect(await seen()).toEqual(before);
});

test('hiding someone twice hides them once, and a name may hold any character', async () => {
  const store = await memoryStore();
  await store.addPack(pack, [by(`o'"b`, 1)]);
  await store.hide(`o'"b`);
  await store.hide('ann');
  await store.hide(`o'"b`);
  expect((await store.hidden()).sort()).toEqual(['ann', `o'"b`]);
  expect(await store.observations('q')).toEqual([]);
});

test('a name given on the record of someone hidden stays, and can still be sent and changed', async () => {
  const store = await memoryStore();
  await store.addPack(pack, [by('ann', 1)]);
  await store.decide(by('ann', 1), identify(germanica));
  await store.hide('ann');
  expect(await store.pending()).toMatchObject([{ observation: { id: 1, observer: 'ann' } }]);
  expect((await store.packs())[0]).toMatchObject({ total: 0, decided: 0 });
  expect(await store.decide(by('ann', 1), identify(vulgaris))).toBe(true);
  expect(await store.decisionFor('obs-1')).toMatchObject({ decision: { taxon: { id: vulgaris.id } } });
});

test('a feed goes past the records of someone hidden, and saves none of their photos', async () => {
  const store = await memoryStore();
  await store.addPack(pack);
  await store.hide('ann');
  // One person often adds more at once than a feed asks for.
  const all = Array.from({ length: 30 }, (_, i) => by(i < 25 ? 'ann' : 'bo', 30 - i));
  const api = {
    pack: async (_: unknown, size: number, __: boolean, ___: string, held: { min: number } | null) => {
      const left = all.filter((o) => !held || o.id < held.min);
      return { found: left.slice(0, size), ended: left.length <= size };
    },
    nearby: async () => [], checklist: async () => [], taxa: async () => [],
  } as unknown as Api;
  const saved: number[] = [];
  const files = { save: async (w: { photo: { id: number } }) => { saved.push(w.photo.id); return { uri: '', bytes: 1 }; }, remove: async () => {} };
  await fillPack(store, api, files, 'q', { signedIn: false, ahead: () => undefined });
  expect((await store.observations('q')).map((o) => o.observer)).toEqual(Array(5).fill('bo'));
  expect(saved.sort((a, b) => a - b)).toEqual([10, 20, 30, 40, 50]);
});

test('the first records of a feed can all be by someone hidden', async () => {
  const hiddenFirst = (count: number) => {
    const all = Array.from({ length: count + 3 }, (_, i) => by(i < count ? 'ann' : 'bo', 1000 - i));
    let asked = 0;
    const api = {
      pack: async (_: unknown, size: number, __: boolean, ___: string, held: { min: number } | null) => {
        asked++;
        const left = all.filter((o) => !held || o.id < held.min);
        return { found: left.slice(0, size), ended: left.length <= size };
      },
    } as unknown as Api;
    return { api, asked: () => asked };
  };
  const store = await memoryStore();
  await store.addPack(pack);
  await store.hide('ann');
  expect(await topUp(store, hiddenFirst(45).api, 'q', false)).toBe(3);

  const other = await memoryStore();
  await other.addPack(pack);
  await other.hide('ann');
  const endless = hiddenFirst(300);
  expect(await topUp(other, endless.api, 'q', false)).toBe(0);
  expect(endless.asked()).toBe(5);
  expect((await other.packs())[0]).toMatchObject({ total: 0, exhausted: false });
});

test('a record is shown without what someone hidden wrote, but with the name they gave', () => {
  const o = observation(1, {
    observer: 'ann', notes: 'A note', comments: [comment('ann'), comment('bo')],
    identifications: [identification('ann', germanica, { body: 'Look' }), identification('bo', vulgaris, { body: 'No' })],
  });
  expect(masked(o, [])).toEqual(o);
  expect(masked(o, ['ann'])).toMatchObject({
    observer: SOMEONE, notes: null, comments: [{ login: 'bo' }],
    identifications: [{ login: SOMEONE, taxon: germanica, body: null }, { login: 'bo', body: 'No' }],
  });
  expect(masked(o, ['bo'])).toMatchObject({
    observer: 'ann', notes: 'A note', comments: [{ login: 'ann' }],
    identifications: [{ login: 'ann', body: 'Look' }, { login: SOMEONE, body: null }],
  });
  expect(masked(observation(1, { comments: undefined }), ['bo']).comments).toBeUndefined();
});

test('what someone hidden said about a sent name keeps their name for it, without login or words', () => {
  const mine = identification('me', germanica);
  const result = { kind: 'disagreed', mine, other: identification('bo', vulgaris, { body: 'No' }) } as const;
  expect(maskedSince(result, ['bo'])).toMatchObject({ kind: 'disagreed', mine, other: { login: SOMEONE, taxon: vulgaris, body: null } });
  expect(maskedSince(result, ['ann'])).toEqual(result);
  expect(maskedSince({ kind: 'waiting', mine }, ['bo'])).toEqual({ kind: 'waiting', mine });
  expect(maskedSince(null, ['bo'])).toBeNull();
});

test('leaving out the records of someone hidden does not read every record', async () => {
  const phone = connection();
  const asked: Parameters<typeof phone.all>[] = [];
  const all: typeof phone.all = (...query) => {
    asked.push(query);
    return phone.all(...query);
  };
  const store = createStore(await openDb({ ...phone, all }));
  asked.length = 0;
  await store.packs();
  const plans = await Promise.all(asked.map(([sql, values]) => phone.all(`EXPLAIN QUERY PLAN ${sql}`, values)));
  expect(JSON.stringify(plans)).toMatch(/observation USING [A-Z ]*INDEX observation_observer/);
});
