import { act, render } from '@testing-library/react-native';
import type { Api } from '../../src/api/client';
import type { Taxon } from '../../src/core/types';
import type { Store } from '../../src/db/store';
import { starterFor, useOneLanguage } from '../../src/ui/language';
import { RETRY_MS } from '../../src/ui/sending';
import { memoryStore, taxon } from '../core/helpers';

const ALL = Array.from({ length: 250 }, (_, i) => taxon(i + 1, `Species ${i + 1}`, [], `en${i + 1}`));
const into = (ids: number[], language: string) =>
  ids.map((id) => ({ ...ALL[id - 1]!, common: `${language}${id}`, language }) as Taxon);

const settle = () => act(async () => {
  for (let i = 0; i < 200; i++) await Promise.resolve();
  await jest.advanceTimersByTimeAsync(0);
});
const languages = async (store: Store) =>
  [...new Set((await store.taxa(ALL.map((t) => t.id))).map((t) => t.common!.slice(0, 2)))].sort();

async function inDutch(taxa: (ids: number[], language: string) => Promise<Taxon[]>) {
  const store = await memoryStore();
  await store.saveTaxa(ALL);
  await store.saveSetting('names', 'nl');
  const Names = () => {
    useOneLanguage(store, { taxa } as unknown as Api, true);
    return null;
  };
  return { store, start: async () => { await render(<Names />); await settle(); } };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a change that failed halfway and is taken back is put right at once', async () => {
  const taxa = jest.fn(async (ids: number[], language: string) => into(ids, language));
  const { store, start } = await inDutch(taxa);
  taxa.mockImplementationOnce(taxa.getMockImplementation()!).mockRejectedValueOnce(new Error('lost'));
  await start();
  expect(await languages(store)).toEqual(['en', 'nl']);
  await act(() => store.saveSetting('names', 'en'));
  await settle();
  expect(await languages(store)).toEqual(['en']);
});

test('a change that failed is tried again without anything else happening', async () => {
  const taxa = jest.fn(async (ids: number[], language: string) => into(ids, language));
  const { store, start } = await inDutch(taxa);
  taxa.mockRejectedValueOnce(new Error('lost'));
  await start();
  expect(taxa).toHaveBeenCalledTimes(1);
  await act(() => jest.advanceTimersByTimeAsync(RETRY_MS));
  await settle();
  expect(await languages(store)).toEqual(['nl']);
});

test('names that something else saves in another language during a run are put right too', async () => {
  const taxa = jest.fn(async (ids: number[], language: string) => into(ids, language));
  const { store, start } = await inDutch(taxa);
  taxa.mockImplementationOnce(taxa.getMockImplementation()!).mockImplementationOnce(async (ids, language) => {
    await store.saveSetting('names', 'fr');
    await store.saveTaxa(into([1, 2], 'fr'));
    await store.saveSetting('names', 'nl');
    return into(ids, language);
  });
  await start();
  await settle();
  expect(await languages(store)).toEqual(['nl']);
});

test('a setting that could not be read once does not stop later changes', async () => {
  const taxa = jest.fn(async (ids: number[], language: string) => into(ids, language));
  const { store, start } = await inDutch(taxa);
  jest.spyOn(store, 'setting').mockRejectedValueOnce(new Error('busy'));
  await start();
  await act(() => store.saveSetting('names', 'fr'));
  await settle();
  expect(await languages(store)).toEqual(['fr']);
});

test('the first round leaves out the photos of someone hidden', async () => {
  const store = await memoryStore();
  const all = await starterFor(store);
  const [first] = all.questions;
  await store.hide(first!.observation.observer);
  const { questions, again } = await starterFor(store);
  expect(questions).toEqual(all.questions.slice(1));
  await store.hide(again[first!.observation.uuid]!.observation.observer);
  expect((await starterFor(store)).again[first!.observation.uuid]).toBeUndefined();
});
