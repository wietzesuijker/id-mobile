import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Store } from '../../db/store';
import { useLive } from '../../ui/app-state';
import { placeAndDate } from '../../ui/ObservationView';
import { PhotoPager } from '../../ui/PhotoPager';
import { Empty, T } from '../../ui/primitives';
import { plainName, TaxonName } from '../../ui/TaxonName';
import { space } from '../../ui/theme';

/** The organism to name next to a photo of one species, opened from the name search, which stays as it was. */
export default function Compare() {
  const { uuid, taxon: id } = useLocalSearchParams<{ uuid: string; taxon: string }>();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const load = useCallback(async (s: Store) => {
    const [observation, references, stored] = await Promise.all([
      s.observation(uuid), s.references([Number(id)]), s.photoUris(),
    ]);
    return { observation, reference: references.get(Number(id)), stored };
  }, [uuid, id]);
  const data = useLive(load);
  if (!data?.observation) return null;
  if (!data.reference) return <Empty title="No photo to compare with">It is no longer on this phone. Go back to choose the name without it.</Empty>;
  const { observation, reference: { taxon, photo, uri }, stored } = data;
  return (
    <View style={[styles.both, width > height && styles.beside, { paddingBottom: Math.max(insets.bottom, space.s) }]}>
      <View style={styles.one}>
        <PhotoPager photos={observation.photos} stored={stored} subject="organism to name" />
        <View style={styles.words}>
          <T as="strong">The one to name</T>
          <T as="small" tone="quiet" numberOfLines={1}>{placeAndDate(observation)}</T>
        </View>
      </View>
      <View style={styles.one}>
        <PhotoPager photos={[photo]} stored={new Map([[photo.id, uri]])} subject={plainName(taxon)} />
        <View style={styles.words}><TaxonName taxon={taxon} /></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  both: { flex: 1, gap: space.s },
  beside: { flexDirection: 'row' },
  one: { flex: 1 },
  words: { paddingHorizontal: space.l, paddingVertical: space.s, gap: space.xs },
});
