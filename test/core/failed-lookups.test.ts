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
  'one that fails alone waits for the next fill after %s, and the others and the names go on', async (_, error) => {
    const { last, pack } = await fillWhile([[5, 2]], error);
    expect(last).toEqual({ ended: 0, tried: ALL });
    expect(pack).toMatchObject({ nearbyMissing: 2, namesReady: true });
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

test('those that failed in two fills go last, and do not stop the others', async () => {
  const { last, pack } = await fillWhile([[5, 4], [5, 4], [5, 4]]);
  expect(last).toEqual({ ended: 0, tried: [3, 2, 1, 5, 4] });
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

test.each([[1], [2], [3], [4], [5], [6]])('after an outage of %i fills, one fill gets all but those that always fail', async (fills) => {
  const { last, pack } = await fillWhile([...Array<number[]>(fills).fill(ALL), [5, 2]]);
  expect(last.tried).toHaveLength(5);
  expect(last.ended).toBe(0);
  expect(pack).toMatchObject({ nearbyMissing: 2, namesReady: true });
});
