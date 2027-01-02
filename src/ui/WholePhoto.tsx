import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Picture } from './questions';
import { useTheme } from './theme';

/** A photo in full, edge to edge, never higher than `share` of the screen. Nothing is cut off and nothing lies over it. */
export function WholePhoto({ picture, label, share, onPress }: {
  picture: Picture; label: string; share: number; onPress?: () => void;
}) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [ratio, setRatio] = useState(4 / 3);
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={label} disabled={!onPress} onPress={onPress}
      testID="photo"
    >
      <View aria-hidden style={{ maxHeight: height * share, overflow: 'hidden', backgroundColor: theme.tint }}>
        {/* Holds the height. With both limits on one box, an iPhone makes it narrower and leaves it at the left. */}
        <View style={{ aspectRatio: ratio }} />
        <Image
          source={picture} style={StyleSheet.absoluteFill} contentFit="contain" cachePolicy="memory" accessible={false} accessibilityLabel=""
          onLoad={(e) => setRatio(e.source.width / e.source.height)}
        />
      </View>
    </Pressable>
  );
}
