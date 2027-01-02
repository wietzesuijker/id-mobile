import type { ChecklistEntry, Observation, Taxon } from './types';

/** One practice question: a settled record, the species it shows, and the names to pick from, `species` among them. */
export type Question = { observation: Observation; species: Taxon; choices: ChecklistEntry[] };
