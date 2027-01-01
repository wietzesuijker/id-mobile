import { useRouter } from 'expo-router';
import { Send } from '../ui/icons';
import { useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SENT_SHOWN, type DecisionRecord, type Store } from '../db/store';
import { useApp, useLive } from '../ui/app-state';
import { Button, Empty, Row, T } from '../ui/primitives';
import { Slip, Thumb } from '../ui/Slip';
import { space } from '../ui/theme';
import { CLIENT_ID } from '../api/session';
import { describe, HELD, lostAnswer, plural, STOPPED } from '../ui/words';

const STATE = { pending: 'Ready to send', sending: 'Sending', sent: 'Sent' } as const;

export default function Outbox() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login, online, sending, send, lastSend } = useApp();
  const load = useCallback(async (store: Store) => {
    const [all, stored, tally] = await Promise.all([store.decisions(), store.photoUris(), store.decisionTally()]);
    return { all, stored, tally };
  }, []);
  const data = useLive(load);
  if (!data) return null;
  const { all, stored, tally } = data;
  const waiting = all.filter((d) => d.state === 'pending' || d.state === 'sending').length;

  const outcome = lastSend && !sending
    ? [
        lastSend.sent > 0 ? `${lastSend.sent} sent.` : null,
        lastSend.held > 0 ? `${plural(lastSend.held, 'name')} held back for you to check.` : null,
        lastSend.unsure > 0
          ? `${plural(lastSend.unsure, 'name')} not sent yet, because an earlier try may still arrive. Send again in a few minutes.` : null,
        lastSend.stopped ? STOPPED[lastSend.stopped] : null,
      ].filter(Boolean).join(' ')
    : '';

  return (
    <View style={styles.page}>
      <FlatList
        data={all} keyExtractor={(d) => d.observation.uuid} contentContainerStyle={styles.list}
        ListFooterComponent={(tally.sent ?? 0) > SENT_SHOWN
          ? <T as="small" tone="quiet">Older sent names are not shown.</T> : undefined}
        ListEmptyComponent={<Empty title="Nothing here yet">Names you give are kept here until you send them.</Empty>}
        renderItem={({ item }) => <Line record={item} photo={stored.get(item.observation.photos[0]?.id ?? 0)} />}
      />
      {all.length > 0 ? (
        <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.l) }]}>
          {outcome ? <T accessibilityLiveRegion="polite" testID="outcome">{outcome}</T> : null}
          {waiting === 0 ? null : !CLIENT_ID ? (
            <T testID="waiting">This version cannot sign in to iNaturalist yet. Your names stay on this phone.</T>
          ) : !online ? (
            <T testID="waiting">{waiting} waiting for a connection</T>
          ) : login ? (
            <Button icon={Send} testID="send" busy={sending} onPress={() => void send()} label={`Send ${waiting} as ${login}`} />
          ) : (
            <Button label={`Sign in to send ${waiting}`} testID="sign-in-to-send" onPress={() => router.push('/settings')} />
          )}
        </View>
      ) : null}
    </View>
  );
}

function Line({ record: r, photo }: { record: DecisionRecord; photo: string | undefined }) {
  const router = useRouter();
  const { sending } = useApp();
  const held = r.state === 'held' && r.reason;
  const state = held ? HELD[held].title
    : lostAnswer(r, sending)?.title ?? STATE[r.state as keyof typeof STATE];
  return (
    <Pressable
      accessibilityRole="button" testID={`decision-${r.state}`}
      onPress={() => router.push({ pathname: '/review/[uuid]', params: { uuid: r.observation.uuid } })}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <Slip tone={held ? 'warnTint' : 'card'} style={styles.line}>
        <Row style={styles.fields}>
          <Thumb uri={photo} size={64} />
          <View style={styles.words}>
            <T as="strong">{describe(r.decision)}</T>
            <T as="small" tone={held ? 'warn' : 'quiet'}>{state}</T>
            <T as="small" tone="quiet" numberOfLines={2}>{r.observation.observer}{r.observation.place ? `, ${r.observation.place}` : ''}</T>
          </View>
        </Row>
      </Slip>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  list: { padding: space.l, gap: space.s },
  line: { padding: space.s },
  fields: { gap: space.m },
  words: { flex: 1 },
  bar: { paddingHorizontal: space.l, paddingTop: space.m, gap: space.m },
});
