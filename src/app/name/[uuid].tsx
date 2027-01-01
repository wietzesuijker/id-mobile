import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Globe, MessageSquare } from '../../ui/icons';
import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../../api/client';
import type { Agreement } from '../../core/compare';
import { needsDisagreementAnswer } from '../../core/reconcile';
import type { Observation, Taxon } from '../../core/types';
import type { Store } from '../../db/store';
import { useApp, useLive } from '../../ui/app-state';
import { PhotoPanel } from '../../ui/PhotoPanel';
import { PhotoStrip } from '../../ui/PhotoStrip';
import { Button, Input, T } from '../../ui/primitives';
import { Slip, Thumb } from '../../ui/Slip';
import { plainName, TaxonName } from '../../ui/TaxonName';
import { space, TOUCH, useTheme } from '../../ui/theme';
import { couldNot, namedBy, REFUSED } from '../../ui/words';

type Step = { at: 'search' } | { at: 'reveal'; taxon: Taxon; agreement: Agreement } | { at: 'coarser'; taxon: Taxon };

const REVEAL: Record<Agreement, string> = {
  same: 'The same name is already there.',
  finer: 'Yours is more exact than the name on record.',
  coarser: 'The name on record is more exact than yours.',
  different: 'The name on record is something else.',
};

/** Comments typed but not saved, by observation. shortcut: lost when the app is killed, store them if that bites. */
const drafts = new Map<string, string>();

/** Search for a name, answer whatever iNaturalist needs to know about it, save, go back. */
export default function NameScreen() {
  const { uuid, pack, pick } = useLocalSearchParams<{ uuid: string; pack?: string; pick?: string }>();
  const router = useRouter();
  const { store, decide } = useApp();
  const load = useCallback(async (s: Store) => {
    const [observation, blindPick, [from], record, stored] = await Promise.all([
      s.observation(uuid), s.blindPick(uuid), s.packs(pack ?? ''), s.decisionFor(uuid), s.photoUris(),
    ]);
    const before = record?.decision.kind === 'identify' ? record.decision : null;
    return {
      observation, stored,
      blind: !blindPick && !record && from?.blind === true,
      preset: pick ? before : null,
      comment: before?.body ?? '',
    };
  }, [uuid, pack, pick]);
  const data = useLive(load);
  const [step, setStep] = useState<Step | null>(null);
  const [typed, setTyped] = useState(() => drafts.get(uuid));
  const chosen = useRef(false);
  const choosing = useRef(false);
  const [unsaved, setUnsaved] = useState(false);
  // A send can replace the record meanwhile. The name is judged against the one this screen showed.
  const [observation, setObservation] = useState<Observation | null>(null);
  if (!observation && data?.observation) setObservation(data.observation);

  if (!data || !observation) return null;
  const { stored, blind, preset } = data;
  // Coming from a held decision, only the comment shown with it is sent, never a draft from somewhere else.
  const body = step === null && preset ? (preset.body ?? '') : (typed ?? data.comment);
  const setBody = (text: string) => {
    drafts.set(uuid, text);
    setTyped(text);
  };
  const now: Step = step ?? (preset ? { at: 'coarser', taxon: preset.taxon } : { at: 'search' });

  const save = async (taxon: Taxon, disagreement: boolean | null) => {
    if (chosen.current) return;
    chosen.current = true;
    const taken = await decide(observation, {
      kind: 'identify', taxon, disagreement, body: body.trim() || null,
    });
    if (taken) drafts.delete(uuid);
    router.back();
  };
  const settle = (taxon: Taxon) =>
    needsDisagreementAnswer(taxon, observation.taxon) ? setStep({ at: 'coarser', taxon }) : save(taxon, null);
  const choose = async (taxon: Taxon) => {
    if (choosing.current) return;
    choosing.current = true;
    setUnsaved(false);
    try {
      await store.saveTaxa([taxon]);
      const agreement = blind ? (await store.pickBlind(observation, taxon)).agreement : null;
      if (agreement === null) await settle(taxon);
      else setStep({ at: 'reveal', taxon, agreement });
    } catch {
      setUnsaved(true);
    } finally {
      choosing.current = false;
    }
  };

  if (now.at === 'search')
    return <Search observation={observation} stored={stored} packId={pack ?? null} unsaved={unsaved} body={body} onBody={setBody} onChoose={(t) => void choose(t)} />;

  const existing = observation.taxon!;
  const pair = (
    <View style={styles.pair}>
      <Slip tone="tint"><TaxonName taxon={now.taxon} large /><T as="small">Your name</T></Slip>
      <Slip><TaxonName taxon={existing} large /><T as="small">{namedBy(observation.identifications.filter((i) => i.current).reverse())}</T></Slip>
    </View>
  );
  const another = <Button kind="plain" label="Choose another name" onPress={() => setStep({ at: 'search' })} />;

  if (now.at === 'reveal' && now.agreement !== 'coarser')
    return (
      <PhotoPanel
        observation={observation} stored={stored} subject="organism to name" tall
        actions={<><Button label={`Keep ${plainName(now.taxon)}`} testID="keep" onPress={() => void save(now.taxon, null)} />{another}</>}
      >
        <Stack.Screen options={{ title: 'Your name and theirs' }} />
        <T as="title">{REVEAL[now.agreement]}</T>
        {pair}
        {now.agreement === 'different' ? (
          <T tone="quiet">Either of you may be right. Keep yours if the photo supports it.</T>
        ) : null}
      </PhotoPanel>
    );

  const mineName = plainName(now.taxon);
  const theirs = plainName(existing);
  return (
    <PhotoPanel
      observation={observation} stored={stored} subject="organism to name" tall
      actions={
        <>
          <Button kind="tonal" label={`I can only tell it is ${mineName}`} testID="unsure" onPress={() => void save(now.taxon, false)} />
          <Button kind="tonal" label={`It is not ${theirs}`} testID="disagree" onPress={() => void save(now.taxon, true)} />
          {another}
        </>
      }
    >
      <Stack.Screen options={{ title: 'One question' }} />
      <T as="title">Could it still be {theirs}?</T>
      {pair}
      <T tone="quiet">
        Your name is broader than the one on record. iNaturalist treats “not sure” and “wrong” differently: only “wrong” counts against the finer name.
      </T>
    </PhotoPanel>
  );
}

