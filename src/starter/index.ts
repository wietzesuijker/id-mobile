import type { Question } from '../core/question';
import type { ChecklistEntry, Observation, Photo, Taxon } from '../core/types';
import data from './data.json';

export { starterFocus } from './focus';
export { starterPhotos } from './photos';

type Set = { species: number; first: Observation; again: Observation; choices: { id: number; photo: Photo }[] };
const sets = data.sets as Set[];

/** The choices and everything above them. The app keeps these, so that `practise` finds the species and the family. */
export const starterTaxa: Taxon[] = data.taxa;
/** The mean colour of each photo, as #rrggbb. */
export const starterColours: Record<number, string> = data.colours;

const taxa = new Map(starterTaxa.map((t) => [t.id, t]));
const ask = (set: Set, observation: Observation): Question => {
  const choices = set.choices.map(({ id, photo }): ChecklistEntry => ({ taxon: taxa.get(id)!, count: 0, photo }));
  return { observation, species: taxa.get(set.species)!, choices };
};

export const starterQuestions: Question[] = sets.map((set) => ask(set, set.first));
/** What to ask after a miss: another record of the same species, by the uuid of the first. */
export const starterAgain: Record<string, Question> = Object.fromEntries(sets.map((set) => [set.first.uuid, ask(set, set.again)]));

export const starterRecord = (uuid: string): Observation | undefined =>
  sets.flatMap((s) => [s.first, s.again]).find((o) => o.uuid === uuid);
