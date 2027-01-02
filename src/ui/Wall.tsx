import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { text } from '../text';
import { speciesPicture, type Species } from './home';
import { T } from './primitives';
import { plainName } from './TaxonName';
import { space, useLayout, useTheme } from './theme';

/** The species around here in photos, faint until they were matched once. */
export function Wall({ species, matched }: { species: Species[]; matched: ReadonlySet<number> }) {
  const theme = useTheme();
  const { beside, stack } = useLayout();
  const width = `${100 / (beside ? 6 : stack ? 2 : 3)}%` as const;
  return (
    <View style={styles.wall} testID="wall">
      {species.map((s) => {
        const met = matched.has(s.taxon.id);
        return (
          <View
            key={s.taxon.id} style={[styles.cell, { width }]} accessible
            accessibilityLabel={(met ? text.home.matchedLabel : text.home.unmatchedLabel)(plainName(s.taxon))}
          >
            <View style={[styles.photo, { backgroundColor: theme.tint }]}>
              <Image
                source={speciesPicture(s)} style={[StyleSheet.absoluteFill, !met && styles.faint]}
                contentFit="cover" recyclingKey={String(s.taxon.id)} accessible={false} accessibilityLabel=""
              />
            </View>
            <T as="small" tone={met ? 'ink' : 'quiet'} style={styles.name}>{plainName(s.taxon)}</T>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -1, rowGap: space.m },
  cell: { paddingHorizontal: 1, gap: space.xs },
  photo: { aspectRatio: 1, overflow: 'hidden' },
  faint: { opacity: 0.3 },
  name: { paddingHorizontal: space.s },
});
