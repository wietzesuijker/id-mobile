import type { Api } from '../api/client';
import type { PackFilter } from '../core/filter';
import type { Photo } from '../core/types';
import type { Store } from '../db/store';

const PARALLEL_PHOTOS = 4;
const TAXA_PER_REQUEST = 200;

export type PhotoFiles = {
  save(photo: Photo): Promise<{ uri: string; bytes: number }>;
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

/** Fetches whatever a pack still lacks. Call it again to resume. Returns how many photos failed. */
export async function fillPack(
  store: Store, api: Api, files: PhotoFiles, packId: string,
): Promise<number> {
  const pack = (await store.packs()).find((q) => q.id === packId);
  if (!pack) return 0;

  const names = async () => {
    if (pack.namesReady) return;
    await store.saveChecklist(packId, await api.checklist(pack.filter));
    const unknown = await store.unknownAncestors(packId);
    for (let i = 0; i < unknown.length; i += TAXA_PER_REQUEST)
      await store.saveTaxa(await api.taxa(unknown.slice(i, i + TAXA_PER_REQUEST)));
    await store.namesReady(packId);
  };

  let failed = 0;
  const photos = async () => {
    const missing = await store.missingPhotos(packId);
    const worker = async () => {
      for (let photo = missing.shift(); photo; photo = missing.shift()) {
        try {
          const { uri, bytes } = await files.save(photo);
          await store.savePhoto(photo.id, uri, bytes);
        } catch {
          failed++;
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL_PHOTOS }, worker));
  };

  // Both run to the end even if one fails, so nothing is still writing once the pack is released.
  const [named] = await Promise.allSettled([names(), photos()]);
  if (named.status === 'rejected') throw named.reason;
  return failed;
}

export async function removePack(store: Store, files: PhotoFiles, packId: string) {
  const orphans = await store.removePack(packId);
  await Promise.allSettled(orphans.map((o) => files.remove(o.uri)));
  await store.forgetPhotos(orphans.map((o) => o.id));
}
