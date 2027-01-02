import { ApiError, type Api, type ApiErrorKind } from '../api/client';
import { FAR_FROM_KNOWN_KM } from '../core/filter';
import { reconcile, type Outcome } from '../core/reconcile';
import type { Decision, Observation } from '../core/types';
import type { Store } from '../db/store';

const BATCH = 10;
/** Names are sent one by one, so on a slow connection the end of a batch would be judged against an old read. */
const READ_LASTS_MS = 60_000;

/**
 * A request the phone gave up on can still reach iNaturalist, so a name is not posted again until this has passed.
 * shortcut: goes by the phone's clock, so setting it ahead ends the wait early. Count time since start-up if that happens.
 */
export const CAN_STILL_LAND_MS = 120_000;

/** `unsure` counts the names that wait, because an earlier one for the same record may still arrive or show. */
export type SyncResult = { sent: number; held: number; unsure: number; stopped: ApiErrorKind | 'unsaved' | null };

/** So many records saved with a photo need no question, which takes a second for each name. */
const PLENTY = 10;

/** Whether iNaturalist has no confirmed record of this species near there. Never in the way: without an answer, the name goes. */
async function farFromKnown(store: Store, api: Api, decision: Decision, now: Observation | null): Promise<boolean> {
  // A finer name than a species is too often left off confirmed records for its count to say much.
  if (decision.kind === 'pass' || decision.farIsRight || decision.taxon.rankLevel !== 10 || !now?.location) return false;
  const { taxon } = decision;
  const saved = await store.nearby(now.uuid);
  if (saved && saved.radiusKm <= FAR_FROM_KNOWN_KM && saved.species.some((e) => e.taxon.id === taxon.id && e.count >= PLENTY)) return false;
  return api.confirmedNear(now.location, taxon.id, FAR_FROM_KNOWN_KM).then((n) => n === 0, () => false);
}

class OldRead extends Error {}

/** A send that nobody pressed for. `may` is asked again right before each name, because the person can go on meanwhile. */
export type Unasked = { may: (uuid: string) => boolean | Promise<boolean> };

let pressed: Promise<SyncResult> | null = null;
let unasked: Promise<SyncResult> | null = null;

/** The send under way, which outlives the screens that started it. */
export const sendUnderWay = () => pressed ?? unasked;

/**
 * Sends pending decisions. Anything that changed under the identifier is held for them.
 * Every step is saved before the next, so it can be killed anywhere and run again.
 * A second call joins the one under way, because Android can rebuild the screens in the middle of a send.
 * Except a press during a send that nobody pressed for: that one leaves names behind, so the press sends them after it.
 */
export function sync(store: Store, api: Api, me: string, without?: Unasked): Promise<SyncResult> {
  if (without) return pressed ?? (unasked ??= run(store, api, me, without).finally(() => { unasked = null; }));
  return (pressed ??= (unasked ?? Promise.resolve()).then(() => run(store, api, me)).finally(() => { pressed = null; }));
}

async function run(store: Store, api: Api, me: string, without?: Unasked): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, held: 0, unsure: 0, stopped: null };
  try {
    await store.recover();
    let pending = await store.pending();
    if (without) {
      const released: typeof pending = [];
      for (const p of pending) if (p.releaseTo === me && (await without.may(p.observation.uuid))) released.push(p);
      pending = released.filter((p) => !p.cutOff || Math.abs(Date.now() - p.cutOff.at) >= CAN_STILL_LAND_MS);
      result.unsure = released.length - pending.length;
    }
    let live = new Map<number, Observation | 'unreadable'>();
    let readAt = 0;
    let readTo = 0;
    // A clock can also be set back.
    const readIsOld = () => Math.abs(Date.now() - readAt) > READ_LASTS_MS;
    for (let i = 0; i < pending.length; i++) {
      const record = pending[i]!;
      if (i >= readTo || readIsOld()) {
        const batch = pending.slice(i, i + BATCH);
        readAt = Date.now();
        readTo = i + BATCH;
        live = await api.observations(batch.map((p) => p.observation.id));
      }
      const { observation: { id, uuid }, decision, seen, cutOff } = record;
      const found = live.get(id) ?? null;
      const now = found === 'unreadable' ? null : found;
      let outcome: Outcome = found === 'unreadable'
        // v0.1.0 did not keep whose name was cut off.
        ? { action: 'hold', reason: 'unreadable' } : reconcile(decision, seen, now, me, cutOff && (cutOff.by || me));
      const canStillLand = cutOff !== null && Math.abs(readAt - cutOff.at) < CAN_STILL_LAND_MS;
      // A read can lag behind the latest name sent from here. When it still lacks that name later, the name was deleted there.
      const lags = now !== null && seen.sent !== undefined && Math.abs(readAt - seen.sent.at) < CAN_STILL_LAND_MS
        && !now.identifications.some((i) => i.uuid === seen.sent!.uuid);
      // An earlier name can still arrive on top of this one, even when this one is already there.
      const wait = decision.kind === 'identify' && (lags || (canStillLand && outcome.action !== 'hold'
        && (outcome.action !== 'done' || cutOff.at < record.decidedAt)));
      if (outcome.action === 'send' && !wait && (await farFromKnown(store, api, decision, now))) {
        outcome = { action: 'hold', reason: 'far' };
      }
      if (without && !(await without.may(uuid))) continue;
      if (!(await store.claim(record, outcome.action === 'send' && !wait ? me : null))) continue;
      if (outcome.action === 'hold' && !wait) {
        await store.hold(uuid, outcome.reason, now, now !== null && !canStillLand);
        result.held++;
        continue;
      }
      if (wait) {
        await store.markPending(uuid, false);
        result.unsure++;
        continue;
      }
      let mine = decision.kind === 'identify' ? now?.identifications.find((i) =>
        i.current && i.login === me && i.taxon.id === decision.taxon.id) : undefined;
      let created = mine?.uuid ?? null;
      if (outcome.action === 'send') {
        let posted = false;
        try {
          const name = await api.send(uuid, decision, () => {
            // Android stops timers in the background, so the wait before this can last for hours.
            if (readIsOld()) throw new OldRead();
            posted = true;
          }, me);
          created = name?.uuid ?? null;
          mine = name?.asSent && decision.kind === 'identify' ? {
            uuid: name.uuid, login: me, taxon: decision.taxon, current: true, disagreement: decision.disagreement ?? false,
            createdAt: new Date().toISOString(), body: decision.body,
          } : undefined;
        } catch (e) {
          if (e instanceof OldRead) {
            await store.markPending(uuid, false);
            i--;
            continue;
          }
          if (posted && e instanceof ApiError && e.kind === 'rejected') {
            await store.hold(uuid, 'rejected', now, !canStillLand, e.message);
            result.held++;
            continue;
          }
          // Only an answer below 500 proves that it did not land, except 408, where the server stopped waiting.
          const refused = e instanceof ApiError && e.status > 0 && e.status < 500 && e.status !== 408;
          await store.markPending(uuid, posted && !refused);
          throw e;
        }
      }
      // Only this name is added. Any other since the download is still unseen, if they change their mind.
      // Passing a record says nothing about an earlier name for it.
      await store.markSent(uuid, mine ?? null, decision.kind === 'identify', created);
      result.sent++;
    }
  } catch (e) {
    result.stopped = e instanceof ApiError ? e.kind : 'unsaved';
  }
  return result;
}
