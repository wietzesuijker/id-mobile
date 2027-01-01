import { since } from '../../src/core/since';
import type { Identification, Taxon } from '../../src/core/types';
import { germanica, identification, observation, vespidae, vespula, vulgaris } from './fixtures';

const day = (n: number) => `2027-01-0${n}T10:00:00Z`;
const by = (login: string, t: Taxon, n: number, over: Partial<Identification> = {}) =>
  identification(login, t, { createdAt: day(n), ...over });
const kind = (taxon: Taxon | null, ...identifications: Identification[]) =>
  since(observation(1, { taxon, identifications }), 'me').kind;
const mine = by('me', germanica, 2);

test.each([
  ['nobody came by', 'waiting', germanica, [mine]],
  ['an earlier name is nothing new', 'waiting', vespula, [by('a', vulgaris, 1), mine]],
  ['a broader name that leaves theirs open', 'waiting', germanica, [mine, by('a', vespula, 3)]],
  ['the same name', 'agreed', germanica, [mine, by('a', germanica, 3)]],
  ['another name', 'disagreed', vespula, [mine, by('a', vulgaris, 3)]],
  ['a broader name that says the finer one is wrong', 'disagreed', vespula, [mine, by('a', vespula, 3, { disagreement: true })]],
  ['one against, while the record keeps theirs', 'agreed', germanica, [mine, by('a', vulgaris, 3), by('b', germanica, 4)]],
  ['one for, while the record went elsewhere', 'disagreed', vespula, [mine, by('a', germanica, 3), by('b', vulgaris, 4)]],
  ['a name that was withdrawn again', 'waiting', germanica, [mine, by('a', vulgaris, 3, { current: false })]],
  ['their own name withdrawn', 'withdrawn', vespula, [by('me', germanica, 2, { current: false }), by('a', germanica, 3)]],
  ['no name at all', 'withdrawn', null, []],
] as const)('%s: %s', (_, expected, taxon, names) => {
  expect(kind(taxon, ...names)).toBe(expected);
});

test('a finer name inside theirs builds on it', () => {
  const record = observation(1, { taxon: germanica, identifications: [by('me', vespidae, 2), by('a', vespula, 3), by('b', germanica, 4)] });
  expect(since(record, 'me')).toMatchObject({ kind: 'finer', other: { login: 'b' } });
});

test('only their newest name counts, whatever time zone a date is written in', () => {
  const record = observation(1, { taxon: vulgaris, identifications: [
    by('me', germanica, 2, { current: false }), by('a', vulgaris, 3, { createdAt: '2027-01-03T12:00:00+09:00' }), by('me', vulgaris, 3, { createdAt: '2027-01-03T04:00:00Z' })] });
  expect(since(record, 'me').kind).toBe('waiting');
});
