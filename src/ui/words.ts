import type { ApiErrorKind } from '../api/client';
import { compare } from '../core/compare';
import { FAR_FROM_KNOWN_KM } from '../core/filter';
import type { Moved } from '../core/moved';
import type { Question } from '../core/question';
import type { Since } from '../core/since';
import type { Decision, HoldReason, Identification, Observation, Taxon } from '../core/types';
import type { BlindPick, DecisionRecord, SoFar } from '../db/store';
import { plainName } from './TaxonName';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const describe = (d: Decision) => (d.kind === 'pass' ? 'Reviewed, no name' : plainName(d.taxon));

export const askFor = ({ choices: [a, b, ...more] }: Question) =>
  (a && b && more.length === 0 ? `${plainName(a.taxon)} or ${plainName(b.taxon)}?` : 'Which of these is it?');

/** What to ask about a record that waits, without giving away what others called it. */
export const waitingFor = ({ taxon }: Observation) =>
  (taxon ? 'Someone has named this. What do you see?' : 'Nobody has named this yet. What do you see?');

/** What an answer just did for its record. `pick` is missing when the earlier name was already in sight. */
export const justSaid = (d: Decision, pick: BlindPick | null) => {
  if (d.kind === 'pass' || !pick) return describe(d);
  const agreement = pick.existing && compare(d.taxon, pick.existing);
  const more = !agreement ? 'Yours is the first name'
    : agreement === 'same' ? 'The first name says the same'
      : agreement === 'finer' ? `You took it to ${d.taxon.rank}` : null;
  return more ? `${plainName(d.taxon)}. ${more}` : plainName(d.taxon);
};

/** What a feed moved on, one line for each thing that happened. */
export const movedLines = (m: Moved) => [
  m.same > 0 && `${plural(m.same, 'says', 'say')} the same as the first name`,
  m.finer > 0 && `${plural(m.finer, 'is', 'are')} more exact than the first name`,
  m.coarser > 0 && `${plural(m.coarser, 'is', 'are')} less exact than the first name`,
  m.different > 0 && `${plural(m.different, 'differs', 'differ')} from ${m.same > 0 ? 'it' : 'the first name'}`,
  m.unnamed > 0 && `${m.unnamed} had no name yet`,
  m.passed > 0 && `${m.passed} you could not tell`,
].filter((line) => line !== false);

/** Where the first name came from, when iNaturalist's image model offered it. */
export const suggestedTo = ({ observer, identifications }: Observation, name: Taxon) => {
  const first = identifications.find((i) => i.current && i.taxon.id === name.id);
  return first?.suggested
    ? `${first.login === observer ? 'The photographer' : 'Someone'} chose this from iNaturalist's image suggestion.` : null;
};

/** What someone else did with a name after it was sent. */
export const heard = (mine: Taxon, { kind, other }: Extract<Since, { other: Identification }>) => ({
  disagreed: `You said ${plainName(mine)}, ${other.login} says ${plainName(other.taxon)}`,
  finer: `${other.login} got closer: ${plainName(other.taxon)}`,
  agreed: `${other.login} says ${plainName(other.taxon)} too`,
})[kind];

/** Who named it, and whether they agree. Newest first. */
export const namedBy = (given: Identification[]) => {
  const [latest] = given;
  if (!latest) return 'Nobody has named it';
  if (given.length === 1) return `Named by ${latest.login}, ${day(latest.createdAt)}`;
  const names = new Set(given.map((i) => i.taxon.id)).size;
  return `${given.length} people, ${names === 1 ? 'all the same name' : `${names} different names`}`;
};

export const day = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  }).replaceAll(' ', '\u00a0');

export const megabytes = (bytes: number) =>
  bytes < 1_000_000 ? 'under 1 MB' : `${Math.round(bytes / 1_000_000)} MB`;

