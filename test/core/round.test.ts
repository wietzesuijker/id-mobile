import type { Question } from '../../src/core/question';
import { nextOfSet, ROUND, type Asked } from '../../src/core/round';

const question = (uuid: string) => ({ observation: { uuid } }) as Question;
const set = Array.from({ length: ROUND }, (_, i) => question(`q${i}`));
const again = Object.fromEntries(set.map((q) => [q.observation.uuid, question(`again-${q.observation.uuid}`)]));

const play = (missed: string[]) => {
  const asked: Asked[] = [];
  for (let q = nextOfSet(set, again, asked); q; q = nextOfSet(set, again, asked))
    asked.push({ question: q, pick: null, matched: !missed.includes(q.observation.uuid) });
  return asked.map((a) => a.question.observation.uuid);
};

it('asks the set in order when all match', () => expect(play([])).toEqual(set.map((q) => q.observation.uuid)));

it('brings a missed species back once, two photos later, and still ends at eight', () => {
  const order = play(['q1', 'again-q1']);
  expect(order.slice(0, 6)).toEqual(['q0', 'q1', 'q2', 'q3', 'again-q1', 'q4']);
  expect(order).toHaveLength(ROUND);
  expect(new Set(order).size).toBe(ROUND);
});
