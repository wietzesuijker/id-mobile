import { Image } from 'expo-image';

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';

/** The mean colour of a picture. Four digits in a blurhash hold it, and the phone makes one from a small copy. */
export async function meanColour(uri: string): Promise<string | null> {
  const hash = await Image.generateBlurhashAsync(uri, [1, 1]);
  const mean = hash && [...hash.slice(2, 6)].reduce((n, c) => n * 83 + DIGITS.indexOf(c), 0);
  return mean ? `#${mean.toString(16).padStart(6, '0')}` : null;
}
