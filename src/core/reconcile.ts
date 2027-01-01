import type { Decision, HoldReason, Identification, Observation, Seen, Taxon } from './types';

export type Outcome =
  | { action: 'send' }
  | { action: 'done' }
  /** The same name was already theirs when they decided, so it says nothing about a later one. */
  | { action: 'already' }
  | { action: 'hold'; reason: HoldReason };

export const isAncestor = (ancestor: Taxon, of: Taxon) => of.ancestors.includes(ancestor.id);

export const sameLineage = (a: Taxon, b: Taxon) =>
  a.id === b.id || isAncestor(a, b) || isAncestor(b, a);

/** iNaturalist asks for an explicit answer when an ID is coarser than the observation's taxon. */
export const needsDisagreementAnswer = (pick: Taxon, current: Taxon | null) =>
  current !== null && isAncestor(pick, current);

export const snapshot = (obs: Observation): Seen => ({
  taxonId: obs.taxon?.id ?? null,
  identifications: obs.identifications.filter((i) => i.current).map((i) => i.uuid),
  withdrawn: obs.identifications.filter((i) => !i.current).map((i) => i.uuid),
  photos: obs.photos.map((p) => p.id),
});

const finest = (a: Taxon, b: Taxon) => (isAncestor(a, b) ? b : a);

/** A record once `mine` is on it. iNaturalist sets earlier names by the same person aside, and a finer name refines the record. */
export function withName(obs: Observation, mine: Identification): Observation {
  const others = obs.identifications.filter((i) => i.uuid !== mine.uuid);
  const theirs = others.filter((i) => i.current && i.login !== mine.login).map((i) => i.taxon);
  const was = obs.taxon;
  const restedOnEarlierName = others.some((i) => i.current && i.login === mine.login && i.taxon.id === was?.id)
    && !theirs.some((t) => t.id === was?.id || (was && isAncestor(was, t)));
  return {
    ...obs,
    taxon: was && !restedOnEarlierName ? finest(was, mine.taxon)
      : theirs.filter((t) => sameLineage(t, mine.taxon)).reduce(finest, mine.taxon),
    identifications: [...others.map((i) => (i.login === mine.login ? { ...i, current: false } : i)), mine],
  };
}

/**
 * Three-way check of an offline decision: what the identifier saw, what they decided, what is there now.
 *
 * A decision is a human judgement about the record as they saw it. It is sent unattended only while
 * nothing they could not have seen bears on it. Anything else goes back to them, never overwritten.
 * Safe to repeat: a decision that already landed comes out as `done`.
 */
export function reconcile(
  decision: Decision,
  seen: Seen,
  live: Observation | null,
  me: string,
  /** Who last posted a name for this record without getting an answer. */
  sentBy: string | null = null,
): Outcome {
  if (decision.kind === 'pass') return { action: live ? 'send' : 'done' };
  if (!live) return { action: 'hold', reason: 'gone' };

  const pick = decision.taxon;
  const current = live.identifications.filter((i) => i.current);

  const mine = current.find((i) => i.login === me);
  const isNew = (i: Identification) => !seen.identifications.includes(i.uuid)
    && !(i.login === me && i.uuid === seen.sent?.uuid && !seen.withdrawn?.includes(i.uuid));
  const said = (body: string | null | undefined) => body?.trim() ?? '';
  const same = (i: Identification) => i.taxon.id === pick.id
    && (!decision.body || said(decision.body) === said(i.body))
    && (decision.disagreement === null || decision.disagreement === i.disagreement);
  // Someone may have signed in with another account since.
  if (current.some((i) => same(i) && isNew(i) && (i.login === me || i.login === sentBy)))
    return { action: 'done' };
  if (mine && same(mine)) return { action: 'already' };
  if (mine && isNew(mine))
    return { action: 'hold', reason: 'own-id-differs' };
  if (live.identifications.some((i) => !i.current && !seen.withdrawn?.includes(i.uuid)
    && ((i.login === me && !mine) || (i.login === sentBy && i.taxon.id === pick.id))))
    return { action: 'hold', reason: 'withdrawn' };

  const livePhotos = new Set(live.photos.map((p) => p.id));
  if (seen.photos.some((id) => !livePhotos.has(id)) || livePhotos.size > seen.photos.length)
    return { action: 'hold', reason: 'photos-changed' };

  const unseen = current.filter((i) => i.login !== me && isNew(i));
  // A broader name given as a disagreement says the finer one is wrong.
  if (unseen.some((i) => !sameLineage(pick, i.taxon) || (i.disagreement && isAncestor(i.taxon, pick))
    || (decision.disagreement && isAncestor(pick, i.taxon))))
    return { action: 'hold', reason: 'contradicted' };

  // The record was refined past the pick while offline, so "is the finer name wrong?" was never asked.
  if (needsDisagreementAnswer(pick, live.taxon) && live.taxon?.id !== seen.taxonId)
    return { action: 'hold', reason: 'refined' };

  return { action: 'send' };
}
