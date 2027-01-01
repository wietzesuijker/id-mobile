import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Group } from '../core/filter';
import { T } from './primitives';
import { space, useTheme } from './theme';

export type GroupKey = Group | 'any' | 'unnamed';

/** Every group someone can choose: what people call it, a photo of one of its species, and the mean colour of that photo. */
export const GROUP: Record<GroupKey, { name: string; photo: number; mean: string }> = {
  Aves: { name: 'Birds', photo: require('../../assets/groups/Aves.webp'), mean: '#2d4829' },
  Plantae: { name: 'Plants', photo: require('../../assets/groups/Plantae.webp'), mean: '#7f352f' },
  Insecta: { name: 'Insects', photo: require('../../assets/groups/Insecta.webp'), mean: '#75744c' },
  Mammalia: { name: 'Mammals', photo: require('../../assets/groups/Mammalia.webp'), mean: '#8d7048' },
  Fungi: { name: 'Fungi', photo: require('../../assets/groups/Fungi.webp'), mean: '#74483a' },
  Reptilia: { name: 'Reptiles', photo: require('../../assets/groups/Reptilia.webp'), mean: '#293f24' },
  Amphibia: { name: 'Amphibians', photo: require('../../assets/groups/Amphibia.webp'), mean: '#986f5b' },
  Arachnida: { name: 'Spiders and kin', photo: require('../../assets/groups/Arachnida.webp'), mean: '#777169' },
  Mollusca: { name: 'Snails and kin', photo: require('../../assets/groups/Mollusca.webp'), mean: '#807978' },
  Actinopterygii: { name: 'Fishes', photo: require('../../assets/groups/Actinopterygii.webp'), mean: '#293e4b' },
  any: { name: 'Anything', photo: require('../../assets/groups/any.webp'), mean: '#817872' },
  unnamed: { name: 'No name yet', photo: require('../../assets/groups/unnamed.webp'), mean: '#7d766f' },
};
export const GROUP_KEYS = Object.keys(GROUP) as GroupKey[];

export function GroupTile({ group, width, onPress }: { group: GroupKey; width: number; onPress: () => void }) {
  const theme = useTheme();
  const { name, photo } = GROUP[group];
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={name} testID={`group-${group}`} onPress={onPress}
      style={({ pressed }) => [styles.tile, { width, opacity: pressed ? 0.8 : 1 }]}
    >
      <Image source={photo} contentFit="cover" accessibilityLabel="" style={[styles.photo, { width, height: width, backgroundColor: theme.card }]} />
      <View style={styles.name}><T as="strong">{name}</T></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { gap: space.s },
  photo: { borderRadius: 2 },
  name: { minHeight: 24 },
});
