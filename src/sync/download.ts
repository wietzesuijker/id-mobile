import type { Api } from '../api/client';
import type { PackFilter } from '../core/filter';
import type { Store, WantedPhoto } from '../db/store';

const PARALLEL_PHOTOS = 4;
const TAXA_PER_REQUEST = 200;
/** How many species get a photo to compare with. In a sample these were 70% of what the 500 commonest add up to. */
const REFERENCES = 200;

export type PhotoFiles = {
  save(wanted: WantedPhoto): Promise<{ uri: string; bytes: number }>;
  remove(uri: string): Promise<void>;
};

export async function createPack(
  store: Store, api: Api,
  pack: { id: string; label: string; filter: PackFilter; size: number; blind: boolean },
  signedIn: boolean,
): Promise<number> {
  const observations = await api.pack(pack.filter, pack.size, signedIn);
  if (observations.length > 0) await store.addPack(pack, observations);
  return observations.length;
}

let turn: Promise<unknown> = Promise.resolve();

/**
 * Fetches whatever a pack still lacks. Call it again to resume. Returns how many photos failed.
 * One pack at a time, because two packs can want the same photo and would write the same file.
 */
export function fillPack(store: Store, api: Api, files: PhotoFiles, packId: string): Promise<number> {
  const filled = turn.then(() => fill(store, api, files, packId));
  turn = filled.catch(() => {});
  return filled;
}

async function fill(
  store: Store, api: Api, files: PhotoFiles, packId: string,
): Promise<number> {
  const [pack] = await store.packs(packId);
  if (!pack) return 0;

  const names = async () => {
    if (pack.namesReady) return;
    const checklist = await api.checklist(pack.filter);
    await store.saveChecklist(packId, checklist.map((e, i) => (i < REFERENCES ? e : { ...e, photo: null })));
    const unknown = await store.unknownAncestors();
    for (let i = 0; i < unknown.length; i += TAXA_PER_REQUEST)
      await store.saveTaxa(await api.taxa(unknown.slice(i, i + TAXA_PER_REQUEST)));
    await store.namesReady(packId);
  };

  const photos = async () => {
    let failed = 0;
    const missing = await store.missingPhotos(packId);
    const worker = async () => {
      for (let next = missing.shift(); next; next = missing.shift()) {
        try {
          const { uri, bytes } = await files.save(next);
          await store.savePhoto(next.photo.id, next.size, uri, bytes);
        } catch {
          failed++;
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_PHOTOS }, worker));
    return failed;
  };

  // Both run to the end even if one fails, so nothing is still writing once the pack is released.
  const [named] = await Promise.allSettled([names(), photos()]);
  if (named.status === 'rejected') throw named.reason;
  // The names bring photos to compare with. This also tries the ones that just failed once more.
  return photos();
}

export async function removePack(store: Store, files: PhotoFiles, packId: string) {
  const orphans = await store.removePack(packId);
  // First forgotten, then deleted, so the store never counts on a file that is gone.
  await store.forgetPhotos(orphans);
  await Promise.allSettled(orphans.map((uri) => files.remove(uri)));
}
