import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Taxon } from '../core/types';
import { openPhoto } from '../platform/photos';
import { text } from '../text';
import { T } from './primitives';
import { Among, plainName, spoken, TaxonName } from './TaxonName';
import { space, useLayout, useTheme } from './theme';

/**
 * A name to choose. `own` photos are of the name itself, so they can be compared; others show species in the group.
 * `only` is a group for a person who is not sure of the species.
 */
export type Offered = { taxon: Taxon; only?: boolean; own?: boolean; photos: string[] };

/** One name with its photo: a cell with the photo on top, or a line with the photo in front. */
export function Offer({ offer: { taxon, only, own, photos }, index, cell, onChoose, onCompare }: {
  offer: Offered; index: number; cell?: boolean; onChoose: () => void; onCompare: () => void;
}) {
  const theme = useTheme();
  const { stack } = useLayout();
  const box = cell ? styles.cell : [styles.line, stack && styles.stacked];
  const size = cell || stack ? styles.large : styles.small;
  const shown = photos.length > 0 ? (
    <View aria-hidden style={[styles.photos, size, { backgroundColor: theme.tint }]}>
      {photos.map((uri) => (
        <Image key={uri} source={openPhoto(uri)} style={styles.photo} contentFit="cover" cachePolicy="memory" accessible={false} accessibilityLabel="" />
      ))}
    </View>
  ) : null;
  const words = (
    <View style={styles.words}>
      {only ? <T as="strong"><Among taxon={taxon} say={text.name.onlySure} /></T> : <TaxonName taxon={taxon} />}
    </View>
  );
  const name = (
    <Pressable
      accessibilityRole="button" testID={`result-${index}`} onPress={onChoose}
      {...(!only && spoken(taxon))}
      style={({ pressed }) => [own ? styles.name : box, { backgroundColor: pressed ? theme.press : theme.tint }]}
    >
      {own ? null : shown}
      {words}
    </Pressable>
  );
  if (!own) return name;
  return (
    <View style={[box, { backgroundColor: theme.tint }]}>
      <Pressable
        accessibilityRole="button" accessibilityLabel={text.name.compareWith(plainName(taxon))} testID={`compare-${index}`} onPress={onCompare}
        style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
      >
        {shown}
      </Pressable>
      {name}
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { flexGrow: 1, flexBasis: '46%', maxWidth: '50%' },
  line: { flexDirection: 'row', marginBottom: 2 },
  stacked: { flexDirection: 'column' },
  photos: { flexDirection: 'row', gap: 2 },
  photo: { flex: 1 },
  large: { width: '100%', aspectRatio: 4 / 3 },
  small: { width: 112, height: 88 },
  name: { flex: 1 },
  words: { flexGrow: 1, minHeight: 64, justifyContent: 'center', paddingHorizontal: space.m, paddingVertical: space.s, flexShrink: 1 },
});
