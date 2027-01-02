import { pick } from '../../src/text';
import { en } from '../../src/text/en';
import { es } from '../../src/text/es';
import { fr } from '../../src/text/fr';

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

describe.each(Object.entries({ en, es, fr }))('the %s catalogue', (_, catalogue) => {
  test.each([0, 1, 2])('says something everywhere for %d', (n) => {
    const all = said(catalogue, n);
    expect(all.length).toBeGreaterThan(300);
    expect(all.filter(([, words]) => !words.trim() || /undefined|NaN|\[object/.test(words))).toEqual([]);
  });
});

test('the app speaks the first language of the phone that it has, else English', () => {
  expect(pick(['es-MX', 'en-US'])).toBe('es');
  expect(pick(['fr-CA', 'en-CA'])).toBe('fr');
  expect(pick(['de-DE'])).toBe('en');
  expect(pick(['de-DE', 'es-ES', 'en-GB'])).toBe('es');
  expect(pick([])).toBe('en');
});

test.each([
  { language: 'Spanish', catalogue: es, said: ['Solo sé que es ', 'Solo sé que es del género ', 'Solo sé que es de la familia ', 'Solo sé que es del orden '] },
  { language: 'French', catalogue: fr, said: ['', 'le genre ', 'la famille ', 'l’ordre '].map((group) => `Ma seule certitude\u00a0: ${group}`) },
])('a $language group is named with the article of its rank', ({ catalogue, said }) => {
  const levels = ['species', { rank: 'genus' }, { rank: 'family' }, { rank: 'order' }] as const;
  expect(levels.map((level) => catalogue.name.onlySure(level)[0])).toEqual(said);
});

test('French counts 0 as one, and never breaks a line before its punctuation', () => {
  expect([0, 1, 2].map(fr.home.ready)).toEqual(['0 nom prêt à envoyer', '1 nom prêt à envoyer', '2 noms prêts à envoyer']);
  expect(said(fr, 2).filter(([, words]) => /[^\u00a0][:;?!»]|«[^\u00a0]/.test(words))).toEqual([]);
});
