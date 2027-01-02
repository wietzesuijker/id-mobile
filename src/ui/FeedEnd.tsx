import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ApiError } from '../api/client';
import { CLIENT_ID } from '../api/session';
import { moved } from '../core/moved';
import type { Pack } from '../db/packs';
import type { DecisionRecord, SoFar, Store } from '../db/store';
import { topUp } from '../sync/download';
import { useApp, useLive, useWaits } from './app-state';
import { Button, T } from './primitives';
import { usePictures } from './questions';
import { SoFarLink } from './SoFarLink';
import { space } from './theme';
import { couldNot, describe, movedLines, plural } from './words';

const withFirst = async (store: Store, d: DecisionRecord) => {
  const pick = await store.blindPick(d.observation.uuid);
  return { ...d, first: pick ? pick.existing : d.observation.taxon };
};

/** What the answers of one feed moved on, and ways to go on. `waiting` counts the records that came meanwhile. */
export function FeedEnd({ pack, waiting, so, onContinue, onAgain }: {
  pack: Pack; waiting: number; so: SoFar; onContinue: () => void; onAgain: () => void;
}) {
  const router = useRouter();
  const { store, api, login, online, last, filling, fill } = useApp();
  const picture = usePictures();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const load = useCallback(async (s: Store) =>
    Promise.all((await s.packDecisions(pack.id)).map((d) => withFirst(s, d))), [pack.id]);
  const answers = useLive(load);
  const waits = useWaits();
  if (!answers || !picture || !waits) return null;

  const sum = moved(answers);
  const named = answers.length - sum.passed;
  const unsent = answers.filter((a) => a.state === 'pending' || a.state === 'sending');
  const press = unsent.some(waits);

  const more = async () => {
    setBusy(true);
    setProblem(null);
    const id = randomUUID();
    try {
      await store.addPack({ id, label: pack.label, filter: pack.filter, blind: true });
      let open = false;
      try {
        await topUp(store, api, id, login !== null);
        // Without an account iNaturalist cannot leave out what was answered here, so it may bring only that.
        open = (await store.packs(id)).some((p) => p.decided < p.total);
      } finally {
        if (!open) await store.removePack(id);
      }
      if (!open) {
        setProblem('Nothing more like these waits right now. Try another group.');
        return;
      }
      void fill(id);
      router.replace({ pathname: '/pack/[id]', params: { id } });
    } catch (e) {
      setProblem(couldNot[e instanceof ApiError ? e.kind : 'unsaved']);
    } finally {
      setBusy(false);
    }
  };

  const goOn = waiting > 0 ? (
    <View style={styles.more} accessibilityLiveRegion="polite">
      <T as="strong">{plural(waiting, 'more photo is', 'more photos are')} here</T>
      <Button kind="tonal" label="Keep going" onPress={onContinue} testID="continue" />
    </View>
  ) : filling.has(pack.id) ? <T accessibilityLiveRegion="polite">Looking for more photos like these.</T>
    : !online ? <T>Connect to get more photos like these.</T>
      : pack.exhausted ? <Button kind="tonal" label="More like these" busy={busy} onPress={() => void more()} testID="more" />
        : <Button kind="tonal" label="More like these" onPress={() => void fill(pack.id).then(() => setTried(true))} testID="more" />;

  return (
    <View style={styles.end} testID="feed-end">
      <View style={styles.words}>
        <T as="display">You looked at {answers.length}</T>
        <View>{movedLines(sum).map((line) => <T key={line} as="strong">{line}</T>)}</View>
        <SoFarLink so={so} />
        {named === 0 ? null : !CLIENT_ID ? <T>Your names stay on this phone. This version of the app cannot send yet.</T> : (
          <T>
            {press ? 'Names go to iNaturalist when you send them. '
              : unsent.length === 0 ? ''
                : !online ? 'Your names go to iNaturalist when you are back online. '
                  : last?.feed === pack.id && unsent.every((a) => a.observation.uuid === last.uuid) ? 'Your last answer goes to iNaturalist when you leave this page. '
                    : 'Your names go to iNaturalist by themselves. '}
            Each record that two people name the same will probably become research grade
            {sum.gbif > 0 ? `, and ${sum.gbif} of yours can then go to GBIF, where researchers look` : ''}.
          </T>
        )}
      </View>
      <View style={styles.actions}>
        {press ? <Button label={CLIENT_ID ? 'Check and send' : 'See your names'} testID="to-outbox" onPress={() => router.replace('/outbox')} /> : null}
        {goOn}
        {tried && waiting === 0 && !pack.exhausted && !filling.has(pack.id) ? (
          <T accessibilityLiveRegion="polite">iNaturalist sent no more just now. The app tries again by itself.</T>
        ) : null}
        {problem ? <T tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
        <Button kind="plain" label="Look through them again" onPress={onAgain} />
      </View>
      <View style={styles.wall}>
        {answers.map(({ observation: o, decision }) => (
          <View key={o.uuid} style={styles.tile}>
            {o.photos[0] ? (
              <Image
                source={picture(o.photos[0], 'medium')} style={styles.photo} contentFit="cover" cachePolicy="memory"
                accessible={false} accessibilityLabel=""
              />
            ) : null}
            <View style={styles.label}><T as="strong">{decision.kind === 'pass' ? 'Could not tell' : describe(decision)}</T></View>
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
  more: { gap: space.s },
  wall: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 2, rowGap: space.l },
  tile: { width: '49%', flexGrow: 1, gap: space.s },
  photo: { width: '100%', aspectRatio: 1 },
  label: { paddingHorizontal: space.l },
});
