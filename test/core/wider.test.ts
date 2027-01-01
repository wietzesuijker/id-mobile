import { wider } from '../../src/ui/wider';
import { germanica, insects, taxon, vespidae, vespula, vulgaris } from './fixtures';

const bombus = taxon(6, 'Bombus', [insects, taxon(7, 'Apidae', [insects])], 'Bumble Bees');
const impatiens = taxon(8, 'Bombus impatiens', [insects, taxon(7, 'Apidae', [insects]), bombus]);
const known = [insects, bombus, vespula, vespidae];

test('offers the groups of one species, narrowest first', () => {
  expect(wider([germanica], known)).toEqual([vespula, vespidae, insects]);
});

test('of several species, offers the group that most of them are in and none that only one is in', () => {
  expect(wider([impatiens, germanica, vulgaris], known)).toEqual([vespula, vespidae, insects]);
  expect(wider([impatiens, germanica], known)).toEqual([insects]);
});
