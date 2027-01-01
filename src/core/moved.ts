import { compare } from './compare';
import type { Decision, Observation, Taxon } from './types';

/** One answered record, with the name it already had when the person answered. */
export type Answered = { observation: Pick<Observation, 'licence'>; decision: Decision; first: Taxon | null };

export type Moved = {
  same: number; finer: number; coarser: number; different: number;
  /** Named by this person first. */
  unnamed: number;
  passed: number;
  /** Two people reached the same species, under a licence that GBIF takes. */
  gbif: number;
};

const GBIF = ['cc0', 'cc-by', 'cc-by-nc'];
const SPECIES = 10;

/** What the answers did for the records of a feed. */
export function moved(answers: Answered[]): Moved {
  const sum: Moved = { same: 0, finer: 0, coarser: 0, different: 0, unnamed: 0, passed: 0, gbif: 0 };
  for (const { observation, decision, first } of answers) {
    if (decision.kind === 'pass') sum.passed++;
    else if (!first) sum.unnamed++;
    else {
      const agreement = compare(decision.taxon, first);
      sum[agreement]++;
      if (agreement === 'same' && first.rankLevel <= SPECIES && GBIF.includes(observation.licence ?? '')) sum.gbif++;
    }
  }
  return sum;
}
