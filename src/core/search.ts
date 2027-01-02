/** Lowercase, unaccented words, each preceded by a space so a prefix match is `LIKE '% word%'`. */
export const searchable = (...parts: (string | null)[]) =>
  parts
    .filter((p) => p !== null)
    .map((p) => ` ${p.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}`)
    .join('')
    .replace(/[^\p{L}\p{N}]+/gu, ' ');

export const searchWords = (query: string) =>
  searchable(query).split(' ').filter(Boolean).slice(0, 6);

/** Chinese, Japanese, Korean and Thai names run words together, so there a word can start anywhere. */
const RUN_TOGETHER = /[\u0e00-\u0e7f\u1100-\u11ff\u3040-\u30ff\u3400-\u9fff]/;
export const searchPattern = (word: string) => (RUN_TOGETHER.test(word) ? `%${word}%` : `% ${word}%`);
