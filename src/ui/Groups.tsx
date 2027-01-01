import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Group } from '../core/filter';
import { T } from './primitives';
import { space, useTheme } from './theme';

export type GroupKey = Group | 'any' | 'unnamed';

/** Every group someone can choose: what people call it, a photo of one of its species, and the colour it stands on. */
export const GROUP: Record<GroupKey, { name: string; photo: number; ground: string }> = {
  Aves: { name: 'Birds', photo: require('../../assets/groups/Aves.webp'), ground: '#0B4F7A' },
  Plantae: { name: 'Plants', photo: require('../../assets/groups/Plantae.webp'), ground: '#1F5B2E' },
  Insecta: { name: 'Insects', photo: require('../../assets/groups/Insecta.webp'), ground: '#7A3E00' },
  Mammalia: { name: 'Mammals', photo: require('../../assets/groups/Mammalia.webp'), ground: '#5A4030' },
  Fungi: { name: 'Fungi', photo: require('../../assets/groups/Fungi.webp'), ground: '#7B2D3B' },
  Reptilia: { name: 'Reptiles', photo: require('../../assets/groups/Reptilia.webp'), ground: '#4C5410' },
  Amphibia: { name: 'Amphibians', photo: require('../../assets/groups/Amphibia.webp'), ground: '#0A5C52' },
  Arachnida: { name: 'Spiders and kin', photo: require('../../assets/groups/Arachnida.webp'), ground: '#4A2C6B' },
  Mollusca: { name: 'Snails and kin', photo: require('../../assets/groups/Mollusca.webp'), ground: '#8A2F5C' },
  Actinopterygii: { name: 'Fishes', photo: require('../../assets/groups/Actinopterygii.webp'), ground: '#134B8A' },
  any: { name: 'Anything', photo: require('../../assets/groups/any.webp'), ground: '#053C46' },
  unnamed: { name: 'No name yet', photo: require('../../assets/groups/unnamed.webp'), ground: '#053C46' },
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
