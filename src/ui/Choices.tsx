import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Question } from '../core/question';
import type { Photo, Taxon } from '../core/types';
import type { Picture } from './questions';
import { T } from './primitives';
import { plainName } from './TaxonName';
import { space, useLayout, useTheme } from './theme';

/** From here on the photos go small beside the names, so that the record stays on the screen with them. */
const MANY = 6;

/** The species to pick from, each with a photo of it, in two columns that fill what the record leaves free. */
export function Choices({ choices, picture, onPick }: {
  choices: Question['choices']; picture: (photo: Photo, size: 'medium') => Picture; onPick: (taxon: Taxon) => void;
}) {
  const theme = useTheme();
  const { stack } = useLayout();
  const many = stack || choices.length >= MANY;
  return (
    <View style={styles.grid}>
      {choices.map(({ taxon, photo }) => (
        <Pressable
          key={taxon.id} accessibilityRole="button" testID={`choice-${taxon.id}`}
          accessibilityLabel={`${plainName(taxon)}${taxon.common ? `, ${taxon.name}` : ''}`}
          onPress={() => onPick(taxon)}
          style={({ pressed }) => [
            styles.choice, many && styles.row, { flexBasis: stack ? '100%' : '46%', backgroundColor: pressed ? theme.press : theme.tint },
          ]}
        >
          {photo ? (
            <Image
              source={picture(photo, 'medium')} contentFit="cover" cachePolicy="memory" accessible={false} accessibilityLabel=""
              style={many ? styles.thumb : styles.large}
            />
          ) : null}
          <View style={styles.name}><T as="strong">{plainName(taxon)}</T></View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'stretch', gap: 2 },
  choice: { flexGrow: 1, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  large: { width: '100%', flexGrow: 1, minHeight: 88 },
  thumb: { width: 72, height: 84 },
  name: { flexShrink: 1, minHeight: 48, paddingHorizontal: space.m, paddingVertical: space.s, justifyContent: 'center' },
});
