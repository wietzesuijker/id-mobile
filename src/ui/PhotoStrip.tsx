import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { photoUrl } from '../core/photo';
import type { Observation } from '../core/types';
import { openPhoto } from '../platform/photos';
import { mount, radius, space } from './theme';

/** The first photos, small, above whatever is being typed. Tap for the full view. */
export function PhotoStrip({ observation: o, stored }: { observation: Observation; stored: Map<number, string> }) {
  const router = useRouter();
  const height = Math.min(168, useWindowDimensions().height * 0.19);
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel="Look at the photos" testID="look"
      onPress={() => router.push({ pathname: '/photos/[uuid]', params: { uuid: o.uuid } })}
      style={({ pressed }) => [styles.strip, { height, opacity: pressed ? 0.8 : 1 }]}
    >
      {o.photos.slice(0, 3).map((p) => {
        const local = stored.get(p.id);
        return (
          <Image
            key={p.id} source={(local && openPhoto(local)) || photoUrl(p, 'large')} style={styles.photo}
            contentFit="contain" cachePolicy="memory" accessibilityLabel="Photo"
          />
        );
      })}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', gap: space.xs, backgroundColor: mount.ground, borderRadius: radius.paper, overflow: 'hidden' },
  photo: { flex: 1 },
});
