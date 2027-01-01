import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import type { Store } from '../../db/store';
import { useLive } from '../../ui/app-state';
import { PhotoPager } from '../../ui/PhotoPager';

/** Only the photos, opened from the name search, which stays as it was underneath. */
export default function Photos() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const load = useCallback(
    async (s: Store) => ({ observation: await s.observation(uuid), stored: await s.photoUris() }), [uuid],
  );
  const data = useLive(load);
  if (!data?.observation) return null;
  return (
    <View style={{ flex: 1 }}>
      <PhotoPager photos={data.observation.photos} stored={data.stored} subject="organism to name" />
    </View>
  );
}
