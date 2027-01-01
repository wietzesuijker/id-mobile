import { ApiError, type Api, type ApiErrorKind } from '../api/client';
import { reconcile } from '../core/reconcile';
import type { Observation } from '../core/types';
import type { Store } from '../db/store';

const BATCH = 10;
/** Names are sent one by one, so on a slow connection the end of a batch would be judged against an old read. */
const READ_LASTS_MS = 60_000;

export type SyncResult = { sent: number; held: number; stopped: ApiErrorKind | 'unsaved' | null };

let running: Promise<SyncResult> | null = null;

/**
 * Sends pending decisions. Anything that changed under the identifier is held for them.
 * Every step is saved before the next, so it can be killed anywhere and run again.
 * A second call joins the one under way, because Android can rebuild the screens in the middle of a send.
 */
export const sync = (store: Store, api: Api, me: string): Promise<SyncResult> =>
  (running ??= run(store, api, me).finally(() => { running = null; }));

async function run(store: Store, api: Api, me: string): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, held: 0, stopped: null };
  try {
    await store.recover();
    const pending = await store.pending();
    let live = new Map<number, Observation | 'unreadable'>();
    let readAt = 0;
    let readTo = 0;
    for (const [i, record] of pending.entries()) {
      if (i >= readTo || Date.now() - readAt > READ_LASTS_MS) {
        const batch = pending.slice(i, i + BATCH);
        readAt = Date.now();
        readTo = i + BATCH;
        live = await api.observations(batch.map((p) => p.observation.id));
      }
      const { observation: { id, uuid }, decision, seen, maybeSent } = record;
      if (!(await store.claim(record))) continue;
      const now = live.get(id) ?? null;
      if (now === 'unreadable') {
        await store.hold(uuid, 'unreadable', null);
        result.held++;
        continue;
      }
      const outcome = reconcile(decision, seen, now, me, maybeSent);
      if (outcome.action === 'hold') {
        await store.hold(uuid, outcome.reason, now);
        result.held++;
        continue;
      }
      if (outcome.action === 'send') {
        try {
          await api.send(uuid, decision);
        } catch (e) {
          if (e instanceof ApiError && e.kind === 'rejected') {
            await store.hold(uuid, 'rejected', now, e.message);
            result.held++;
            continue;
          }
          // Only an answer below 500 proves that it did not land.
          await store.markPending(uuid, !(e instanceof ApiError && e.status > 0 && e.status < 500));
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
