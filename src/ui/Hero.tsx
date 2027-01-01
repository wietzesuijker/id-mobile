import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { credit } from '../core/photo';
import type { Hero as HeroState } from './home';
import { placeAndDate } from './ObservationView';
import { Button, T } from './primitives';
import type { Picture } from './questions';
import { space, useLayout } from './theme';
import { WholePhoto } from './WholePhoto';
import { askFor } from './words';

/** The next photo that waits for this person, and the one thing to do with it. */
export function Hero({ hero, source }: { hero: HeroState; source: Picture }) {
  const router = useRouter();
  const { beside, short } = useLayout();
  const observation = hero.kind === 'name' ? hero.observation : hero.question.observation;
  const open = () => (hero.kind === 'name'
    ? router.push({ pathname: '/pack/[id]', params: { id: hero.pack.id } })
    : router.push({ pathname: '/round', params: hero.pack ? { feed: hero.pack.id } : {} }));
  const label = hero.kind === 'name' ? 'Name this one' : 'Answer this one';
  return (
    <View style={beside && styles.beside}>
      <View style={beside && styles.half}>
        <WholePhoto picture={source} share={beside ? 0.7 : short ? 0.4 : 0.5} label={label} onPress={open} />
        <View style={styles.credit}>
          <T as="small" tone="quiet">{placeAndDate(observation)}. {credit(observation.photos[0]!)}</T>
        </View>
      </View>
      <View style={[styles.words, beside && styles.half]}>
        <T as={beside ? 'display' : 'title'}>{hero.kind === 'practise' ? askFor(hero.question)
          : hero.pack.filter.focus ? 'One more name could settle this' : 'What would you call this?'}</T>
        <Button label={label} onPress={open} testID="start" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  beside: { flexDirection: 'row', alignItems: 'center', gap: space.xl },
  half: { flex: 1 },
  credit: { paddingHorizontal: space.l, paddingTop: space.s },
  words: { gap: space.l, paddingHorizontal: space.l, paddingTop: space.m },
});