export const HELD: Record<HoldReason, { title: string; text: string }> = {
  gone: {
    title: 'No longer on iNaturalist',
    text: 'The person who shared this photo deleted it or made it private, so there is nothing to send your name to.',
  },
  'photos-changed': {
    title: 'The photos changed',
    text: 'Photos were added, removed or replaced after you gave your name. Look again before you send.',
  },
  'own-id-differs': {
    title: 'You have already named it',
    text: 'Your account has a name on this record. Sending this one replaces it.',
  },
  withdrawn: {
    title: 'A name was withdrawn',
    text: 'A name from you, or from another account on this phone, was withdrawn on iNaturalist. Sending this one adds a name again.',
  },
  contradicted: {
    title: 'Someone named it something else',
    text: 'Added while you were away, and it may not fit with yours.',
  },
  refined: {
    title: 'It now has a finer name',
    text: 'iNaturalist needs to know whether you think the finer name is wrong.',
  },
  far: {
    title: 'No confirmed record near here',
    text: `iNaturalist has no confirmed record of this species within ${FAR_FROM_KNOWN_KM} km of this photo. Yours may still be right, so look again before it goes.`,
  },
  rejected: {
    title: 'iNaturalist did not accept it',
    text: 'The name may no longer be in use, or the person who shared this photo may not accept names from your account.',
  },
  unreadable: {
    title: 'The app cannot read this record',
    text: 'iNaturalist sent something this version does not understand. Your name is kept here. Try again after an update.',
  },
};

const MAYBE_SENT = {
  title: 'May already be sent',
  text: 'The answer from iNaturalist never arrived. The app checks the record before it sends this again. Taking it back here does not remove it there.',
};
const EARLIER_MAYBE_SENT = {
  title: 'Your earlier choice may already be sent',
  text: 'The answer from iNaturalist never arrived. The app checks the record before it sends this one. Taking this one back does not remove the earlier one there.',
};

/** What happened in a feed so far, or null when nothing did. */
export const soFar = ({ sent, research, held }: SoFar) => [
  sent > 0 ? `${sent} sent` : null,
  research > 0 ? `${research} now research grade` : null,
  held > 0 ? `${held} to look at again` : null,
].filter(Boolean).join(', ') || null;

/** When an answer that is not sent yet goes. `undoable` is whether it is the one that can still be taken back. */
export const whenItGoes = ({ waits, online, undoable }: { waits: boolean; online: boolean; undoable: boolean }) =>
  waits ? 'Not sent yet. It waits until you press send.'
    : !online ? 'Not sent yet. It goes when you are back online.'
      : undoable ? 'Not sent yet. It goes once you name the next one or leave.' : 'Not sent yet. It goes by itself.';

/** What to say of names that need no press. */
export const goesAlone = (n: number, online: boolean) =>
  `${n} ${n === 1 ? 'name goes to iNaturalist by itself' : 'names go to iNaturalist by themselves'}${online ? '' : ' when you are back online'}`;

/** What to say when the answer from iNaturalist was lost. `sending` is whether a send is running now. */
export const lostAnswer = ({ state, cutOff, decidedAt }: DecisionRecord, sending: boolean) => {
  if (state === 'sending') return sending ? null : MAYBE_SENT;
  if (state === 'sent' || cutOff === null) return null;
  return cutOff.at < decidedAt ? EARLIER_MAYBE_SENT : MAYBE_SENT;
};

/** Why a decision was not taken. */
export const REFUSED = {
  sending: 'That one was already on its way to iNaturalist, so nothing changed. You can change it once it is sent.',
  unsaved: 'That could not be saved. Check that this phone has free space, then try again.',
};

export const STOPPED: Record<ApiErrorKind | 'unsaved', string> = {
  offline: 'iNaturalist did not answer. Everything unsent is still here.',
  auth: 'iNaturalist asked you to sign in again. Everything unsent is still here.',
  busy: 'iNaturalist is busy. Everything unsent is still here. Try again in a few minutes.',
  rejected: 'iNaturalist refused the request. Everything unsent is still here.',
  unreadable: 'iNaturalist sent something this version cannot read. Everything unsent is still here.',
  unsaved: 'This phone could not save its progress. Check that it has free space, then send again. The app checks each record first.',
};

export const couldNot: Record<ApiErrorKind | 'unsaved', string> = {
  offline: 'iNaturalist did not answer. Check your connection and try again.',
  auth: 'Your sign-in has expired. Sign in again under Settings.',
  busy: 'iNaturalist is busy. Try again in a few minutes.',
  rejected: 'iNaturalist did not accept this search. Try a different group or place.',
  unreadable: 'iNaturalist sent something this version cannot read.',
  unsaved: REFUSED.unsaved,
};
