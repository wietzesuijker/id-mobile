import { ApiError, type Api } from '../../src/api/client';
import type { Observation } from '../../src/core/types';
import { openDb } from '../../src/db/db';
import { createStore } from '../../src/db/store';
import { FRESH_MS, readAgain } from '../../src/sync/fresh';
import { connection, germanica, identification, identify, observation, pack, vulgaris } from './helpers';

let now = 1_000_000;
beforeEach(() => {
  now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

/** A feed of records 1 up to `count`, read long enough ago to read again. */
async function old(count: number, over: object = {}) {
  const store = createStore(await openDb(connection()));
  const records = new Map<number, Observation | 'unreadable'>(
    Array.from({ length: count }, (_, i) => [i + 1, observation(i + 1)]));
  const asked: number[][] = [];
  const api = {
    observations: async (ids: number[]) => {
      asked.push(ids);
      return new Map(ids.flatMap((id) => (records.has(id) ? [[id, records.get(id)!]] : [])));
    },
  } as unknown as Api;
  await store.addPack({ ...pack, ...over }, [...records.values()] as Observation[]);
  now += FRESH_MS;
  return {
    store, records, asked, api, read: (onScreen = '') => readAgain(store, api, 'q', () => onScreen),
    change: (id: number, by: Partial<Observation>) => records.set(id, { ...observation(id), ...by }),
    ids: async () => (await store.observations('q')).map((o) => o.id),
  };
}

test('records that need no name any more leave the feed, and do not come back', async () => {
  const { store, records, asked, read, change, ids } = await old(5);
  change(1, { grade: 'research' });
  change(2, { grade: 'casual' });
  records.delete(3);
  change(4, { photos: [] });
  expect(await read()).toBe(true);
  expect(asked).toEqual([[1, 2, 3, 4, 5]]);
  expect(await ids()).toEqual([5]);
  expect(await store.addRecords('q', [observation(1)])).toBe(0);
});

test('the record on the screen stays, and so does one that cannot be read', async () => {
  const { records, read, change, ids } = await old(2);
  change(1, { grade: 'research' });
  records.set(2, 'unreadable');
  await read('obs-1');
  expect(await ids()).toEqual([1, 2]);
});

test('new names and comments are saved, and the new names can be found', async () => {
  const { store, read, change } = await old(1);
  const comments = [{ uuid: 'c', login: 'bob', body: 'Nice', createdAt: '2027-01-01T00:00:00Z' }];
  change(1, { identifications: [identification('bob', germanica)], comments });
  await read();
  expect(await store.observation('obs-1')).toMatchObject({ identifications: [{ login: 'bob' }], comments });
  expect(await store.taxa([germanica.id])).toHaveLength(1);
});

test('an answer is never touched, also one given while the records are read', async () => {
  const { store, asked, api, read, change, ids } = await old(4);
  for (const id of [1, 2, 3]) change(id, { grade: 'research', comments: [] , notes: 'changed' });
  await store.decide(observation(1), identify(germanica));
  await store.pickBlind(observation(2), vulgaris);
  const answer = api.observations;
  api.observations = async (given) => {
    const live = await answer(given);
    await store.decide(observation(3), { kind: 'pass' });
    return live;
  };
  await read();
  expect(asked).toEqual([[3, 4]]);
  expect(await ids()).toEqual([1, 2, 3, 4]);
  expect((await store.observations('q')).map((o) => o.notes)).not.toContain('changed');
});

test('a feed is read again only after a while, and at most 200 records at a time', async () => {
  const { asked, read } = await old(201);
  now -= 1;
  expect(await read()).toBe(false);
  now += 1;
  expect(await Promise.all([read(), read()])).toEqual([true, false]);
  expect(asked.map((ids) => ids.length)).toEqual([200, 1]);
  expect(await read()).toBe(false);
  now += FRESH_MS;
  expect(await read()).toBe(true);
});

test('a reading that fails changes nothing and is tried at the next opening', async () => {
  const { api, asked, read, ids } = await old(2);
  const answer = api.observations;
  api.observations = async () => { throw new ApiError('busy', '', 503); };
  await expect(read()).rejects.toThrow();
  expect(await ids()).toEqual([1, 2]);
  api.observations = answer;
  await read();
  expect(asked).toHaveLength(1);
});

test('practice is never read again', async () => {
  const { asked, read } = await old(1, { kind: 'practice' });
  expect(await read()).toBe(false);
  expect(asked).toEqual([]);
});
