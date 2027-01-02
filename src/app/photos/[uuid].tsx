import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Store } from '../../db/store';
import { starterRecord } from '../../starter';
import { text } from '../../text';
import { useLive } from '../../ui/app-state';
import { placeAndDate } from '../../ui/ObservationView';
import { PhotoPager } from '../../ui/PhotoPager';
import { T } from '../../ui/primitives';
import { useGround, usePictures } from '../../ui/questions';
import { SheetHeader } from '../../ui/SheetHeader';
import { Stand } from '../../ui/Stand';

/** Only the photos, as large as they go. What opened them stays as it was underneath. */
export default function Photos() {
  const { uuid, at } = useLocalSearchParams<{ uuid: string; at?: string }>();
  const insets = useSafeAreaInsets();
  const load = useCallback(
    async (s: Store) => ({ observation: starterRecord(uuid) ?? (await s.observation(uuid)), stored: await s.photoUris() }), [uuid],
  );
  const data = useLive(load);
  const picture = usePictures();
  const photos = data?.observation?.photos;
  const first = Math.max(0, photos?.findIndex((p) => String(p.id) === at) ?? 0);
  const photo = photos?.[first];
  const ground = useGround(photo, photo && picture?.(photo, 'large'), data?.observation?.taxon);
  if (!data?.observation) return null;
  return (
    <Stand colour={ground} screen style={{ flex: 1, paddingBottom: insets.bottom }}>
      <SheetHeader title={text.titles.photos} />
      <PhotoPager
        photos={data.observation.photos} first={first} stored={data.stored} subject={text.record.toName}
        words={<T as="small">{placeAndDate(data.observation)}</T>}
      />
    </Stand>
  );
}
