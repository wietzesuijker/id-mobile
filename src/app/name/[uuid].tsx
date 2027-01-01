import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Agreement } from '../../core/compare';
import { credit } from '../../core/photo';
import { needsDisagreementAnswer } from '../../core/reconcile';
import type { Observation, Taxon } from '../../core/types';
import type { Store } from '../../db/store';
import { openPhoto } from '../../platform/photos';
import { useApp, useLive } from '../../ui/app-state';
import { NameSearch } from '../../ui/NameSearch';
import { Button, T } from '../../ui/primitives';
import { RecordStand } from '../../ui/RecordStand';
import { Among, plainName, TaxonName } from '../../ui/TaxonName';
import { space, useLayout, useTheme } from '../../ui/theme';
import { namedBy } from '../../ui/words';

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
    const [observation, blindPick, [from], record] = await Promise.all([
      s.observation(uuid), s.blindPick(uuid), s.packs(pack ?? ''), s.decisionFor(uuid),
    ]);
    const before = record?.decision.kind === 'identify' ? record.decision : null;
    return {
      observation,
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
  const { blind, preset } = data;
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
    return (
      <NameSearch
        observation={observation} packId={pack ?? null} blind={blind} unsaved={unsaved}
        body={body} onBody={setBody} onChoose={(t) => void choose(t)}
      />
    );

  const existing = observation.taxon!;
  const by = namedBy(observation.identifications.filter((i) => i.current).reverse());
  const another = <Button kind="plain" label="Choose another name" onPress={() => setStep({ at: 'search' })} />;

  if (now.at === 'reveal' && now.agreement !== 'coarser')
    return (
      <Asked
        observation={observation} title="Your name and theirs" question={REVEAL[now.agreement]}
        actions={<><Button label={`Keep ${plainName(now.taxon)}`} testID="keep" onPress={() => void save(now.taxon, null)} />{another}</>}
      >
        <Two>
          <Half taxon={now.taxon} by="Your name" />
          <Half taxon={existing} by={by} />
        </Two>
        {now.agreement === 'different' ? (
          <T style={styles.words}>Either of you may be right. Keep yours if the photo supports it.</T>
        ) : null}
      </Asked>
    );

  const theirs = plainName(existing);
  return (
    <Asked observation={observation} title="One question" question={`Could it still be ${theirs}?`} actions={another}>
      <View style={styles.words}>
        <TaxonName taxon={existing} />
        <T as="small" tone="quiet">{by}</T>
      </View>
      <Two>
        <Answer testID="unsure" onPress={() => void save(now.taxon, false)}>
          <T as="strong">Maybe. I am only sure it is <Among taxon={now.taxon} /></T>
          <T as="small">Does not count against {theirs}</T>
        </Answer>
        <Answer testID="disagree" onPress={() => void save(now.taxon, true)}>
          <T as="strong">No. It is <Among taxon={now.taxon} />, but not {theirs}</T>
          <T as="small">Counts against {theirs}</T>
        </Answer>
      </Two>
    </Asked>
  );
}

/** The record's photo, one thing to say or ask about its name, and what can be done. */
function Asked({ observation, title, question, actions, children }: {
  observation: Observation; title: string; question: string; actions: ReactNode; children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <RecordStand observation={observation} title={title}>
      <ScrollView contentContainerStyle={styles.asked} tabIndex={Platform.OS === 'web' ? 0 : undefined}>
        <T as="title" style={styles.words}>{question}</T>
        {children}
      </ScrollView>
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.m) }]}>{actions}</View>
    </RecordStand>
  );
}

/** Two cells of the same size. */
function Two({ children }: { children: ReactNode }) {
  return <View style={[styles.two, useLayout().stack && styles.stacked]}>{children}</View>;
}

/** One of the two names, with a photo of the species when this phone has one. */
function Half({ taxon, by }: { taxon: Taxon; by: string }) {
  const theme = useTheme();
  const load = useCallback((s: Store) => s.references([taxon.id]), [taxon.id]);
  const reference = useLive(load)?.get(taxon.id);
  return (
    <View style={[styles.half, { backgroundColor: theme.tint }]}>
      <View style={styles.cell}>
        <TaxonName taxon={taxon} large />
        <T as="small">{by}</T>
      </View>
      {reference ? (
        <>
          <Image
            source={openPhoto(reference.uri)} style={styles.photo} contentFit="cover" cachePolicy="memory"
            accessibilityLabel={`Another photo of ${plainName(taxon)}`}
          />
          <T as="small" tone="quiet" style={styles.cell}>{credit(reference.photo)}</T>
        </>
      ) : null}
    </View>
  );
}

function Answer({ testID, onPress, children }: { testID: string; onPress: () => void; children: ReactNode }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button" testID={testID} onPress={onPress}
      style={({ pressed }) => [styles.half, styles.cell, { backgroundColor: pressed ? theme.press : theme.tint }]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  asked: { gap: space.m, paddingVertical: space.s },
  words: { paddingHorizontal: space.l },
  two: { flexDirection: 'row', gap: 2 },
  stacked: { flexDirection: 'column' },
  half: { flex: 1, justifyContent: 'space-between' },
  photo: { width: '100%', aspectRatio: 4 / 3 },
  cell: { gap: space.xs, paddingHorizontal: space.l, paddingVertical: space.m },
  bar: { paddingHorizontal: space.l, paddingTop: space.s, gap: space.xs },
});
