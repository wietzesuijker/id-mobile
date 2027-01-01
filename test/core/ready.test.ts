import type { Asked } from '../../src/core/round';
import { readyFamily } from '../../src/ui/ready';
import { germanica, memoryStore, observation, taxon, vespidae, vespula, vulgaris } from './helpers';

const apidae = taxon(61, 'Apidae', [taxon(1, 'Insecta')]);
const bee = taxon(60, 'Apis mellifera', [taxon(1, 'Insecta'), apidae]);

test('a round leads to the family that was told apart, not to the one asked most', async () => {
  const store = await memoryStore();
  await store.saveTaxa([vespidae, vespula, apidae]);
  const answer = async (id: number, species: typeof bee, right = true, of = 4) => {
    const o = observation(id, { taxon: species });
    await store.practise(o, right ? species : null, of);
    return { question: { observation: o, species, choices: [] }, pick: null, matched: right } satisfies Asked;
  };
  const wasps: Asked[] = [];
  for (let id = 1; id <= 4; id++) wasps.push(await answer(id, id % 2 ? germanica : vulgaris));
  const bees: Asked[] = [];
  for (let id = 11; id <= 17; id++) bees.push(await answer(id, bee, false));
  expect(await readyFamily(store, [...wasps, ...bees])).toBeNull();

  wasps.push(await answer(6, vulgaris));
  expect(await readyFamily(store, [...wasps, ...bees])).toMatchObject({ id: vespidae.id });
  expect(await readyFamily(store, bees)).toBeNull();
  expect(await readyFamily(store, [])).toBeNull();
});
