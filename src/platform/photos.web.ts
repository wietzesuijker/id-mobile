import { photoUrl } from '../core/photo';
import type { PhotoFiles } from '../sync/download';

const open = () => caches.open('photos');
/** Mean size of 30 sampled photos, used when the browser will not say how big one is. */
const TYPICAL_BYTES = 290_000;

/** public/sw.js serves these copies back to the page. */
export const photoFiles: PhotoFiles = {
  async save(photo) {
    const url = photoUrl(photo, 'large');
    const response = await fetch(url).catch(() => fetch(url, { mode: 'no-cors' }));
    const unreadable = response.type === 'opaque';
    if (!unreadable && !response.ok) throw new Error(`Photo ${photo.id}: ${response.status}`);
    const bytes = unreadable ? TYPICAL_BYTES : (await response.clone().blob()).size;
    await (await open()).put(url, response);
    return { uri: url, bytes };
  },
  async remove(url) {
    await (await open()).delete(url);
  },
};

export const openPhoto = (url: string): string | null => url;
