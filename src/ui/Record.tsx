import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { credit } from '../core/photo';
import type { Observation } from '../core/types';
import { placeAndDateSentence } from './ObservationView';
import { T } from './primitives';
import type { Picture } from './questions';
import { space } from './theme';
import { WholePhoto } from './WholePhoto';

/** A record's first photo in full, with where, when and by whom under it. Opens all of its photos. */
export function Record({ observation, source, share }: { observation: Observation; source: Picture; share: number }) {
  const router = useRouter();
  const more = observation.photos.length - 1;
  return (
    <View>
      <WholePhoto
        picture={source} share={share}
        label={more > 0 ? `Photo 1 of ${more + 1} of the record, open them large` : 'Photo of the record, open it large'}
        onPress={() => router.push({ pathname: '/photos/[uuid]', params: { uuid: observation.uuid } })}
      />
      <View style={styles.credit}>
        <T as="small" tone="quiet">{placeAndDateSentence(observation)} {credit(observation.photos[0]!)}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ credit: { paddingHorizontal: space.l, paddingTop: space.s } });
