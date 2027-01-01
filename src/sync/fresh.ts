import type { Api } from '../api/client';
import type { Observation } from '../core/types';
import type { Store } from '../db/store';

const PER_REQUEST = 200;
/** A feed read less than this long ago is not read again. */
export const FRESH_MS = 600_000;

const reading = new Set<string>();

/**
 * Reads the records of a naming feed that wait for an answer again. What changed on them is saved, and those that
 * are gone or need no name any more leave the feed, except the one on the screen. Returns whether it read them.
 * Throws what stopped it, and then nothing has changed.
 */
export async function readAgain(store: Store, api: Api, packId: string, onScreen: () => string): Promise<boolean> {
  if (reading.has(packId)) return false;
  reading.add(packId);
  try {
    const [pack] = await store.packs(packId);
    if (!pack || pack.kind === 'practice' || Math.abs(Date.now() - pack.readAt) < FRESH_MS) return false;
    const waiting = await store.unanswered(packId);
    const live: Awaited<ReturnType<Api['observations']>> = new Map();
    for (let i = 0; i < waiting.length; i += PER_REQUEST)
      (await api.observations(waiting.slice(i, i + PER_REQUEST).map((o) => o.id))).forEach((o, id) => live.set(id, o));
    const kept: Observation[] = [];
    const done: string[] = [];
    for (const { id, uuid } of waiting) {
      const now = live.get(id);
      if (now === 'unreadable') continue;
      if (now?.grade === 'needs_id' && now.photos.length > 0) kept.push(now);
      else if (uuid !== onScreen()) done.push(uuid);
    }
    await store.freshen(packId, kept, done);
    return true;
  } finally {
    reading.delete(packId);
  }
}
