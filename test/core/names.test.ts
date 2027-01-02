import type { Api } from '../../src/api/client';
import type { Taxon } from '../../src/core/types';
import { translate } from '../../src/sync/names';
import { germanica, identify, identification, insects, memoryStore, observation, pack, vespidae, vespula, vulgaris } from './helpers';

const DUTCH: Record<number, string | null> = { 1: 'Insecten', 2: 'Plooivleugelwespen', 3: null, 4: 'Duitse wesp', 5: 'Gewone wesp' };
const dutch = (t: Taxon): Taxon => ({ ...t, common: DUTCH[t.id] ?? null, language: 'nl' });
const taxa = jest.fn(async (ids: number[], _language?: string) => [insects, vespidae, vespula, germanica, vulgaris].filter((t) => ids.includes(t.id)).map(dutch));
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

test('names that were changed halfway are put back when the language is', async () => {
  const store = await english();
  taxa.mockImplementationOnce(async (ids) => {
    await store.saveTaxa([dutch(germanica)]);
    throw new Error(`lost at ${ids.length}`);
  });
  await expect(translate(store, api, 'nl')).rejects.toThrow('lost');
  taxa.mockImplementationOnce(async () => [germanica]);
  await translate(store, api, 'en');
  expect((await store.taxa([4])).map((t) => t.common)).toEqual([germanica.common]);
});

test('every request of one run asks for the language of that run', async () => {
  const store = await english();
  await translate(store, api, 'nl');
  expect(taxa.mock.calls.map(([, language]) => language)).toEqual(['nl']);
});

test('a name that a late answer brings back in the old language is repaired, and only that one', async () => {
  const store = await english();
  await store.decide(o, identify(vulgaris));
  await translate(store, api, 'nl');
  await store.hold(o.uuid, 'withdrawn', o, false);
  expect((await store.observations(pack.id))[0]?.taxon?.common).toBe(germanica.common);
  taxa.mockClear();
  await translate(store, api, 'nl');
  expect(taxa.mock.calls.map(([ids]) => [...ids].sort())).toEqual([[3, 4, 5]]);
  expect((await store.observations(pack.id))[0]?.taxon?.common).toBe('Duitse wesp');
});

test('a name given before the change and sent after it gets its name in the new language', async () => {
  const store = await english();
  await store.decide(o, identify(vulgaris));
  await translate(store, api, 'nl');
  await store.markSent(o.uuid, identification('ann', vulgaris), true);
  await translate(store, api, 'nl');
  expect((await store.observations(pack.id))[0]?.identifications.map((i) => i.taxon.common)).toEqual([null, 'Gewone wesp', 'Gewone wesp']);
});

test('a repair that stops before the records are done is finished the next time', async () => {
  const store = await english();
  await store.decide(o, identify(vulgaris));
  await translate(store, api, 'nl');
  await store.hold(o.uuid, 'withdrawn', o, false);
  await expect(translate({ ...store, renameRecords: async () => { throw new Error('closed'); } }, api, 'nl')).rejects.toThrow('closed');
  await translate(store, api, 'nl');
  expect((await store.observations(pack.id))[0]?.taxon?.common).toBe('Duitse wesp');
});

test('a taxon that comes without a mark is asked for once', async () => {
  const store = await english();
  taxa.mockImplementationOnce(async () => [{ ...germanica, common: 'Duitse wesp' }]);
  await translate(store, api, 'nl');
  await translate(store, api, 'nl');
  expect(taxa).toHaveBeenCalledTimes(1);
});

test('a species that iNaturalist no longer returns keeps its name and is asked for once', async () => {
  const store = await english();
  await store.saveTaxa([{ ...vulgaris, id: 99, common: 'Gone' }]);
  await translate(store, api, 'nl');
  await translate(store, api, 'nl');
  expect(taxa).toHaveBeenCalledTimes(1);
  expect((await store.taxa([99]))[0]?.common).toBe('Gone');
});

test('a name used lately is offered in the new language', async () => {
  const store = await english();
  await store.decide(o, identify(vulgaris));
  await translate(store, api, 'nl');
  expect((await store.recentTaxa()).map((t) => t.common)).toEqual(['Gewone wesp']);
});

test('a search finds a word inside a name that is written without spaces', async () => {
  const store = await memoryStore();
  await store.saveTaxa([{ ...germanica, common: '平原斑马' }, { ...vulgaris, common: '얼룩말벌' }]);
  expect((await store.searchTaxa('斑马', null)).map((t) => t.id)).toEqual([4]);
  expect((await store.searchTaxa('말벌', null)).map((t) => t.id)).toEqual([5]);
  expect(await store.searchTaxa('ermanica', null)).toEqual([]);
});
