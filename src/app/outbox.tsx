import { useRouter } from 'expo-router';
import { Send } from '../ui/icons';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { DecisionRecord, Store } from '../db/store';
import { useApp, useLive } from '../ui/app-state';
import { Button, Empty, T } from '../ui/primitives';
import { plainName } from '../ui/TaxonName';
import { space, useTheme } from '../ui/theme';
import { HELD, plural, STOPPED } from '../ui/words';

const decisions = (store: Store) => store.decisions();
const STATE = { pending: 'Ready to send', sending: 'Sending', sent: 'Sent' } as const;

export default function Outbox() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login, online, sending, send, lastSend } = useApp();
  const all = useLive(decisions);
  if (!all) return null;
  const waiting = all.filter((d) => d.state === 'pending' || d.state === 'sending').length;

  const outcome = lastSend && !sending
    ? [
        lastSend.sent > 0 ? `${lastSend.sent} sent.` : null,
        lastSend.held > 0 ? `${plural(lastSend.held, 'record')} changed while you were away. Nothing was sent for ${lastSend.held === 1 ? 'it' : 'them'}.` : null,
        lastSend.stopped ? STOPPED[lastSend.stopped] : null,
      ].filter(Boolean).join(' ')
    : '';

  return (
    <View style={styles.page}>
      <FlatList
        data={all} keyExtractor={(d) => d.observation.uuid} contentContainerStyle={styles.list}
        ListEmptyComponent={<Empty title="Nothing here yet">Names you give are kept here until you send them.</Empty>}
        renderItem={({ item }) => <Line record={item} />}
      />
      {all.length > 0 ? (
        <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.l) }]}>
          {outcome ? <T accessibilityLiveRegion="polite" testID="outcome">{outcome}</T> : null}
          {waiting === 0 ? null : login ? (
            <Button
              icon={Send} testID="send" busy={sending} disabled={!online} onPress={() => void send()}
              label={online ? `Send ${waiting} as ${login}` : `${waiting} waiting for a connection`}
            />
          ) : (
            <Button label={`Sign in to send ${waiting}`} testID="sign-in-to-send" onPress={() => router.push('/settings')} />
          )}
        </View>
      ) : null}
    </View>
  );
}

function Line({ record: r }: { record: DecisionRecord }) {
  const router = useRouter();
  const theme = useTheme();
  const held = r.state === 'held' && r.reason;
  const title = r.decision.kind === 'pass' ? 'Passed' : plainName(r.decision.taxon);
  return (
    <Pressable
      accessibilityRole="button" testID={`decision-${r.state}`}
      onPress={() => router.push({ pathname: '/review/[uuid]', params: { uuid: r.observation.uuid } })}
      style={({ pressed }) => [styles.line, {
        backgroundColor: held ? theme.warnTint : theme.card, opacity: pressed ? 0.8 : 1,
      }]}
    >
      <T as="strong">{title}</T>
      <T as="small" tone={held ? 'warn' : 'quiet'}>{held ? HELD[held].title : STATE[r.state as keyof typeof STATE]}</T>
      <T as="small" tone="quiet">{r.observation.observer}{r.observation.place ? `, ${r.observation.place}` : ''}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  list: { padding: space.l, gap: space.s },
  line: { borderRadius: 12, padding: space.l, gap: 2 },
  bar: { paddingHorizontal: space.l, paddingTop: space.m, gap: space.m },
});
