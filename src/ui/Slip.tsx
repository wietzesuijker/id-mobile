import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { openPhoto } from '../platform/photos';
import { mount, radius, space, useTheme } from './theme';

/** One name given by someone. */
export function Slip({ tone = 'card', style, children, ...rest }: ViewProps & {
  tone?: 'card' | 'tint' | 'warnTint'; children: ReactNode;
}) {
  const theme = useTheme();
  return <View style={[styles.slip, { backgroundColor: theme[tone] }, style]} {...rest}>{children}</View>;
}

/** A small crop of a stored photo. It decorates a row that already has words, so screen readers skip it. */
export function Thumb({ uri, size }: { uri: string | undefined; size?: number }) {
  const source = uri ? openPhoto(uri) : null;
  return (
    <View
      style={[styles.thumb, size ? { width: size, height: size } : styles.fill]}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden
    >
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={uri} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  slip: { borderRadius: radius.control, paddingHorizontal: space.m, paddingVertical: space.m, gap: space.xs },
  thumb: { backgroundColor: mount.ground, overflow: 'hidden' },
});
