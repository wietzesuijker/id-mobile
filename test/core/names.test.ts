import type { Api } from '../../src/api/client';
import type { Taxon } from '../../src/core/types';
import { translate } from '../../src/sync/names';
import { germanica, identification, insects, memoryStore, observation, pack, vespidae, vespula, vulgaris } from './helpers';

const DUTCH: Record<number, string | null> = { 1: 'Insecten', 2: 'Plooivleugelwespen', 3: null, 4: 'Duitse wesp', 5: 'Gewone wesp' };
const dutch = (t: Taxon): Taxon => ({ ...t, common: DUTCH[t.id] ?? null });
const taxa = jest.fn(async (ids: number[]) => [insects, vespidae, vespula, germanica, vulgaris].filter((t) => ids.includes(t.id)).map(dutch));
const api = { taxa } as unknown as Api;
const o = observation(1, { taxon: germanica, identifications: [identification('a', vespula, { body: 'one' }), identification('b', vulgaris)] });

async function english() {
  const store = await memoryStore();
  await store.addPack(pack, [o, observation(2, { taxon: null, identifications: [] })]);
  await store.saveTaxa([insects, vespidae]);
  await store.saveNearby(o.uuid, [{ taxon: vulgaris, count: 2, photo: null }, { taxon: germanica, count: 1, photo: null }], 50);
  taxa.mockClear();
  return store;
}

test('everything saved gets its name in another language, and nothing else about it changes', async () => {
  const store = await english();
  const before = (await store.observations(pack.id));
  await translate(store, api, 'nl');
  expect((await store.taxa([1, 2, 3])).map((t) => t.common)).toEqual(['Insecten', 'Plooivleugelwespen', null]);
  expect(await store.observations(pack.id)).toEqual(before.map((r) => ({
    ...r, taxon: r.taxon && dutch(r.taxon), identifications: r.identifications.map((i) => ({ ...i, taxon: dutch(i.taxon) })),
  })));
  expect((await store.nearby(o.uuid))?.species.map((s) => [s.taxon.common, s.count])).toEqual([['Gewone wesp', 2], ['Duitse wesp', 1]]);
  expect((await store.searchTaxa('wesp', null)).map((t) => t.id).sort()).toEqual([4, 5]);
  await translate(store, api, 'nl');
  expect(taxa).toHaveBeenCalledTimes(1);
});

test('English asks for nothing, and a request that failed is made again', async () => {
  const store = await english();
  await translate(store, api, 'en');
  expect(taxa).not.toHaveBeenCalled();
  taxa.mockRejectedValueOnce(new Error('busy'));
  await expect(translate(store, api, 'nl')).rejects.toThrow('busy');
  await translate(store, api, 'nl');
  expect((await store.taxa([4])).map((t) => t.common)).toEqual(['Duitse wesp']);
});

test('a search finds a word inside a name that is written without spaces', async () => {
  const store = await memoryStore();
  await store.saveTaxa([{ ...germanica, common: '平原斑马' }, { ...vulgaris, common: '얼룩말벌' }]);
  expect((await store.searchTaxa('斑马', null)).map((t) => t.id)).toEqual([4]);
  expect((await store.searchTaxa('말벌', null)).map((t) => t.id)).toEqual([5]);
  expect(await store.searchTaxa('ermanica', null)).toEqual([]);
});
