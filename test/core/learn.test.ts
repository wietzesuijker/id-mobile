import { choices, nextUp, ready, width, type Answer } from '../../src/core/learn';
import type { ChecklistEntry } from '../../src/core/types';

const entry = (id: number, name: string, count: number): ChecklistEntry => ({
  taxon: { id, name, rank: 'species', rankLevel: 10, common: null, ancestors: [] }, count, photo: null,
});
const hit = (species: number): Answer => ({ species, family: 1, pick: species, matched: true, of: 4 });
const miss = (species: number, pick: number | null): Answer => ({ species, family: 1, pick, matched: false, of: 4 });
const ids = (list: ChecklistEntry[]) => list.map((e) => e.taxon.id).sort();

const teal = entry(1, 'Anas crecca', 10);
const near = [teal, entry(2, 'Anas acuta', 5), entry(3, 'Anas platyrhynchos', 90), entry(4, 'Aythya fuligula', 50), entry(5, 'Cygnus olor', 40)];

test('the choice widens with two matches in a row and narrows after a miss', () => {
  expect(width([])).toBe(2);
  expect(width([hit(1)])).toBe(2);
  expect(width([hit(1), hit(2)])).toBe(4);
  expect(width([hit(1), hit(2), hit(1), hit(2), hit(1), hit(2), hit(1), hit(2)])).toBe(9);
  expect(width([hit(1), hit(2), miss(1, 2)])).toBe(2);
  expect(width([miss(1, 2), miss(1, null)])).toBe(2);
});

test('ready means five of the last six, and more than one species', () => {
  expect(ready([hit(1), hit(2), hit(1), hit(2)])).toBe(false);
  expect(ready([hit(1), hit(2), miss(1, 2), hit(2), hit(1), hit(2)])).toBe(true);
  expect(ready([miss(1, 2), miss(1, 2), hit(2), hit(1), hit(2), hit(1)])).toBe(false);
  expect(ready([1, 1, 1, 1, 1, 1].map(hit))).toBe(false);
});

test('a choice between two says nothing about being ready', () => {
  const pairs = [1, 2, 1, 2, 1, 2].map((species) => ({ ...hit(species), of: 2 }));
  expect(ready(pairs)).toBe(false);
  expect(ready([...pairs, hit(1), hit(2), hit(1), hit(2)])).toBe(false);
  expect(ready([...pairs, hit(1), hit(2), hit(1), hit(2), hit(1), ...pairs, hit(2)])).toBe(true);
});

test('a first choice is easy to tell apart, a wider one brings the look-alikes', () => {
  expect(ids(choices('a', teal, near, 2, []))).toEqual([1, 4]);
  expect(ids(choices('a', teal, near, 4, []))).toEqual([1, 2, 3, 4]);
});

test('species that were taken for each other meet again, in both directions', () => {
  expect(ids(choices('a', teal, near, 2, [miss(1, 2)]))).toEqual([1, 2]);
  expect(ids(choices('a', teal, near, 2, [miss(5, 1)]))).toEqual([1, 5]);
});

test('the species itself is always there, once, also when nothing else was recorded nearby', () => {
  expect(ids(choices('a', teal, [], 9, []))).toEqual([1]);
  expect(ids(choices('a', teal, near, 9, []))).toEqual([1, 2, 3, 4, 5]);
});

test('nothing else on offer is also right, and every choice is a species', () => {
  const lion = entry(10, 'Panthera leo', 90);
  const southern = entry(11, 'Panthera leo melanochaita', 5);
  southern.taxon = { ...southern.taxon, rank: 'subspecies', rankLevel: 5, ancestors: [9, 10] };
  const genus = entry(9, 'Panthera', 80);
  genus.taxon.rank = 'genus';
  const hybrid = entry(12, 'Panthera leo × tigris', 70);
  hybrid.taxon.rank = 'hybrid';
  const leopard = entry(13, 'Panthera pardus', 40);
  expect(ids(choices('a', southern, [lion, southern, genus, hybrid, leopard], 9, []))).toEqual([11, 13]);
  expect(ids(choices('a', lion, [lion, southern, genus, hybrid, leopard], 9, []))).toEqual([10, 13]);
});

test('the place of the answer on screen differs between photos and is steady for one', () => {
  const at = (uuid: string) => choices(uuid, teal, near, 4, []).findIndex((e) => e.taxon.id === 1);
  const counts = [0, 0, 0, 0];
  for (let i = 0; i < 400; i++) counts[at(`record-${i}`)]!++;
  expect(Math.min(...counts)).toBeGreaterThan(60);
  expect(at('record-7')).toBe(at('record-7'));
});

test('a missed species returns after two others, a matched one waits', () => {
  const queue = [{ species: 1 }, { species: 2 }, { species: 3 }];
  expect(nextUp(queue, [])).toEqual({ species: 1 });
  expect(nextUp(queue, [miss(2, 3)])).toEqual({ species: 1 });
  expect(nextUp(queue, [miss(2, 3), hit(4), hit(5)])).toEqual({ species: 2 });
  expect(nextUp(queue, [hit(1)])).toEqual({ species: 2 });
  expect(nextUp([{ species: 1 }], [hit(1)])).toEqual({ species: 1 });
  expect(nextUp([], [])).toBeNull();
});
