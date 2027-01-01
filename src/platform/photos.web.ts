import { photoUrl } from '../core/photo';
import type { PhotoFiles } from '../sync/download';

const PATIENCE_MS = 60_000;
const open = () => caches.open('photos');
/** Mean sizes of 30 and 40 sampled photos, used when the browser will not say how big one is. */
const TYPICAL_BYTES = { large: 290_000, medium: 99_000 };

/** An answer that may not be read can still be an error page. Only showing it tells. */
const shows = (url: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image();
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    setTimeout(() => resolve(false), PATIENCE_MS);
    image.src = url;
  });

/** public/sw.js serves these copies back to the page. */
export const photoFiles: PhotoFiles = {
  async save({ photo, size }) {
    const url = photoUrl(photo, size);
    const signal = AbortSignal.timeout(PATIENCE_MS);
    // Without no-cache, a photo already on screen would be saved as a copy that the page cannot read.
    const response = await fetch(url, { cache: 'no-cache', signal }).catch(() => fetch(url, { mode: 'no-cors', signal }));
    const unreadable = response.type === 'opaque';
    if (!unreadable && !response.ok) throw new Error(`Photo ${photo.id}: ${response.status}`);
    const bytes = unreadable ? TYPICAL_BYTES[size] : (await response.clone().blob()).size;
    const photos = await open();
    await photos.put(url, response);
    if (unreadable && !(await shows(url))) {
      await photos.delete(url);
      throw new Error(`Photo ${photo.id}: not an image`);
    }
    return { uri: url, bytes };
  },
  async remove(url) {
    await (await open()).delete(url);
  },
};

export const openPhoto = (url: string): string | null => url;
