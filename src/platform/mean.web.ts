/** The mean colour of a picture, or null when its server does not let a page read the pixels. */
export async function meanColour(uri: string): Promise<string | null> {
  // Chrome keeps the copy an image loaded, and a page may not read that one. Asking the server again makes it readable.
  const response = await fetch(uri, { cache: 'no-cache' });
  if (response.type === 'opaque' || !response.ok) return null;
  const picture = await createImageBitmap(await response.blob(), { resizeWidth: 1, resizeHeight: 1, resizeQuality: 'high' });
  const context = new OffscreenCanvas(1, 1).getContext('2d')!;
  context.drawImage(picture, 0, 0);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v!.toString(16).padStart(2, '0')).join('')}`;
}
