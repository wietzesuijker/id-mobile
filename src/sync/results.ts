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
 */
export const readResults = (store: Store, api: Api, me: string): Promise<void> =>
  (running ??= run(store, api, me).finally(() => { running = null; }));

async function run(store: Store, api: Api, me: string) {
  const names = (await store.sentNames())
    .filter((n) => n.readAt === null || Math.abs(Date.now() - n.readAt) > READ_LASTS_MS);
  for (let i = 0; i < names.length; i += BATCH) {
    const batch = names.slice(i, i + BATCH);
    const live = await api.observations(batch.map((n) => n.id));
    await store.saveResults(batch.map((name) => {
      const record = live.get(name.id);
      if (!record || record === 'unreadable') return { name, result: null, research: null, changed: false };
      const result = since(record, name.login ?? me);
      const research = result.kind !== 'withdrawn' && finishedAs(record, name.taxon);
      return { name, result, research, changed: gist(result) !== gist(name.result) };
    }));
  }
}
