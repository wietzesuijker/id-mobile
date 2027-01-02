import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { KeptSize } from '../db/packs';
import { tripLacks } from '../sync/download';
import { text } from '../text';
import { useApp } from './app-state';
import type { HomeState } from './home';
import { Trash2 } from './icons';
import { Actions, Button, IconButton, T } from './primitives';
import { Thumb } from './Slip';
import { space } from './theme';

const SIDE = 132;

/** One group someone chose, as a row of its photos that still wait. */
export function Feed({ pack, photos, lacks }: HomeState['feeds'][number]) {
  const { filling, fill, remove, online } = useApp();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const practice = pack.kind === 'practice';
  const busy = filling.has(pack.id);
  const left = pack.total - pack.decided;
  const { trip } = pack.filter;
  // With a connection the rest comes as someone goes, so only the next few count, and storage is not worth a word.
  const passing = online && !trip;
  const lacking = (size: KeptSize) => lacks.filter((w) => w.size === size).length;
  const photosMissing = passing ? lacking('large') : pack.photosMissing;
  const referencesMissing = passing ? lacking('medium') : pack.referencesMissing;
  const incomplete = photosMissing > 0 || !pack.namesReady || tripLacks(pack) > 0 || (!!trip && referencesMissing + pack.nearbyMissing > 0);
  const toCome = photosMissing + referencesMissing;
  const waiting = left === 0 ? (busy && !pack.exhausted ? text.feed.looking : text.feed.done) : (practice ? text.feed.toLearn : text.feed.toName)(left);
  const status = busy && tripLacks(pack) > 0 ? text.feed.savingTrip(pack.total, trip!)
    : busy && toCome > 0 ? text.feed.savingPhotos(toCome)
    : busy && incomplete ? text.feed.savingNames
      : incomplete ? text.feed.notAllSaved : trip ? text.feed.tripSaved : text.feed.saved;
  const line = passing && (busy || !incomplete) ? waiting : text.feed.line(waiting, status);
  const open = () => (practice
    ? router.push({ pathname: '/round', params: { feed: pack.id } })
    : router.push({ pathname: '/pack/[id]', params: { id: pack.id } }));
  return (
    <View style={styles.feed}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button" testID={`pack-${pack.label}`} style={styles.names} onPress={open}
          accessibilityLabel={`${pack.label}. ${line}`}
        >
          <T as="heading" accessibilityRole="text">{pack.label}</T>
          <T as="small" tone="quiet">{line}</T>
        </Pressable>
        <IconButton icon={Trash2} label={text.feed.remove(pack.label)} onPress={() => setAsking(true)} disabled={busy || asking} />
      </View>
      {asking ? (
        <View style={styles.ask}>
          <T>{practice ? text.feed.removePractice : text.feed.removeNames}</T>
          <Actions>
            <Button kind="tonal" label={text.feed.keep} grow onPress={() => setAsking(false)} />
            <Button kind="plain" label={text.feed.delete} grow disabled={busy} onPress={() => void remove(pack.id)} />
          </Actions>
        </View>
      ) : photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
          {photos.map((uri) => (
            <Pressable key={uri} onPress={open} accessible={false} tabIndex={-1} style={styles.photo}><Thumb uri={uri} size={SIDE} /></Pressable>
          ))}
        </ScrollView>
      ) : null}
      {asking || busy || (!incomplete && referencesMissing === 0) ? null : (
        <View style={styles.ask}>
          {online ? <Button kind="tonal" label={incomplete ? text.feed.finish : text.feed.missingPhotos} onPress={() => void fill(pack.id)} />
            : incomplete ? <T as="small">{text.feed.connectToFinish}</T> : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  feed: { gap: space.m },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, paddingRight: space.xs },
  names: { flex: 1, minHeight: 48, justifyContent: 'center', gap: space.xs },
  ask: { gap: space.m, paddingHorizontal: space.l },
  strip: { gap: 2, paddingHorizontal: space.l },
  photo: { width: SIDE, height: SIDE },
});
