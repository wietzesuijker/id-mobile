import { needsDisagreementAnswer, reconcile, snapshot } from '../../src/core/reconcile';
import { compare } from '../../src/core/compare';
import {
  germanica, identification, identify, insects, observation, vespidae, vespula, vulgaris,
} from './helpers';

const before = observation(1);
const seen = snapshot(before);
const withIds = (...ids: ReturnType<typeof identification>[]) =>
  observation(1, { identifications: [...before.identifications, ...ids] });
const run = (pick: Parameters<typeof identify>[0], live: ReturnType<typeof observation> | null) =>
  reconcile(identify(pick), seen, live, 'me');

test.each([
  ['an untouched record', before, { action: 'send' }],
  ['someone else agreeing', withIds(identification('ann', germanica)), { action: 'send' }],
  ['someone else naming an ancestor', withIds(identification('ann', vespidae)), { action: 'send' }],
  ['a withdrawn rival name', withIds(identification('ann', vulgaris, { current: false })), { action: 'send' }],
  ['a rival name', withIds(identification('ann', vulgaris)), { action: 'hold', reason: 'contradicted' }],
  ['my same name already there', withIds(identification('me', germanica)), { action: 'done' }],
  ['my other name added elsewhere', withIds(identification('me', vulgaris)), { action: 'hold', reason: 'own-id-differs' }],
  ['an expert who says it is not that species', withIds(identification('ann', vespula, { disagreement: true })), { action: 'hold', reason: 'contradicted' }],
  ['a deleted record', null, { action: 'hold', reason: 'gone' }],
  ['a replaced photo', observation(1, { photos: [{ ...before.photos[0]!, id: 99 }] }), { action: 'hold', reason: 'photos-changed' }],
  ['an extra photo', observation(1, { photos: [...before.photos, { ...before.photos[0]!, id: 99 }] }), { action: 'hold', reason: 'photos-changed' }],
])('naming a species, then finding %s', (_, live, expected) => {
  expect(run(germanica, live)).toEqual(expected);
});

test('a name that became coarser than the record is held, because nobody was asked if the finer one is wrong', () => {
  const live = observation(1, { taxon: germanica });
  expect(run(vespula, live)).toEqual({ action: 'hold', reason: 'refined' });
});

test('replacing an ID of mine that I had seen is sent', () => {
  const start = withIds(identification('me', vulgaris));
  expect(reconcile(identify(germanica), snapshot(start), start, 'me')).toEqual({ action: 'send' });
});

test('a comment is not dropped when the same name is already there', () => {
  const live = withIds(identification('me', germanica));
  const commented = { ...identify(germanica), body: 'Dots on the face' };
  expect(reconcile(commented, seen, live, 'me')).toEqual({ action: 'hold', reason: 'own-id-differs' });
  expect(reconcile(commented, snapshot(live), live, 'me')).toEqual({ action: 'send' });
  const landed = withIds(identification('me', germanica, { body: 'Dots on the face' }));
  expect(reconcile(commented, seen, landed, 'me')).toEqual({ action: 'done' });
});

test('a changed answer about the finer name is not dropped when the same name is already there', () => {
  const unsure = observation(1, { identifications: [identification('me', vespula)], taxon: germanica });
  expect(reconcile(identify(vespula, true), snapshot(unsure), unsure, 'me')).toEqual({ action: 'send' });
  expect(reconcile(identify(vespula, false), snapshot(unsure), unsure, 'me')).toEqual({ action: 'already' });
});

test('a name someone else already had is not taken for the one sent from their account', () => {
  const live = withIds(identification('ann', germanica));
  expect(reconcile(identify(germanica), snapshot(live), live, 'me', 'ann')).toEqual({ action: 'send' });
  expect(reconcile(identify(germanica), seen, live, 'me', 'ann')).toEqual({ action: 'done' });
});

test('only a name withdrawn after the decision can be the one whose answer was lost', () => {
  const withdrawn = withIds(identification('me', germanica, { current: false }));
  expect(reconcile(identify(germanica), seen, withdrawn, 'me', 'me')).toEqual({ action: 'hold', reason: 'withdrawn' });
  expect(reconcile(identify(germanica), snapshot(withdrawn), withdrawn, 'me', 'me')).toEqual({ action: 'send' });
});

test('a pass is sent whatever changed, and is finished if the record is gone', () => {
  const live = withIds(identification('ann', vulgaris));
  expect(reconcile({ kind: 'pass' }, seen, live, 'me')).toEqual({ action: 'send' });
  expect(reconcile({ kind: 'pass' }, seen, null, 'me')).toEqual({ action: 'done' });
});

test('only a coarser name needs the disagreement question', () => {
  expect(needsDisagreementAnswer(insects, vespula)).toBe(true);
  expect(needsDisagreementAnswer(germanica, vespula)).toBe(false);
  expect(needsDisagreementAnswer(vespula, vespula)).toBe(false);
  expect(needsDisagreementAnswer(vespula, null)).toBe(false);
});

test('compare', () => {
  expect(compare(vespula, vespula)).toBe('same');
  expect(compare(germanica, vespula)).toBe('finer');
  expect(compare(vespidae, vespula)).toBe('coarser');
  expect(compare(germanica, vulgaris)).toBe('different');
});
