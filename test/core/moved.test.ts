import { moved } from '../../src/core/moved';
import type { Taxon } from '../../src/core/types';
import { germanica, vespula, vulgaris } from './fixtures';

const named = (taxon: Taxon, first: Taxon | null, licence: string | null = null) =>
  ({ observation: { licence }, decision: { kind: 'identify' as const, taxon, disagreement: null, body: null }, first });
const none = { same: 0, finer: 0, coarser: 0, different: 0, unnamed: 0, passed: 0, gbif: 0 };

test('counts each answer once, by what it did for its record', () => {
  expect(moved([])).toEqual(none);
  expect(moved([
    named(germanica, germanica), named(germanica, vespula), named(vespula, germanica), named(vulgaris, germanica),
    named(germanica, null), { observation: {}, decision: { kind: 'pass' }, first: germanica },
  ])).toEqual({ ...none, same: 1, finer: 1, coarser: 1, different: 1, unnamed: 1, passed: 1 });
});

test('GBIF takes only a species two people agree on, under an open licence', () => {
  expect(moved(['cc0', 'cc-by', 'cc-by-nc', 'cc-by-nd', null].map((l) => named(germanica, germanica, l))).gbif).toBe(3);
  expect(moved([named(vespula, vespula, 'cc0'), named(vulgaris, germanica, 'cc0'), named(germanica, null, 'cc0')]).gbif).toBe(0);
});
