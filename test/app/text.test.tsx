import { pick } from '../../src/text';
import { en } from '../../src/text/en';
import { es } from '../../src/text/es';

const TAKES_A_LEVEL = ['.name.onlySure', '.name.maybe', '.name.no'];

/** Every text of a catalogue with its path. Functions are called with n in each place a value goes. */
function said(part: unknown, n: number, path = ''): [path: string, words: string][] {
  if (typeof part === 'function')
    return said(part(...Array(part.length).fill(n).with(0, TAKES_A_LEVEL.includes(path) ? { rank: 'genus' } : n)), n, path);
  // A part before or after a name may be empty, both may not.
  if (Array.isArray(part)) return [[path, part.join('')]];
  if (part && typeof part === 'object') return Object.entries(part).flatMap(([key, at]) => said(at, n, `${path}.${key}`));
  return [[path, String(part)]];
}

describe.each(Object.entries({ en, es }))('the %s catalogue', (_, catalogue) => {
  test.each([0, 1, 2])('says something everywhere for %d', (n) => {
    const all = said(catalogue, n);
    expect(all.length).toBeGreaterThan(300);
    expect(all.filter(([, words]) => !words.trim() || /undefined|NaN|\[object/.test(words))).toEqual([]);
  });
});

test('the app speaks the first language of the phone that it has, else English', () => {
  expect(pick(['es-MX', 'en-US'])).toBe('es');
  expect(pick(['de-DE'])).toBe('en');
  expect(pick(['de-DE', 'es-ES', 'en-GB'])).toBe('es');
  expect(pick([])).toBe('en');
});

test('a Spanish group is named with the article of its rank', () => {
  const only = (level: Parameters<typeof es.name.onlySure>[0]) => es.name.onlySure(level)[0];
  expect(only('species')).toBe('Solo sé que es ');
  expect(only({ rank: 'genus' })).toBe('Solo sé que es del género ');
  expect(only({ rank: 'family' })).toBe('Solo sé que es de la familia ');
});
