/** Lowercase, unaccented words, each preceded by a space so a prefix match is `LIKE '% word%'`. */
export const searchable = (...parts: (string | null)[]) =>
  parts
    .filter((p) => p !== null)
    .map((p) => ` ${p.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}`)
    .join('')
    .replace(/[^\p{L}\p{N}]+/gu, ' ');

export const searchWords = (query: string) =>
  searchable(query).split(' ').filter(Boolean).slice(0, 6);
