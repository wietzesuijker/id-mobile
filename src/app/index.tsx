import { Stack, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Pack, Store } from '../db/store';
import { useApp, useLive } from '../ui/app-state';
import { ArrowRight, Check, Download, EyeOff, Plus, Settings, Trash2 } from '../ui/icons';
import { Page } from '../ui/Page';
import { Actions, Button, Card, IconButton, Row, T } from '../ui/primitives';
import { Slip, Thumb } from '../ui/Slip';
import { brand, radius, space, TOUCH, useTheme } from '../ui/theme';
import { plural } from '../ui/words';

const packs = (store: Store) => store.packs();
const tally = (store: Store) => store.decisionTally();

export default function Home() {
  const router = useRouter();
  const all = useLive(packs);
  const { held = 0, pending = 0, sending = 0, sent = 0 } = useLive(tally) ?? {};
  const waiting = pending + sending;
  const first = all?.length === 0;
  return (
    <>
      <Stack.Screen
        options={{ headerRight: () => <IconButton icon={Settings} label="Settings" onPress={() => router.push('/settings')} /> }}
      />
      <Page
        bar={all ? (
          <Button
            label={first ? 'Download your first pack' : 'New pack'} icon={Plus} testID="new-pack"
            onPress={() => router.push('/new')}
          />
        ) : null}
      >
        {held + waiting + sent ? <Outbox held={held} waiting={waiting} /> : null}
        {first ? <Welcome /> : null}
        {all?.map((p) => <PackCard key={p.id} pack={p} />)}
      </Page>
    </>
  );
}

const STEPS = [
  ['Download a pack', 'On wifi. It holds photos, records and the names likely to fit.'],
  ['Name what you see', 'No signal needed. Everything is saved as you go.'],
  ['Send when you are back', 'If a record changed in the meantime, you are asked first.'],
] as const;

function Welcome() {
  return (
    <View style={styles.welcome}>
      <T as="display" accessibilityRole="header" style={styles.onBrand}>Identify anywhere</T>
      <T style={styles.onBrand}>Help name iNaturalist observations, with or without a connection.</T>
      <View style={styles.steps}>
        {STEPS.map(([title, text], i) => (
          <Slip key={title} style={{ marginLeft: i * space.m, marginRight: (STEPS.length - 1 - i) * space.m }}>
            <T as="strong">{title}</T>
            <T as="small" tone="quiet">{text}</T>
          </Slip>
        ))}
      </View>
    </View>
  );
}

function Outbox({ held, waiting }: { held: number; waiting: number }) {
  const router = useRouter();
  const theme = useTheme();
  const title = held ? `${held} need${held === 1 ? 's' : ''} another look` : waiting ? `${waiting} ready to send` : 'All sent';
  return (
    <Pressable
      accessibilityRole="button" testID="outbox" onPress={() => router.push('/outbox')}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <Slip tone={held ? 'warnTint' : 'tint'} under={held + waiting - 1}>
        <Row>
          <View style={styles.fill}>
            <T as="heading" accessibilityRole="text">{title}</T>
            <T as="small">{held && waiting ? `${waiting} more ready to send` : 'Open the outbox'}</T>
          </View>
          <ArrowRight size={24} color={theme.ink} />
        </Row>
      </Slip>
    </Pressable>
  );
}

function PackCard({ pack: p }: { pack: Pack }) {
  const router = useRouter();
  const theme = useTheme();
  const { filling, fill, remove, online } = useApp();
  const [asking, setAsking] = useState(false);
  const look = useCallback((store: Store) => store.packPhotos(p.id), [p.id]);
  const photos = useLive(look) ?? [];
  const busy = filling.has(p.id);
  const incomplete = p.photosMissing > 0 || !p.namesReady;
  const toCome = p.photosMissing + p.referencesMissing;
  const status = busy && toCome > 0
    ? `Downloading, ${plural(toCome, 'photo')} to go`
    : !incomplete
      ? 'Ready offline'
      : busy ? 'Downloading names' : p.photosMissing > 0 ? `${plural(p.photosMissing, 'photo')} not on this phone yet` : 'Names not on this phone yet';
  const Status = incomplete || (busy && toCome > 0) ? Download : Check;
  const tone = incomplete && !busy ? 'warn' : 'quiet';
  return (
    <Card style={styles.pack}>
      <View>
        <Pressable
          accessibilityRole="button" testID={`pack-${p.label}`}
          accessibilityLabel={`${p.label}. ${p.decided} of ${p.total} done. ${status}${p.blind ? '. Names hidden' : ''}`}
          onPress={() => router.push({ pathname: '/pack/[id]', params: { id: p.id } })}
          style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
        >
          <View style={styles.strip}>
            {[0, 1, 2, 3].map((i) => <Thumb key={i} uri={photos[i]} />)}
          </View>
          <View style={[styles.track, { backgroundColor: theme.line }]}>
            <View style={[styles.done, { backgroundColor: theme.accent, width: `${(100 * p.decided) / (p.total || 1)}%` }]} />
          </View>
          <View style={styles.facts}>
            <Row>
              <T as="heading" style={styles.shrink} accessibilityRole="text">{p.label}</T>
              {p.blind ? <EyeOff size={20} color={theme.quiet} /> : null}
            </Row>
            <T as="small">{p.decided} of {p.total} done</T>
            <Row>
              <Status size={16} color={theme[tone]} />
              <T as="small" tone={tone} style={styles.shrink}>{status}</T>
            </Row>
          </View>
        </Pressable>
        {asking ? null : (
          <View style={styles.corner}>
            <IconButton icon={Trash2} label={`Delete ${p.label}`} color={theme.quiet} onPress={() => setAsking(true)} disabled={busy} />
          </View>
        )}
      </View>
      {asking ? (
        <View style={styles.ask}>
          <T as="small">Delete this pack and its photos? Names you have not sent stay in the outbox.</T>
          <Actions>
            <Button kind="tonal" label="Keep" grow onPress={() => setAsking(false)} />
            <Button kind="plain" label="Delete" grow disabled={busy} onPress={() => void remove(p.id)} />
          </Actions>
        </View>
      ) : null}
      {incomplete && !busy ? (
        <View style={styles.ask}>
          {online
            ? <Button kind="tonal" label="Finish the download" onPress={() => void fill(p.id)} />
            : <T as="small">Connect to finish the download.</T>}
        </View>
      ) : p.referencesMissing > 0 && !busy && online ? (
        <View style={styles.ask}>
          <Button kind="plain" label="Get the missing species photos" onPress={() => void fill(p.id)} />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  onBrand: { color: brand.ink },
  welcome: { backgroundColor: brand.ground, borderRadius: radius.card, padding: space.xl, gap: space.s },
  steps: { gap: space.s, paddingTop: space.l },
  pack: { padding: 0, gap: 0, overflow: 'hidden' },
  strip: { flexDirection: 'row', height: 112, gap: 2 },
  track: { height: 4 },
  done: { height: 4 },
  facts: { padding: space.l, paddingRight: space.l + TOUCH, gap: space.xs },
  ask: { gap: space.s, paddingHorizontal: space.l, paddingBottom: space.l },
  corner: { position: 'absolute', right: space.xs, bottom: space.s },
});
