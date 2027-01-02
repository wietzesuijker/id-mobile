import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGES, type Language } from '../../src/core/language';
import { starterColours, starterFocus, starterIn, starterPhotos } from '../../src/starter';
import { memoryStore } from './helpers';

const { taxa: starterTaxa, questions: starterQuestions, again: starterAgain } = starterIn('en');
const again = starterQuestions.map((q) => starterAgain[q.observation.uuid]!);
const all = [...starterQuestions, ...again];
const photos = all.flatMap((q) => [...q.observation.photos, ...q.choices.map((c) => c.photo!)]);

test('the round has eight questions, with two choices at first and four later', () => {
  expect(starterQuestions.map((q) => q.choices.length)).toEqual([2, 2, 2, 2, 4, 4, 4, 4]);
});

test.each(all.map((q) => [q.observation.id, q] as const))('the right species is once among the choices of %i', (_, q) => {
  const ids = q.choices.map((c) => c.taxon.id);
  expect(ids.filter((id) => id === q.species.id)).toHaveLength(1);
  expect(new Set(ids).size).toBe(ids.length);
});

test('a miss brings another record and photo of the same species', () => {
  starterQuestions.forEach((q, i) => {
    expect(again[i]!.species).toEqual(q.species);
    const shown = [q, again[i]!].flatMap((x) => x.observation.photos.map((p) => p.id));
    expect(shown).toHaveLength(2);
    expect(new Set([...shown, ...q.choices.map((c) => c.photo!.id)]).size).toBe(2 + q.choices.length);
    expect(again[i]!.observation.uuid).not.toBe(q.observation.uuid);
  });
});

test('every photo is bundled, has a colour and is free to use', () => {
  for (const { id, attribution } of photos) {
    expect(existsSync(join(__dirname, `../../assets/starter/${id}.webp`))).toBe(true);
    expect(starterPhotos[id]).toBeDefined();
    expect(starterColours[id]).toMatch(/^#[0-9a-f]{6}$/);
    expect(attribution).toMatch(/no rights reserved|\(CC BY\)$/);
  }
});

test('every photo to compare says which part of it to keep', () => {
  const compared = all.flatMap((q) => q.choices.map((c) => c.photo!.id));
  expect(new Set(Object.keys(starterFocus).map(Number))).toEqual(new Set(compared));
});

test('only the right pick matches, and the answer counts for a family', async () => {
  for (const q of all) {
    for (const { taxon } of q.choices) {
      const store = await memoryStore();
      await store.saveTaxa(starterTaxa);
      const right = taxon.id === q.species.id;
      expect(await store.practise(q.observation, taxon, q.choices.length)).toEqual({ matched: right, species: q.species });
      expect(await store.practiceAnswers()).toEqual([expect.objectContaining({ matched: right, family: expect.any(Number) })]);
    }
  }
});

test('the round has its names in every language, and English ones where a language has none', () => {
  const names = (language: Language) => starterIn(language).questions.flatMap((q) => q.choices.map((c) => c.taxon.common));
  expect(names('en')).toContain('Plains Zebra');
  expect(names('nl')).toContain('Steppezebra');
  expect(names('af')).toContain('Razorbill');
  for (const language of Object.keys(LANGUAGES) as Language[]) expect(names(language)).not.toContain(null);
  const groups = (language: Language) => starterIn(language).taxa.map((t) => t.common);
  expect(groups('de')).toContain('Vögel');
  expect(groups('de')).not.toContain('Birds');
  expect(starterIn('de').taxa.every((t) => t.language === 'de')).toBe(true);
  expect(starterIn('en').taxa.every((t) => t.language === undefined)).toBe(true);
  // A screen reader needs the language that a name is really in.
  const choices = starterIn('af').questions.flatMap((q) => q.choices.map((c) => c.taxon));
  expect(choices.find((t) => t.common === 'Razorbill')!.language).toBe('en');
  expect(choices.filter((t) => t.language === 'af').length).toBeGreaterThan(0);
});
