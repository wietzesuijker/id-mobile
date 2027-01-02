import type { Language } from '../core/language';
import type { Question } from '../core/question';
import type { ChecklistEntry, Observation, Photo, Taxon } from '../core/types';
import data from './data.json';
import names from './names.json';

export { starterFocus } from './focus';
export { starterPhotos } from './photos';

type Set = { species: number; first: Observation; again: Observation; choices: { id: number; photo: Photo }[] };
const sets = data.sets as Set[];
const chosen = new Set(sets.flatMap((s) => s.choices.map((c) => c.id)));

/** The mean colour of each photo, as #rrggbb. */
export const starterColours: Record<number, string> = data.colours;

type Starter = {
  /** The choices and everything above them. The app keeps these, so that `practise` finds the species and the family. */
  taxa: Taxon[];
  questions: Question[];
  /** What to ask after a miss: another record of the same species, by the uuid of the first. */
  again: Record<string, Question>;
};

/** The set with names in a language. A choice without one keeps its English name, because nobody starts out with the scientific ones. */
export function starterIn(language: Language): Starter {
  const translated: Record<string, string> | null = language === 'en' ? null : names[language];
  const common = (t: Taxon) => (translated ? translated[t.id] ?? (chosen.has(t.id) ? t.common : null) : t.common);
  const taxa = new Map(data.taxa.map((t): [number, Taxon] => [t.id, { ...t, common: common(t), ...(translated && { language }) }]));
  // Only here does a name left in English say so: in `taxa` that would have the app ask iNaturalist for it again.
  const shown = (id: number): Taxon => ({ ...taxa.get(id)!, ...(translated && !translated[id] && { language: 'en' }) });
  const ask = (set: Set, observation: Observation): Question => {
    const choices = set.choices.map(({ id, photo }): ChecklistEntry => ({ taxon: shown(id), count: 0, photo }));
    return { observation, species: shown(set.species), choices };
  };
  return {
    taxa: [...taxa.values()],
    questions: sets.map((set) => ask(set, set.first)),
    again: Object.fromEntries(sets.map((set) => [set.first.uuid, ask(set, set.again)])),
  };
}

export const starterRecord = (uuid: string): Observation | undefined =>
  sets.flatMap((s) => [s.first, s.again]).find((o) => o.uuid === uuid);
