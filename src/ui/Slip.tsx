import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { openPhoto } from '../platform/photos';
import { mount, radius, space, useTheme } from './theme';

/** A determination slip: one name given by someone. `under` shows the edges of the slips beneath it. */
export function Slip({ under = 0, tone = 'card', style, children, ...rest }: ViewProps & {
  under?: number; tone?: 'card' | 'tint' | 'warnTint'; children: ReactNode;
}) {
  const theme = useTheme();
  const paper = { backgroundColor: theme[tone], borderColor: theme.edge };
  return (
    <View {...rest}>
      <View style={[styles.slip, paper, style]}>{children}</View>
      {Array.from({ length: Math.min(under, 3) }, (_, i) => (
        <View key={i} style={[styles.edge, paper, { marginHorizontal: 5 * (i + 1) }]} />
      ))}
    </View>
  );
}

/** A small crop of a stored photo. It decorates a row that already has words, so screen readers skip it. */
export function Thumb({ uri, size }: { uri: string | undefined; size?: number }) {
  const source = uri ? openPhoto(uri) : null;
  return (
    <View
      style={[styles.thumb, size ? { width: size, height: size, borderRadius: radius.paper } : styles.fill]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden
    >
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={uri} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  slip: { borderWidth: 1, borderRadius: radius.paper, paddingHorizontal: space.m, paddingVertical: space.m, gap: space.xs },
  edge: {
    height: 5, borderWidth: 1, borderTopWidth: 0,
    borderBottomLeftRadius: radius.paper, borderBottomRightRadius: radius.paper,
  },
  thumb: { backgroundColor: mount.ground, overflow: 'hidden' },
});
