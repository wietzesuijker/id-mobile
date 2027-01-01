import { ApiError, type Api, type ApiErrorKind } from '../api/client';
import { reconcile } from '../core/reconcile';
import type { Observation } from '../core/types';
import type { Store } from '../db/store';

const BATCH = 10;
/** Names are sent one by one, so on a slow connection the end of a batch would be judged against an old read. */
const READ_LASTS_MS = 60_000;

/** A request the phone gave up on can still reach iNaturalist, so a name is not posted again until this has passed. */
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
    const readIsOld = () => Date.now() - readAt > READ_LASTS_MS;
    for (let i = 0; i < pending.length; i++) {
      const record = pending[i]!;
      if (i >= readTo || readIsOld()) {
        const batch = pending.slice(i, i + BATCH);
        readAt = Date.now();
        readTo = i + BATCH;
        live = await api.observations(batch.map((p) => p.observation.id));
      }
      const { observation: { id, uuid }, decision, seen, cutOffAt } = record;
      if (!(await store.claim(record))) continue;
      const now = live.get(id) ?? null;
      if (now === 'unreadable') {
        await store.hold(uuid, 'unreadable', null);
        result.held++;
        continue;
      }
      const outcome = reconcile(decision, seen, now, me, cutOffAt !== null);
      if (outcome.action === 'hold') {
        await store.hold(uuid, outcome.reason, now);
        result.held++;
        continue;
      }
      if (outcome.action === 'send') {
        if (cutOffAt !== null && decision.kind === 'identify' && Math.abs(Date.now() - cutOffAt) < CAN_STILL_LAND_MS) {
          await store.markPending(uuid, false);
          result.unsure++;
          continue;
        }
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
            await store.hold(uuid, 'rejected', now, e.message);
            result.held++;
            continue;
          }
          // Only an answer below 500 proves that it did not land.
          await store.markPending(uuid, posted && !(e instanceof ApiError && e.status > 0 && e.status < 500));
          throw e;
        }
      }
      await store.markSent(uuid);
      result.sent++;
    }
  } catch (e) {
    result.stopped = e instanceof ApiError ? e.kind : 'unsaved';
  }
  return result;
}
