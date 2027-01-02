import { observationParams, waitingParams, type Focus, type PackFilter } from '../../src/core/filter';

const birds = (focus: Focus | null): PackFilter =>
  ({ group: 'Aves', taxon: null, place: null, order: 'random', near: { lat: 45.5, lng: -73.6 }, focus });

const RANKS: [Focus | null, Record<string, string>][] = [
  ['finish', { hrank: 'species' }],
  ['stuck', { lrank: 'genus' }],
  ['threatened', { hrank: 'species', threatened: 'true' }],
  ['introduced', { hrank: 'species', introduced: 'true' }],
  ['unexpected', { hrank: 'species', expected_nearby: 'false' }],
  [null, {}],
];

test.each(RANKS)('a feed about "%s" asks for just those records, and the count asks the same', (focus, only) => {
  const scope = { iconic_taxa: 'Aves', lat: '45.5', lng: '-73.6', radius: '50', quality_grade: 'needs_id', photos: 'true' };
  expect(waitingParams(birds(focus))).toEqual({ ...scope, ...only });
  expect(observationParams(birds(focus), false)).toEqual({ ...scope, ...only, order_by: 'random', order: 'desc' });
});
