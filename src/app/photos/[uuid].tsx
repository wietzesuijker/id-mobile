import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Store } from '../../db/store';
import { useLive } from '../../ui/app-state';
import { starterRecord } from '../../starter';
import { placeAndDate } from '../../ui/ObservationView';
import { PhotoPager } from '../../ui/PhotoPager';
import { T } from '../../ui/primitives';
import { useGround, usePictures } from '../../ui/questions';
import { SheetHeader } from '../../ui/SheetHeader';
import { Stand } from '../../ui/Stand';

/** Only the photos, as large as they go. What opened them stays as it was underneath. */
export default function Photos() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const insets = useSafeAreaInsets();
  const load = useCallback(
    async (s: Store) => ({ observation: starterRecord(uuid) ?? (await s.observation(uuid)), stored: await s.photoUris() }), [uuid],
  );
  const data = useLive(load);
  const picture = usePictures();
  const first = data?.observation?.photos[0];
  const ground = useGround(first, first && picture?.(first, 'large'), data?.observation?.taxon);
  if (!data?.observation) return null;
  return (
    <Stand colour={ground} screen style={{ flex: 1, paddingBottom: insets.bottom }}>
      <SheetHeader title="Photos" />
      <PhotoPager
        photos={data.observation.photos} stored={data.stored} subject="organism to name"
        words={<T as="small">{placeAndDate(data.observation)}</T>}
      />
    </Stand>
  );
}
