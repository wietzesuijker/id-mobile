import { Stack, useRouter } from 'expo-router';
import { ArrowRight, EyeOff, Plus, Settings, Trash2 } from '../ui/icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { DecisionRecord, Pack, Store } from '../db/store';
import { useApp, useLive } from '../ui/app-state';
import { Page } from '../ui/Page';
import { Button, Card, Empty, IconButton, Row, T } from '../ui/primitives';
import { radius, space, useTheme } from '../ui/theme';
import { plural } from '../ui/words';

const packs = (store: Store) => store.packs();
const decisions = (store: Store) => store.decisions();

export default function Home() {
  const router = useRouter();
  const all = useLive(packs);
  const made = useLive(decisions);
  return (
    <>
      <Stack.Screen
        options={{ headerRight: () => <IconButton icon={Settings} label="Settings" onPress={() => router.push('/settings')} /> }}
      />
      <Page
        bar={all?.length ? <Button label="New pack" icon={Plus} testID="new-pack" onPress={() => router.push('/new')} /> : null}
      >
        {made?.length ? <Outbox decisions={made} /> : null}
        {all?.length === 0 ? (
          <Empty
            title="Identify anywhere"
            action={<Button label="Download your first pack" icon={Plus} testID="new-pack" onPress={() => router.push('/new')} />}
          >
            Download a pack of iNaturalist observations while you have a connection. Name them with no signal, and send your names when you are back.
          </Empty>
        ) : null}
        {all?.map((p) => <PackCard key={p.id} pack={p} />)}
      </Page>
    </>
  );
}

function Outbox({ decisions: made }: { decisions: DecisionRecord[] }) {
  const router = useRouter();
  const theme = useTheme();
  const held = made.filter((d) => d.state === 'held').length;
  const waiting = made.filter((d) => d.state === 'pending' || d.state === 'sending').length;
  const title = held ? `${held} need${held === 1 ? 's' : ''} another look` : waiting ? `${waiting} ready to send` : 'All sent';
  return (
    <Pressable accessibilityRole="button" testID="outbox" onPress={() => router.push('/outbox')}>
      <Card tone={held ? 'warnTint' : 'tint'}>
        <Row>
          <View style={styles.fill}>
            <T as="heading" accessibilityRole="text">{title}</T>
            <T as="small">{held && waiting ? `${waiting} more ready to send` : 'Open the outbox'}</T>
          </View>
          <ArrowRight size={24} color={theme.ink} />
        </Row>
      </Card>
    </Pressable>
  );
}

function PackCard({ pack: p }: { pack: Pack }) {
  const router = useRouter();
  const theme = useTheme();
  const { filling, fill, remove, online } = useApp();
  const [asking, setAsking] = useState(false);
  const busy = filling.has(p.id);
  const incomplete = p.photosMissing > 0 || !p.namesReady;
  const status = !incomplete
    ? 'Ready offline'
    : busy
      ? p.photosMissing > 0 ? `Downloading, ${plural(p.photosMissing, 'photo')} to go` : 'Downloading names'
      : p.photosMissing > 0 ? `${plural(p.photosMissing, 'photo')} not on this phone yet` : 'Names not on this phone yet';
  return (
    <Card>
      <Pressable
        accessibilityRole="button" testID={`pack-${p.label}`}
        accessibilityLabel={`${p.label}. ${p.decided} of ${p.total} done. ${status}`}
        onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })}
        style={styles.open}
      >
        <Row>
          <T as="heading" style={styles.fill} accessibilityRole="text">{p.label}</T>
          {p.blind ? <EyeOff size={20} color={theme.quiet} accessibilityLabel="Names hidden" /> : null}
        </Row>
        <View style={[styles.track, { backgroundColor: theme.line }]}>
          <View style={[styles.done, { backgroundColor: theme.accent, width: `${(100 * p.decided) / p.total}%` }]} />
        </View>
        <Row style={styles.apart}>
          <T as="small">{p.decided} of {p.total} done</T>
          <T as="small" tone={incomplete && !busy ? 'warn' : 'quiet'}>{status}</T>
        </Row>
      </Pressable>
      {incomplete && !busy ? (
        <Button kind="tonal" label={online ? 'Finish the download' : 'Connect to finish the download'} disabled={!online} onPress={() => void fill(p.id)} />
      ) : null}
      {asking ? (
        <View style={styles.ask}>
          <T as="small">Delete this pack and its photos? Names you have not sent stay in the outbox.</T>
          <Row>
            <Button kind="tonal" label="Keep" grow onPress={() => setAsking(false)} />
            <Button label="Delete" grow onPress={() => void remove(p.id)} />
          </Row>
        </View>
      ) : (
        <View style={styles.corner}>
          <IconButton icon={Trash2} label={`Delete ${p.label}`} color={theme.quiet} onPress={() => setAsking(true)} disabled={busy} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  open: { gap: space.m },
  apart: { justifyContent: 'space-between', flexWrap: 'wrap' },
  track: { height: 6, borderRadius: radius.chip, overflow: 'hidden' },
  done: { height: 6 },
  ask: { gap: space.s, paddingTop: space.s },
  corner: { alignItems: 'flex-end', marginBottom: -space.s, marginRight: -space.s },
});
