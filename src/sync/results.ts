import type { Api } from '../api/client';
import { finishedAs, since, type Since } from '../core/since';
import type { Store } from '../db/store';

const BATCH = 20;
const READ_LASTS_MS = 3_600_000;

/** What makes a result news. Another person who gives the same name does not, and neither does a first look that finds nothing. */
const gist = (s: Since | null) => (s && 'other' in s ? `${s.kind} ${s.other.taxon.id}` : s?.kind ?? 'waiting');

let running: Promise<void> | null = null;

/**
 * Reads the latest sent names again, except those read in the last hour, and saves what became of each.
 * Only reads from iNaturalist. Throws what stopped it, and then leaves the rest for the next call.
 * A second call joins the one under way.
 * With `justSent` it reads only the names not read since they were sent, and keeps only what their name is part of:
 * iNaturalist can still answer with the record as it was before. The others are left for the next usual reading.
 */
export const readResults = (store: Store, api: Api, me: string, justSent = false): Promise<void> =>
  justSent ? (running ?? Promise.resolve()).catch(() => {}).then(() => run(store, api, me, true))
    : (running ??= run(store, api, me, false).finally(() => { running = null; }));

async function run(store: Store, api: Api, me: string, justSent: boolean) {
  const names = (await store.sentNames()).filter((n) =>
    justSent ? n.readAt === n.sentAt : n.readAt === null || Math.abs(Date.now() - n.readAt) > READ_LASTS_MS);
  for (let i = 0; i < names.length; i += BATCH) {
    const batch = names.slice(i, i + BATCH);
    const live = await api.observations(batch.map((n) => n.id));
    await store.saveResults(batch.flatMap((name): Parameters<Store['saveResults']>[0] => {
      const record = live.get(name.id);
      if (!record || record === 'unreadable') return justSent ? [] : [{ name, result: null, research: null, changed: false }];
      const result = since(record, name.login ?? me);
      if (justSent && (result.kind === 'withdrawn' || result.mine.taxon.id !== name.taxon.id)) return [];
      const research = result.kind !== 'withdrawn' && finishedAs(record, name.taxon);
      return [{ name, result, research, changed: gist(result) !== gist(name.result) }];
    }));
  }
}
