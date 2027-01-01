import { Directory, File, Paths } from 'expo-file-system';
import { photoUrl } from '../core/photo';
import type { PhotoFiles } from '../sync/download';

const folder = new Directory(Paths.document, 'photos');

// Names, not full paths, are stored: iOS moves the app's folder on every update.
export const photoFiles: PhotoFiles = {
  async save({ photo, size }) {
    folder.create({ intermediates: true, idempotent: true });
    const name = size === 'large' ? `${photo.id}.jpg` : `${photo.id}-${size}.jpg`;
    const file = await File.downloadFileAsync(photoUrl(photo, size), new File(folder, name), { idempotent: true });
    return { uri: name, bytes: file.size ?? 0 };
  },
  async remove(name) {
    const file = new File(folder, name);
    if (file.exists) file.delete();
  },
};

export const openPhoto = (name: string): string | null => {
  const file = new File(folder, name);
  return file.exists ? file.uri : null;
};
