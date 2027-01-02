import { Image } from 'expo-image';
import type { ReactElement, ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { credit } from '../core/photo';
import type { Photo, Taxon } from '../core/types';
import { Button, T } from './primitives';
import { useGround, type Picture } from './questions';
import { Stand } from './Stand';
import { space, useLayout, useTheme } from './theme';
import { WholePhoto } from './WholePhoto';

type Shown = { photo: Photo | undefined; picture: (photo: Photo, size: 'medium' | 'large') => Picture };

/** One photo in full and what happened to its name, on the colour of the photo. */
export function Entry({ photo, picture, taxon, where, title, label, action, onPress, testID, children }: Shown & {
  taxon: Taxon | null; where?: string; title: string; label: string; action: string; onPress: (() => void) | undefined; testID: string; children: ReactNode;
}) {
  const { beside, short } = useLayout();
  const source = photo && picture(photo, 'large');
  const ground = useGround(photo, source, taxon);
  return (
    <Stand colour={ground} testID={testID}>
      {/* A press anywhere does what the button says. Only the button is there for a keyboard or a screen reader. */}
      <Pressable accessible={false} tabIndex={-1} disabled={!onPress} onPress={onPress} style={beside && styles.beside}>
        {source ? <View style={beside && styles.half}><WholePhoto picture={source} label={label} share={beside ? 0.75 : short ? 0.45 : 0.55} /></View> : null}
        <View style={[styles.words, beside && styles.half]}>
          <T as="small" tone="quiet">{[where, photo && credit(photo)].filter(Boolean).join('\n')}</T>
          <T as="title">{title}</T>
          {children}
          {onPress ? <View style={styles.action}><Button kind="tonal" label={action} onPress={onPress} /></View> : null}
        </View>
      </Pressable>
    </Stand>
  );
}

/** A square crop with a line or two under it. */
export function Tile({ photo, picture, title, line, quiet, onPress, testID }: Shown & {
  title: string; line: string; quiet?: boolean; onPress: (() => void) | undefined; testID: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} testID={testID}
      style={({ pressed }) => [styles.tile, { opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={[styles.square, { backgroundColor: theme.tint }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {photo ? <Image source={picture(photo, 'medium')} style={styles.fill} contentFit="cover" cachePolicy="memory" recyclingKey={String(photo.id)} accessibilityLabel="" /> : null}
      </View>
      <View style={styles.label}>
        <T as={quiet ? 'small' : 'strong'}>{title}</T>
        <T as="small" tone="quiet">{line}</T>
      </View>
    </Pressable>
  );
}

/** Tiles edge to edge, as the rows of a list. */
export function useWall() {
  const { width } = useWindowDimensions();
  const { stack } = useLayout();
  return (key: string, tiles: ReactElement[], size: 'small' | 'medium' | 'large' = 'medium') => {
    const wide = width >= 600;
    const usual = { small: wide ? 5 : 3, medium: wide ? 4 : 2, large: wide ? 2 : 1 }[size];
    const across = stack || (size !== 'small' && tiles.length === 1 && !wide) ? 1 : usual;
    return Array.from({ length: Math.ceil(tiles.length / across) }, (_, row) => (
      <View key={`${key}-${row}`} style={styles.wall}>
        {Array.from({ length: across }, (_, i) => tiles[row * across + i] ?? <View key={i} style={styles.tile} />)}
      </View>
    ));
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  beside: { flexDirection: 'row', alignItems: 'center' },
  half: { flex: 1 },
  words: { paddingHorizontal: space.l, paddingTop: space.s, paddingBottom: space.xl, gap: space.m },
  action: { alignItems: 'flex-start' },
  wall: { flexDirection: 'row', gap: 2, paddingBottom: space.l },
  tile: { flex: 1, gap: space.s },
  square: { width: '100%', aspectRatio: 1 },
  label: { paddingHorizontal: space.m },
});
