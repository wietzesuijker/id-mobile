import type { Photo, PhotoSize } from './types';

export const photoUrl = (photo: Photo, size: PhotoSize) => photo.template.replace('{size}', size);
