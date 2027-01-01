import { Image } from 'expo-image';
import { useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import type { Asked } from '../core/round';
import type { Photo } from '../core/types';
import type { Picture } from './questions';
import { Button, T } from './primitives';
import { plainName } from './TaxonName';
import { space } from './theme';

const APP_URL = 'https://wietzesuijker.github.io/id-mobile/';

/** The photos of a round that is over, the missed ones first because those are worth another look. */
export function RoundEnd({ asked, picture, onName, onAgain }: {
  asked: Asked[]; picture: (photo: Photo, size: 'medium') => Picture; onName: () => void; onAgain?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const matched = asked.filter((a) => a.matched).length;
  const shown = [...asked].sort((a, b) => Number(a.matched) - Number(b.matched));
  /** Says nothing about which species, so that it can be sent to someone who still has to play. */
  const share = async () => {
    const message = `I matched ${matched} of ${asked.length} on ID Mobile. Some look almost the same. Your turn: ${APP_URL}`;
    if (Platform.OS !== 'web' || typeof navigator.share === 'function') await Share.share({ message }).catch(() => {});
    else {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    }
  };
  return (
    <View style={styles.end} testID="round-end">
      <View style={styles.words}>
        <T as="display">You matched {matched} of {asked.length}</T>
        <T>Photos like these wait on iNaturalist until someone names them. Pick a group you like and a place, and name what you can.</T>
      </View>
      <View style={styles.actions}>
        <Button label="See what waits near you" onPress={onName} testID="see-waiting" />
        {onAgain ? <Button label="Eight more" kind="tonal" onPress={onAgain} testID="eight-more" /> : null}
        <Button label={copied ? 'Copied, paste it anywhere' : 'Challenge a friend'} kind={onAgain ? 'plain' : 'tonal'} onPress={share} testID="share" />
      </View>
      <View style={styles.wall}>
        {shown.map((a) => (
          <View key={a.question.observation.uuid} style={styles.tile}>
            <Image
              source={picture(a.question.observation.photos[0]!, 'medium')} style={styles.photo} contentFit="cover" cachePolicy="memory"
              accessibilityLabel={`Photo of ${plainName(a.question.species)}`}
            />
            <View style={styles.label}>
              <T as="strong">{plainName(a.question.species)}</T>
              <T as="small" tone="quiet">{a.matched ? 'Matched' : a.pick ? `You said ${plainName(a.pick)}` : 'You asked'}</T>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  end: { gap: space.xl, paddingTop: space.l },
  words: { gap: space.m, paddingHorizontal: space.l },
  actions: { gap: space.s, paddingHorizontal: space.l },
  wall: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 2, rowGap: space.l },
  tile: { width: '49%', flexGrow: 1, gap: space.s },
  photo: { width: '100%', aspectRatio: 1 },
  label: { paddingHorizontal: space.l },
});
