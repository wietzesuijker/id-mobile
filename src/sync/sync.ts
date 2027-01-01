import { ApiError, type Api, type ApiErrorKind } from '../api/client';
import { reconcile, type Outcome } from '../core/reconcile';
import type { Observation } from '../core/types';
import type { Store } from '../db/store';

const BATCH = 10;
/** Names are sent one by one, so on a slow connection the end of a batch would be judged against an old read. */
const READ_LASTS_MS = 60_000;

/**
 * A request the phone gave up on can still reach iNaturalist, so a name is not posted again until this has passed.
 * shortcut: goes by the phone's clock, so setting it ahead ends the wait early. Count time since start-up if that happens.
 */
const CAN_STILL_LAND_MS = 120_000;

/** `unsure` counts the names cut off so recently that they may yet arrive. */
export type SyncResult = { sent: number; held: number; unsure: number; stopped: ApiErrorKind | 'unsaved' | null };

class OldRead extends Error {}

let running: Promise<SyncResult> | null = null;

/** The send under way, which outlives the screens that started it. */
export const sendUnderWay = () => running;

/**
 * Sends pending decisions. Anything that changed under the identifier is held for them.
 * Every step is saved before the next, so it can be killed anywhere and run again.
 * A second call joins the one under way, because Android can rebuild the screens in the middle of a send.
 */
export const sync = (store: Store, api: Api, me: string): Promise<SyncResult> =>
  (running ??= run(store, api, me).finally(() => { running = null; }));

async function run(store: Store, api: Api, me: string): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, held: 0, unsure: 0, stopped: null };
  try {
    await store.recover();
    const pending = await store.pending();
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
      const outcome: Outcome = found === 'unreadable'
        // v0.1.0 did not keep whose name was cut off.
        ? { action: 'hold', reason: 'unreadable' } : reconcile(decision, seen, now, me, cutOff && (cutOff.by || me));
      const canStillLand = cutOff !== null && Math.abs(readAt - cutOff.at) < CAN_STILL_LAND_MS;
      // An earlier name can still arrive on top of this one, even when this one is already there.
      const wait = canStillLand && decision.kind === 'identify' && outcome.action !== 'hold'
        && (outcome.action !== 'done' || cutOff.at < record.decidedAt);
      if (!(await store.claim(record, outcome.action === 'send' && !wait ? me : null))) continue;
      if (outcome.action === 'hold') {
        await store.hold(uuid, outcome.reason, now, now !== null && !canStillLand);
        result.held++;
        continue;
      }
      if (wait) {
        await store.markPending(uuid, false);
        result.unsure++;
        continue;
      }
      if (outcome.action === 'send') {
        let posted = false;
        try {
          await api.send(uuid, decision, () => {
            // Android stops timers in the background, so the wait before this can last for hours.
            if (readIsOld()) throw new OldRead();
            posted = true;
          });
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
      // Passing a record says nothing about an earlier name for it.
      await store.markSent(uuid, decision.kind === 'identify');
      result.sent++;
    }
  } catch (e) {
    result.stopped = e instanceof ApiError ? e.kind : 'unsaved';
  }
  return result;
}
