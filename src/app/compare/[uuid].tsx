import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Store } from '../../db/store';
import { text } from '../../text';
import { useLive } from '../../ui/app-state';
import { placeAndDate } from '../../ui/ObservationView';
import { PhotoPager } from '../../ui/PhotoPager';
import { Button, Empty, T } from '../../ui/primitives';
import { useGround, usePictures } from '../../ui/questions';
import { SheetHeader } from '../../ui/SheetHeader';
import { Stand } from '../../ui/Stand';
import { take } from '../../ui/taken';
import { plainName, TaxonName } from '../../ui/TaxonName';
import { space, useLayout } from '../../ui/theme';

/** The organism to name next to a photo of one species, opened from the name search, which stays as it was. */
export default function Compare() {
  const { uuid, taxon: id, pack } = useLocalSearchParams<{ uuid: string; taxon: string; pack?: string }>();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { stack } = useLayout();
  const load = useCallback(async (s: Store) => {
    const [observation, references, stored] = await Promise.all([
      s.observation(uuid), s.references([Number(id)]), s.photoUris(),
    ]);
    return { observation, reference: references.get(Number(id)), stored };
  }, [uuid, id]);
  const data = useLive(load);
  const picture = usePictures();
  const mine = data?.observation?.photos[0];
  const theirs = data?.reference?.photo;
  const ground = useGround(mine, mine && picture?.(mine, 'large'), data?.observation?.taxon);
  const other = useGround(theirs, theirs && picture?.(theirs, 'medium'), data?.reference?.taxon);
  if (!data?.observation) return null;
  if (!data.reference)
    return (
      <View style={styles.gone}>
        <Empty title={text.name.noPhoto}>{text.name.noPhotoText}</Empty>
      </View>
    );
  const { observation, reference: { taxon, photo, uri }, stored } = data;
  const chosen = () => {
    take(uuid, taxon);
    router.dismissTo({ pathname: '/name/[uuid]', params: { uuid, ...(pack && { pack }) } });
  };
  return (
    <Stand colour={ground} screen style={styles.fill}>
      <SheetHeader title={text.titles.compare} />
      <View style={[styles.fill, width > height && styles.beside]}>
        <View style={styles.fill}>
          <PhotoPager
            photos={observation.photos} stored={stored} subject={text.record.toName}
            // As many lines as under the other photo, so that both photos come out the same size.
            words={<><T as="strong">{text.name.theOneToName}</T>{stack ? null : <T as="small" numberOfLines={1}>{placeAndDate(observation)}</T>}</>}
          />
        </View>
        <Stand colour={other} style={styles.fill}>
          <PhotoPager
            photos={[photo]} stored={new Map([[photo.id, uri]])} subject={plainName(taxon)}
            words={<TaxonName taxon={taxon} />}
          />
        </Stand>
      </View>
      <Stand colour={other} style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.m) }]}>
        <Button label={text.name.nameIt(plainName(taxon))} testID="take" onPress={chosen} />
      </Stand>
    </Stand>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  beside: { flexDirection: 'row' },
  gone: { paddingHorizontal: space.l },
  bar: { paddingHorizontal: space.l, paddingTop: space.s },
});
