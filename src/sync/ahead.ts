import type { Pack, Store } from '../db/store';
import type { PhotoFiles } from './download';

/** What decides how many photos to save ahead. `chosen` is the setting: 'all', 'few', or anything else for automatic. */
export type Signal = { chosen: string | null; cellular: boolean; saveData: boolean; slow: boolean };

export const FEW = 5;
const SLOW_MS = 5_000;
const SLOW_PHOTOS = 4;

/** Of how many records ahead the photos are saved. Undefined is all of them. */
export const ahead = ({ chosen, cellular, saveData, slow }: Signal): number | undefined =>
  chosen !== 'all' && (chosen === 'few' || cellular || saveData || slow) ? FEW : undefined;

/** Whether a connection that took this long for its latest large photos is slow. One quick photo is enough to say no. */
export const isSlow = (took: readonly number[]) =>
  took.length >= SLOW_PHOTOS && took.slice(-SLOW_PHOTOS).every((ms) => ms > SLOW_MS);

const took: number[] = [];
export const slowNow = () => isSlow(took);

/** The same files, with a note of how long each large photo takes. A quick failure tells nothing about the speed. */
export const timed = (files: PhotoFiles): PhotoFiles => ({
  ...files,
  async save(wanted) {
    const start = Date.now();
    let saved = false;
    try {
      const file = await files.save(wanted);
      saved = true;
      return file;
    } finally {
      const ms = Date.now() - start;
      if (wanted.size === 'large' && (saved || ms > SLOW_MS)) took.splice(0, took.length, ...took.slice(1 - SLOW_PHOTOS), ms);
    }
  },
});

/** Whether the last record within reach still lacks photos, as it does when an answer moved the feed on. */
export async function cameWithinReach(store: Store, pack: Pack, reach: number | undefined): Promise<boolean> {
  if (reach === undefined || pack.filter.trip) return false;
  const [all, before] = await Promise.all([store.missingPhotos(pack.id, reach), store.missingPhotos(pack.id, reach - 1)]);
  return all.length > before.length;
}
