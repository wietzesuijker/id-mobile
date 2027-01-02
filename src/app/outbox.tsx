import { useFocusEffect, useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, type ReactElement } from 'react';
import { FlatList, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CLIENT_ID } from '../api/session';
import { masked } from '../core/hidden';
import { SENT_SHOWN, type DecisionRecord, type SentName, type Store } from '../db/store';
import { text } from '../text';
import { useApp, useLive, useSentNames, useWaits } from '../ui/app-state';
import { Send } from '../ui/icons';
import { Entry, Tile, useWall } from '../ui/Journal';
import { placeAndDate } from '../ui/ObservationView';
import { Button, Empty, T } from '../ui/primitives';
import { usePictures } from '../ui/questions';
import { plainName } from '../ui/TaxonName';
import { space } from '../ui/theme';
import { day, describe, goesAlone, heard, lostAnswer, written } from '../ui/words';

const tooSaid = ({ result }: SentName) => (result?.kind === 'agreed' ? text.names.tooSaid(result.other.login) : '');

const decisions = async (store: Store) => {
  const [all, hidden] = await Promise.all([store.decisions(), store.hidden()]);
  return all.map((d) => ({ ...d, observation: masked(d.observation, hidden, text.record.someoneHidden) }));
};

/** What became of the names someone gave: to look at again, still to send, and what others said since. */
export default function YourNames() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { store, login, online, sending, pressed, send, lastSend } = useApp();
  const wall = useWall();
  const all = useLive(decisions);
  const names = useSentNames();
  const waits = useWaits();
  const picture = usePictures();
  const news = names?.some((n) => n.unseen) ?? false;
  useFocusEffect(useCallback(() => {
    if (news) void store.resultsSeen().catch(() => {});
  }, [news, store]));
  if (!all || !names || !waits || !picture) return null;

  const held = all.filter((d) => d.state === 'held');
  const ready = all.filter((d) => d.state === 'pending' || d.state === 'sending');
  const asking = ready.filter(waits);
  const going = ready.filter((d) => !waits(d));
  const passed = all.filter((d) => d.state === 'sent' && d.decision.kind === 'pass');
  // A name that is being changed shows once, as the new one.
  const changing = new Set([...held, ...ready].map((d) => d.observation.uuid));
  const sent = names.filter((n) => !changing.has(n.uuid));
  const rest = sent.filter((n) => n.result?.kind !== 'disagreed' && n.result?.kind !== 'finer');
  const finished = rest.filter((n) => n.finished && n.result?.kind !== 'withdrawn');
  const agreed = rest.filter((n) => !finished.includes(n) && n.result?.kind === 'agreed');
  const quiet = rest.filter((n) => !finished.includes(n) && n.result?.kind !== 'agreed');

  const review = (uuid: string) => () => router.push({ pathname: '/review/[uuid]', params: { uuid } });
  /** A record whose group was removed is only on iNaturalist. */
  const open = (n: SentName) => n.record ? review(n.uuid)
    : online ? () => void openBrowserAsync(`https://www.inaturalist.org/observations/${n.id}`) : undefined;
  const decided = (d: DecisionRecord, line: string, small = false) => (
    <Tile
      key={d.observation.uuid} testID={`decision-${d.state}`} photo={d.observation.photos[0]} picture={picture} quiet={small}
      title={describe(d.decision)} line={line} onPress={review(d.observation.uuid)}
    />
  );
  const tile = (n: SentName, line: string, small = false) => (
    <Tile
      key={n.uuid} testID={`sent-${n.result?.kind ?? 'waiting'}`} photo={n.photo ?? undefined} picture={picture} quiet={small}
      title={plainName(n.taxon)} line={line} onPress={open(n)}
    />
  );

  const unsent = (d: DecisionRecord) => decided(d, lostAnswer(d, sending)?.title
    ?? (d.state === 'sending' ? text.names.sending : d.observation.place || d.observation.observer));

  const rows: ReactElement[] = [
    ...held.map((d) => (
      <Entry
        key={d.observation.uuid} testID="decision-held" photo={d.observation.photos[0]} picture={picture} taxon={d.observation.taxon} where={placeAndDate(d.observation)}
        title={text.held[d.reason!].title} label={text.names.photoAgain} action={text.lookAgain} onPress={review(d.observation.uuid)}
      >
        <T>{text.names.notSentYet(d.decision.kind === 'pass' ? text.noNameGiven : text.names.youSaid(describe(d.decision)))}</T>
      </Entry>
    )),
    ...(asking.length ? [<Title key="ready">{CLIENT_ID ? text.readyToSend : text.onThisPhone}</Title>] : []),
    ...wall('ready', asking.map(unsent)),
    ...(going.length ? [<Title key="going">{text.names.onTheWay}</Title>] : []),
    ...wall('going', going.map(unsent)),
    ...sent.flatMap((n) => {
      const since = n.result;
      if (since?.kind !== 'disagreed' && since?.kind !== 'finer') return [];
      const { other } = since;
      return (
        <Entry
          key={n.uuid} testID={`sent-${since.kind}`} photo={n.photo ?? undefined} picture={picture} taxon={n.taxon}
          where={n.record ? placeAndDate(n.record) : undefined} title={heard(n.taxon, since)} label={text.names.photoNamed(plainName(n.taxon))}
          action={n.record ? text.names.seeRecord : text.names.seeOnINaturalist} onPress={open(n)}
        >
          {other.body ? <T>{text.names.wrote(other.login)} <T dir="auto">{written(other.body)}</T></T> : null}
          <T>
            {since.kind === 'disagreed' ? text.names.whichFits
              : text.names.oneStepCloser(plainName(n.taxon))}
          </T>
          <T as="small" tone="quiet">{text.names.saidSo(other.login, day(other.createdAt))}</T>
          {open(n) ? null : <T as="small">{text.names.connectToSee}</T>}
        </Entry>
      );
    }),
    ...(finished.length ? [<Title key="finished">{text.names.finished}</Title>] : []),
    ...wall('finished', finished.map((n) => tile(n, tooSaid(n))), 'large'),
    ...(agreed.length ? [<Title key="agreed">{text.names.othersAgreed}</Title>] : []),
    ...wall('agreed', agreed.map((n) => tile(n, tooSaid(n)))),
    ...(quiet.length + passed.length ? [<Title key="quiet">{sent.length > quiet.length ? text.names.alsoSent : text.names.sent}</Title>] : []),
    ...wall('quiet', [
      ...quiet.map((n) => tile(n, n.result ? (n.result.kind === 'waiting' ? text.names.noNews : text.names.withdrawn)
        : text.names.sentOn(day(new Date(n.sentAt).toISOString())), true)),
      ...passed.map((d) => decided(d, text.sent, true)),
    ], 'small'),
    ...(names.length >= SENT_SHOWN
      ? [<T key="older" as="small" tone="quiet" style={styles.title}>{text.names.onlyLatest(SENT_SHOWN)}</T>] : []),
  ];

  const outcome = lastSend && !pressed
    ? [
        lastSend.sent > 0 ? text.names.wereSent(lastSend.sent) : null,
        lastSend.held > 0 ? text.names.wereHeld(lastSend.held) : null,
        lastSend.unsure > 0 ? (asking.length ? text.names.unsurePress : text.names.unsure)(lastSend.unsure) : null,
        lastSend.stopped ? text.sendStopped[lastSend.stopped] : null,
      ].filter(Boolean).join(' ')
    : '';
  const bar = [
    outcome ? <T key="outcome" accessibilityLiveRegion="polite" testID="outcome">{outcome}</T> : null,
    going.length > 0 ? <T key="going" testID="going">{text.sentence(goesAlone(going.length, online))}</T> : null,
    asking.length > 0 ? (
      !CLIENT_ID ? (
        <T key="next" testID="waiting">{text.names.cannotSend(asking.length)}</T>
      ) : !online ? (
        <T key="next" testID="waiting">{text.names.offline(asking.length)}</T>
      ) : login ? (
        <Button key="next" icon={Send} testID="send" busy={pressed} onPress={() => void send()} label={text.names.sendAs(ready.length, login)} />
      ) : (
        <View key="next" style={styles.next}>
          <T testID="waiting">{text.names.needsAccount(asking.length)}</T>
          <Button label={text.names.signInToSend(asking.length)} testID="sign-in-to-send" onPress={() => router.push('/settings')} />
        </View>
      )
    ) : sent.length > 0 && CLIENT_ID && !login ? (
      <Button key="next" kind="tonal" label={text.names.signInToSee} onPress={() => router.push('/settings')} />
    ) : null,
  ].filter(Boolean);
  const bottom = Math.max(insets.bottom, space.l);

  return (
    <View style={styles.page}>
      <FlatList
        data={rows} keyExtractor={(row) => row.key!} renderItem={({ item }) => item}
        tabIndex={Platform.OS === 'web' ? 0 : undefined}
        contentContainerStyle={bar.length ? null : { paddingBottom: bottom }}
        ListEmptyComponent={
          <View style={styles.title}>
            <Empty title={text.names.nothing} action={<Button label={text.names.find} onPress={() => router.dismissTo('/')} />}>
              {CLIENT_ID ? text.names.showUpSent : text.names.showUp}
            </Empty>
          </View>
        }
      />
      {bar.length ? <View style={[styles.bar, { paddingBottom: bottom }]}>{bar}</View> : null}
    </View>
  );
}

const Title = ({ children }: { children: string }) => <T as="title" style={styles.title}>{children}</T>;

const styles = StyleSheet.create({
  page: { flex: 1 },
  title: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.m },
  next: { gap: space.m },
  bar: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: space.l, paddingTop: space.m, gap: space.m },
});