function Search({ observation, stored, packId, unsaved, body, onBody, onChoose }: {
  observation: Observation; stored: Map<number, string>;
  packId: string | null; unsaved: boolean; body: string; onBody: (b: string) => void; onChoose: (t: Taxon) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { api, online } = useApp();
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState<{ query: string; taxa: Taxon[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [commenting, setCommenting] = useState(body !== '');
  const typed = query.trim();
  const look = useCallback(
    async (s: Store) => {
      const taxa = await (typed ? s.searchTaxa(typed, packId) : s.recentTaxa());
      return { taxa, references: await s.references(taxa.map((t) => t.id)) };
    }, [typed, packId],
  );
  const found = useLive(look);
  const local = found?.taxa ?? [];

  const known = new Set(local.map((t) => t.id));
  const extra = remote?.query === typed ? remote.taxa.filter((t) => !known.has(t.id)) : null;
  const everywhere = async () => {
    setSearching(true);
    try {
      setRemote({ query: typed, taxa: await api.searchTaxa(typed) });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      setProblem(e.kind === 'offline' ? 'You are offline, so only names on this phone can be searched.' : couldNot[e.kind]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <View style={styles.search}>
      <PhotoStrip observation={observation} stored={stored} />
      <View style={styles.field}>
        <T as="small" tone="quiet">Common or scientific name</T>
        <Input
          main testID="name-search" autoFocus value={query} onChangeText={(q) => { setQuery(q); setProblem(null); }}
          autoCorrect={false} autoCapitalize="none" accessibilityLabel="Common or scientific name"
        />
      </View>
      {commenting ? (
        <View style={styles.field}>
          <T as="small" tone="quiet">Comment to send with the name</T>
          <Input
            value={body} onChangeText={onBody} multiline accessibilityLabel="Comment to send with the name" testID="comment"
            // iNaturalist refuses a longer one, and only once it is sent.
            maxLength={5000}
            autoFocus={body === ''} style={styles.comment}
          />
        </View>
      ) : (
        <Button kind="plain" icon={MessageSquare} label="Add a comment" testID="add-comment" onPress={() => setCommenting(true)} />
      )}
      {unsaved ? <T tone="warn" accessibilityLiveRegion="polite" testID="unsaved">{REFUSED.unsaved}</T> : null}
      <FlatList
        keyboardDismissMode="on-drag"
        data={[...local, ...(extra ?? [])]} keyExtractor={(t) => String(t.id)} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, space.l) }}
        ListHeaderComponent={!typed && local.length > 0 ? <T as="small" tone="quiet" style={styles.note}>Names you used lately</T> : undefined}
        renderItem={({ item, index }) => {
          const reference = found?.references.get(item.id);
          return (
            <View style={[styles.result, { borderColor: theme.line }]}>
              <Pressable
                accessibilityRole="button" testID={`result-${index}`} onPress={() => onChoose(item)}
                style={({ pressed }) => [styles.name, { backgroundColor: pressed ? theme.tint : 'transparent' }]}
              >
                <TaxonName taxon={item} />
              </Pressable>
              {reference ? (
                <Pressable
                  accessibilityRole="button" accessibilityLabel={`Compare with ${plainName(item)}`} testID={`compare-${index}`}
                  onPress={() => router.push({ pathname: '/compare/[uuid]', params: { uuid: observation.uuid, taxon: item.id } })}
                  style={({ pressed }) => [styles.compare, { opacity: pressed ? 0.8 : 1 }]}
                >
                  <Thumb uri={reference.uri} size={56} />
                </Pressable>
              ) : null}
            </View>
          );
        }}
        ListFooterComponent={
          <View style={styles.footer}>
            {typed && local.length === 0 && !extra ? <T tone="quiet">No name on this phone matches.</T> : null}
            {extra?.length === 0 && local.length === 0 ? <T tone="quiet">iNaturalist has no name like that either.</T> : null}
            {problem ? <T tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
            {typed && !extra && online ? (
              <Button kind="tonal" icon={Globe} label="Search all of iNaturalist" busy={searching} testID="search-all" onPress={() => void everywhere()} />
            ) : null}
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', padding: space.l, paddingBottom: 0, gap: space.s },
  field: { gap: space.xs },
  comment: { minHeight: 72, paddingVertical: space.m, textAlignVertical: 'top' },
  result: { flexDirection: 'row', borderBottomWidth: 1 },
  name: { flex: 1, minHeight: TOUCH, paddingVertical: space.m, justifyContent: 'center' },
  compare: { paddingVertical: space.s, paddingLeft: space.m, justifyContent: 'center' },
  note: { paddingVertical: space.s },
  footer: { gap: space.m, paddingVertical: space.l },
  pair: { gap: space.m },
});
