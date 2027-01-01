import type { Photo, PhotoSize } from './types';

export const photoUrl = (photo: Photo, size: PhotoSize) => photo.template.replace('{size}', size);

/** Who took a photo and its licence, as short as a line under it allows: "© Ana Silva, CC BY-NC". */
export const credit = ({ attribution }: Photo) =>
  attribution.replace(/^\(c\)/, '©').replace(/, uploaded by .*$/, '').replace(/some rights reserved \((.+)\)/, '$1').replace(/^no rights/, 'No rights');
