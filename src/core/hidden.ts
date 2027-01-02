import type { Since } from './since';
import type { Identification, Observation } from './types';

export const SOMEONE = 'Someone you hid';

/** A name as it is shown: one from someone hidden still counts, only not as theirs. */
export const maskedName = (i: Identification, hidden: string[], someone = SOMEONE): Identification =>
  (hidden.includes(i.login) ? { ...i, login: someone, body: null } : i);

/** What others said about a sent name, as it is shown. */
export const maskedSince = <R extends Since | null>(result: R, hidden: string[], someone?: string): R =>
  (result && 'other' in result ? { ...result, other: maskedName(result.other, hidden, someone) } : result);

/** A record as it is shown. Never what is judged, saved or sent. */
export function masked(o: Observation, hidden: string[], someone = SOMEONE): Observation {
  const theirs = hidden.includes(o.observer);
  return {
    ...o,
    observer: theirs ? someone : o.observer,
    notes: theirs ? null : o.notes,
    identifications: o.identifications.map((i) => maskedName(i, hidden, someone)),
    comments: o.comments?.filter((c) => !hidden.includes(c.login)),
  };
}
