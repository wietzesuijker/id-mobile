import { ApiError, type Api } from '../../src/api/client';
import { fillPack } from '../../src/sync/download';
import { memoryStore, observation, pack } from './helpers';

const broken = new ApiError('busy', '', 503);
const ALL = [5, 4, 3, 2, 1];

/** Fills the feed once for each list of records whose lookup fails then. Record `id` lies at latitude `id`, and the highest is looked up first. */
async function fillWhile(failing: number[][], error = broken) {
  const store = await memoryStore();
  const records = ALL.map((id) => observation(id, { location: { lat: id, lng: 0 } }));
  const fills: { ended: unknown; tried: number[] }[] = [];
  let now: number[] = [];
  const api = {
    pack: async (_: unknown, __: number, ___: boolean, ____: string, held: unknown) => ({ found: held ? [] : records, ended: true }),
    nearby: async (at: { lat: number }) => {
      const { tried } = fills.at(-1)!;
      // A wider search follows when few species are near.
      if (tried.at(-1) !== at.lat) tried.push(at.lat);
      if (now.includes(at.lat)) throw error;
      return [];
    },
    checklist: async () => [],
    taxa: async () => [],
  } as unknown as Api;
  const files = { save: async () => ({ uri: 'file://photo', bytes: 1 }), remove: async () => {} };
  await store.addPack(pack);
  for (now of failing) {
    fills.push({ ended: null, tried: [] });
    fills.at(-1)!.ended = await fillPack(store, api, files, 'q', { signedIn: false, ahead: () => undefined }).catch((e: unknown) => e);
  }
  return { last: fills.at(-1)!, pack: (await store.packs())[0]! };
}

test.each([['a server error', broken], ['a timeout', new ApiError('offline', '', 408)]])(
  'those that fail after %s leave the others and the names alone, and another fill follows', async (_, error) => {
    const { last, pack } = await fillWhile([[5, 2]], error);
    expect(last).toEqual({ ended: error, tried: ALL });
    expect(pack).toMatchObject({ nearbyMissing: 2, namesReady: true });
  });

test('one that fails alone is looked up again at the end, and then waits without another fill', async () => {
  const { last, pack } = await fillWhile([[4]]);
  expect(last).toEqual({ ended: 0, tried: [...ALL, 4] });
  expect(pack).toMatchObject({ nearbyMissing: 1, namesReady: true });
});

test('two in a row stop the fill', async () => {
  const { last, pack } = await fillWhile([[4, 3]]);
  expect(last).toEqual({ ended: broken, tried: [5, 4, 3] });
  expect(pack).toMatchObject({ nearbyMissing: 4 });
});

test.each([['too many requests', new ApiError('busy', '', 429)], ['no network', new ApiError('offline', '')]])(
  'one stops the fill at once after %s', async (_, error) => {
    expect((await fillWhile([[4]], error)).last).toEqual({ ended: error, tried: [5, 4] });
  });

test('those that failed in two fills go last, so that the others and the names come first', async () => {
  const { last, pack } = await fillWhile([[5, 4], [5, 4], [5, 4]]);
  expect(last).toEqual({ ended: broken, tried: [3, 2, 1, 5, 4] });
  expect(pack).toMatchObject({ nearbyMissing: 2, namesReady: true });
});

test('the names are saved when only those that always fail are left', async () => {
  const { pack } = await fillWhile([[2, 1], [2, 1]]);
  expect(pack).toMatchObject({ nearbyMissing: 2, namesReady: true });
});

test('a long outage ends each fill with an error, so that another one follows', async () => {
  const { last, pack } = await fillWhile([[2, 1], [2, 1], [2, 1], [2, 1]]);
  expect(last.ended).toBe(broken);
  expect(pack).toMatchObject({ nearbyMissing: 2 });
});

test('records that fail at the end of a fill get another one, however often an outage hit them before', async () => {
  const { last, pack } = await fillWhile([ALL, ALL, ALL, [5, 4], []]);
  expect(last.ended).toBe(0);
  expect(pack).toMatchObject({ nearbyMissing: 0 });
  expect((await fillWhile([ALL, ALL, ALL, [5, 4]])).last.ended).toBe(broken);
});

/** Fills a trip of 50 once. Batches bring 20 records, highest first, and `fails` gets the record and how many lookups came before. */
async function fillTrip(fails: (id: number, before: number) => boolean) {
  const store = await memoryStore();
  const records = Array.from({ length: 50 }, (_, i) => observation(50 - i, { location: { lat: 50 - i, lng: 0 } }));
  const tried: number[] = [];
  const api = {
    pack: async (_: unknown, size: number, __: boolean, ___: string, held: { min: number } | null) => {
      const left = records.filter((o) => !held || o.id < held.min);
      return { found: left.slice(0, size), ended: left.length <= size };
    },
    nearby: async (at: { lat: number }, _: unknown, radius: number) => {
      if (radius === 50 && fails(at.lat, tried.push(at.lat) - 1)) throw broken;
      return [];
    },
    checklist: async () => [],
    taxa: async () => [],
  } as unknown as Api;
  const files = { save: async () => ({ uri: 'file://photo', bytes: 1 }), remove: async () => {} };
  await store.addPack({ ...pack, filter: { ...pack.filter, trip: 50 } });
  const ended = await fillPack(store, api, files, 'q', { signedIn: false, ahead: () => undefined }).catch((e: unknown) => e);
  return { ended, tried, pack: (await store.packs())[0]! };
}

test('a trip gets all its records in one fill though some of them always fail, and tries each once', async () => {
  const { ended, tried, pack } = await fillTrip((id) => [32, 31, 30, 12].includes(id));
  expect(ended).toBe(broken);
  expect(tried).toHaveLength(50);
  expect(pack).toMatchObject({ total: 50, nearbyMissing: 4, namesReady: true });
});

test('a short fault in the first batch of a trip leaves nothing missing', async () => {
  const { ended, pack } = await fillTrip((_, before) => before === 5);
  expect(ended).toBe(0);
  expect(pack).toMatchObject({ total: 50, nearbyMissing: 0 });
});

test.each([['a short fault in each batch', [5, 25, 45]], ['an outage across two batches', [19, 20]]])(
  'after %s of a trip another fill follows', async (_, faults) => {
    expect((await fillTrip((_id, before) => faults.includes(before))).ended).toBe(broken);
  });

test.each([1, 2, 3, 4, 5, 6])('after an outage of %i fills, two fills get all but those that always fail', async (fills) => {
  const { pack } = await fillWhile([...Array<number[]>(fills).fill(ALL), [5, 2], [5, 2]]);
  expect(pack).toMatchObject({ nearbyMissing: 2, namesReady: true });
});
