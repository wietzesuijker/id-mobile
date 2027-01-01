import { ApiError, type Api, type ApiErrorKind } from '../api/client';
import { reconcile } from '../core/reconcile';
import type { Store } from '../db/store';

/** Small, because each batch is judged against one read of the live records. */
const BATCH = 10;

export type SyncResult = { sent: number; held: number; stopped: ApiErrorKind | null };

/**
 * Sends pending decisions. Anything that changed under the identifier is held for them.
 * Every step is saved before the next, so it can be killed anywhere and run again.
 */
export async function sync(store: Store, api: Api, me: string): Promise<SyncResult> {
  const result: SyncResult = { sent: 0, held: 0, stopped: null };
  await store.recover();
  const pending = await store.pending();

  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    try {
      const live = await api.observations(batch.map((p) => p.observation.id));
      for (const record of batch) {
        const { observation: { id, uuid }, decision, seen } = record;
        if (!(await store.claim(record))) continue;
        const now = live.get(id) ?? null;
        if (now === 'unreadable') {
          await store.hold(uuid, 'unreadable', null);
          result.held++;
          continue;
        }
        const outcome = reconcile(decision, seen, now, me);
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
            await store.markPending(uuid);
            throw e;
          }
        }
        await store.markSent(uuid);
        result.sent++;
      }
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      result.stopped = e.kind;
      return result;
    }
  }
  return result;
}
