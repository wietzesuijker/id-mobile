import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { photoUrl } from '../core/photo';
import type { Photo } from '../core/types';
import { openPhoto } from '../platform/photos';
import { useApp } from './app-state';
import { font, mount, radius, space } from './theme';

const MAX_ZOOM = 6;
const MOVE = { duration: 200, reduceMotion: ReduceMotion.System };

function ZoomablePhoto({ photo, stored, size, label, onZoomed, zoomed }: {
  photo: Photo; stored: string | undefined; size: { width: number; height: number };
  label: string; zoomed: boolean; onZoomed: (zoomed: boolean) => void;
}) {
  const { online } = useApp();
  const still = useReducedMotion();
  const local = useMemo(() => (stored ? openPhoto(stored) : null), [stored]);
  const uri = local ?? photoUrl(photo, 'large');
  const attempt = `${uri} ${online}`;
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const start = useSharedValue({ scale: 1, x: 0, y: 0 });

  const settle = () => {
    'worklet';
    if (scale.value <= 1.02) {
      scale.value = withTiming(1, MOVE);
      x.value = withTiming(0, MOVE);
      y.value = withTiming(0, MOVE);
      scheduleOnRN(onZoomed, false);
      return;
    }
    const limitX = (size.width * (scale.value - 1)) / 2;
    const limitY = (size.height * (scale.value - 1)) / 2;
    x.value = withTiming(Math.min(limitX, Math.max(-limitX, x.value)), MOVE);
    y.value = withTiming(Math.min(limitY, Math.max(-limitY, y.value)), MOVE);
    scheduleOnRN(onZoomed, true);
  };
  const begin = () => {
    'worklet';
    start.value = { scale: scale.value, x: x.value, y: y.value };
  };

  const pinch = usePinchGesture({
    onActivate: begin,
    onUpdate: (e) => {
      'worklet';
      const next = Math.min(MAX_ZOOM, Math.max(1, start.value.scale * e.scale));
      const grown = next / start.value.scale;
      const fx = e.focalX - size.width / 2;
      const fy = e.focalY - size.height / 2;
      scale.value = next;
      x.value = fx - (fx - start.value.x) * grown;
      y.value = fy - (fy - start.value.y) * grown;
    },
    onDeactivate: settle,
  });
  const pan = usePanGesture({
    enabled: zoomed,
    onActivate: begin,
    onUpdate: (e) => {
      'worklet';
      x.value = start.value.x + e.translationX;
      y.value = start.value.y + e.translationY;
    },
    onDeactivate: settle,
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      'worklet';
      const into = scale.value <= 1.02;
      const next = into ? 2.5 : 1;
      scale.value = withTiming(next, MOVE);
      x.value = withTiming(into ? -(e.x - size.width / 2) * (next - 1) : 0, MOVE);
      y.value = withTiming(into ? -(e.y - size.height / 2) * (next - 1) : 0, MOVE);
      scheduleOnRN(onZoomed, into);
    },
  });
  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={[size, styles.clip]}>
        {!local && loaded !== uri && failed !== attempt ? (
          <View style={[StyleSheet.absoluteFill, styles.missing]}><Text style={styles.missingText}>Loading photo</Text></View>
        ) : null}
        {failed === attempt ? (
          <View style={styles.missing}>
            <Text style={styles.missingText}>This photo is not on your phone. It will load when you are online.</Text>
          </View>
        ) : (
          <Animated.View style={[StyleSheet.absoluteFill, moved]}>
            <Image
              source={uri} style={StyleSheet.absoluteFill} contentFit="contain" transition={still ? 0 : 120}
              cachePolicy="memory" accessible accessibilityLabel={label}
              onLoad={() => setLoaded(uri)} onError={() => setFailed(attempt)}
            />
          </Animated.View>
        )}
      </View>
    </GestureDetector>
  );
}

/** Give it a `key` per observation so it starts again at the first photo. */
export function PhotoPager({ photos, stored, subject }: {
  photos: Photo[]; stored: Map<number, string>; subject: string;
}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ width, height });
  };
  if (photos.length === 0)
    return (
      <View style={[styles.mount, styles.missing]}>
        <Text style={styles.missingText}>The photos of this record are no longer on iNaturalist.</Text>
      </View>
    );
  return (
    <View style={styles.mount} onLayout={onLayout}>
      <ScrollView
        horizontal pagingEnabled scrollEnabled={!zoomed && photos.length > 1}
        showsHorizontalScrollIndicator={false} scrollEventThrottle={32}
        onScroll={(e) => size.width && setPage(Math.round(e.nativeEvent.contentOffset.x / size.width))}
      >
        {size.width > 0
          ? photos.map((photo, i) => (
              <ZoomablePhoto
                key={photo.id} photo={photo} stored={stored.get(photo.id)} size={size}
                label={`Photo ${i + 1} of ${photos.length}, ${subject}`}
                zoomed={zoomed} onZoomed={setZoomed}
              />
            ))
          : null}
      </ScrollView>
      <View style={styles.caption} pointerEvents="none">
        <Text style={styles.credit}>{photos[page]?.attribution}</Text>
        {photos.length > 1 ? <Text style={styles.count}>{page + 1} / {photos.length}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mount: { flex: 1, backgroundColor: mount.ground },
  clip: { overflow: 'hidden' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
  missingText: { color: mount.ink, fontFamily: font.regular, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  caption: {
    position: 'absolute', left: space.s, right: space.s, bottom: space.s,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: space.s,
  },
  credit: {
    color: mount.ink, backgroundColor: mount.scrim, fontFamily: font.regular, fontSize: 12, lineHeight: 16,
    paddingHorizontal: space.s, paddingVertical: space.xs, borderRadius: radius.chip, flexShrink: 1, overflow: 'hidden',
  },
  count: {
    color: mount.ink, backgroundColor: mount.scrim, fontFamily: font.semibold, fontSize: 14, lineHeight: 16,
    paddingHorizontal: space.s, paddingVertical: space.xs, borderRadius: radius.chip, overflow: 'hidden',
  },
});
