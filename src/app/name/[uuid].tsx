import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { masked } from '../../core/hidden';
import { credit } from '../../core/photo';
import { needsDisagreementAnswer } from '../../core/reconcile';
import type { Observation, Taxon } from '../../core/types';
import type { Store } from '../../db/store';
import { openPhoto } from '../../platform/photos';
import { text } from '../../text';
import { useApp, useLive } from '../../ui/app-state';
import { NameSearch } from '../../ui/NameSearch';
import { Actions, Button, T } from '../../ui/primitives';
import { RecordStand } from '../../ui/RecordStand';
import { ENOUGH, takenFor } from '../../ui/taken';
import { Among, plainName, TaxonName } from '../../ui/TaxonName';
import { space, useLayout, useTheme } from '../../ui/theme';
import { namedBy, suggestedTo } from '../../ui/words';

type Step = { at: 'search' } | { at: 'reveal' | 'coarser'; taxon: Taxon };

/** Comments typed but not saved, by observation. shortcut: lost when the app is killed or its language changes, store them if that bites. */
const drafts = new Map<string, string>();

/** Search for a name, answer whatever iNaturalist needs to know about it, save, go back. */
export default function NameScreen() {
  const { uuid, pack, pick } = useLocalSearchParams<{ uuid: string; pack?: string; pick?: string }>();
  const router = useRouter();
  const { store, decide } = useApp();
  // Picked on the screen underneath, which leaves only the question about it.
  const [picked] = useState(() => (pick === 'feed' ? takenFor(uuid) : null));
  const load = useCallback(async (s: Store) => {
    const [observation, blindPick, near, record, hidden] = await Promise.all([
      s.observation(uuid), s.blindPick(uuid), s.nearby(uuid), s.decisionFor(uuid), s.hidden(),
    ]);
    const before = record?.decision.kind === 'identify' ? record.decision : null;
    return {
      observation, hidden,
      blind: !blindPick && !record,
      /** Too few species near a record would give the hidden name away. */
      few: (near?.species.length ?? 0) < ENOUGH,
      preset: pick === 'mine' ? before : null,
      comment: before?.body ?? '',
    };
  }, [uuid, pick]);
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
  const { blind, few, preset, hidden } = data;
  // Coming from a held decision, only the comment shown with it is sent, never a draft from somewhere else.
  const body = step === null && preset ? (preset.body ?? '') : (typed ?? data.comment);
  const setBody = (words: string) => {
    drafts.set(uuid, words);
    setTyped(words);
  };
  const ask = (taxon: Taxon): Step => ({ at: needsDisagreementAnswer(taxon, observation.taxon) ? 'coarser' : 'reveal', taxon });
  const now: Step = step ?? (preset ? { at: 'coarser', taxon: preset.taxon } : picked ? ask(picked) : { at: 'search' });

  const save = async (taxon: Taxon, disagreement: boolean | null) => {
    if (chosen.current) return;
    chosen.current = true;
    const taken = await decide(observation, {
      kind: 'identify', taxon, disagreement, body: body.trim() || null,
    });
    if (taken) drafts.delete(uuid);
    router.back();
  };
  const choose = async (taxon: Taxon) => {
    if (choosing.current) return;
    choosing.current = true;
    setUnsaved(false);
    try {
      await store.saveTaxa([taxon]);
      const differs = blind && (await store.pickBlind(observation, taxon)).agreement === 'different';
      if (differs || needsDisagreementAnswer(taxon, observation.taxon)) setStep(ask(taxon));
      else await save(taxon, null);
    } catch {
      setUnsaved(true);
    } finally {
      choosing.current = false;
    }
  };

  if (now.at === 'search')
    return (
      <NameSearch
        observation={observation} packId={pack ?? null} blind={blind && few} unsaved={unsaved}
        body={body} onBody={setBody} onChoose={(t) => void choose(t)}
      />
    );

  const existing = observation.taxon!;
  const by = namedBy(masked(observation, hidden, text.record.someoneHidden).identifications.filter((i) => i.current).reverse());
  const another = (kind: 'plain' | 'tonal') => (
    <Button kind={kind} grow={kind === 'tonal'} label={text.name.chooseAnother} testID="another" onPress={() => setStep({ at: 'search' })} />
  );

  if (now.at === 'reveal')
    return (
      <Asked
        observation={observation} title={text.titles.twoNames} question={text.name.differently}
        actions={
          <Actions>
            <Button kind="tonal" grow label={text.name.keep(plainName(now.taxon))} testID="keep" onPress={() => void save(now.taxon, null)} />
            {another('tonal')}
          </Actions>
        }
      >
        <T style={styles.words}>{text.name.keepIfShown}</T>
        <Two>
          <Half taxon={now.taxon} by={text.yourName} />
          <Half taxon={existing} by={by} from={suggestedTo(observation, existing)} />
        </Two>
      </Asked>
    );

  const theirs = plainName(existing);
  return (
    <Asked observation={observation} title={text.titles.oneQuestion} question={text.name.couldItBe(theirs)} actions={another('plain')}>
      <View style={styles.words}>
        <TaxonName taxon={existing} />
        <T as="small" tone="quiet">{by}</T>
      </View>
      <Two>
        <Answer testID="unsure" onPress={() => void save(now.taxon, false)}>
          <T as="strong"><Among taxon={now.taxon} say={text.name.maybe} /></T>
          <T as="small">{text.name.notAgainst(theirs)}</T>
        </Answer>
        <Answer testID="disagree" onPress={() => void save(now.taxon, true)}>
          <T as="strong"><Among taxon={now.taxon} say={(level) => text.name.no(level, theirs)} /></T>
          <T as="small">{text.name.against(theirs)}</T>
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

/** Two cells of the same size, or one above the other at large text, each as high as its words. */
function Two({ children }: { children: ReactNode }) {
  return <View style={[styles.two, useLayout().stack && styles.stacked]}>{children}</View>;
}

/** One of the two names, with a photo of the species when this phone has one. */
function Half({ taxon, by, from }: { taxon: Taxon; by: string; from?: string | null }) {
  const theme = useTheme();
  const { stack } = useLayout();
  const load = useCallback((s: Store) => s.references([taxon.id]), [taxon.id]);
  const reference = useLive(load)?.get(taxon.id);
  return (
    <View style={[!stack && styles.half, { backgroundColor: theme.tint }]}>
      {reference ? (
        <Image
          source={openPhoto(reference.uri)} style={styles.photo} contentFit="cover" cachePolicy="memory"
          accessibilityLabel={text.round.anotherPhoto(plainName(taxon))}
        />
      ) : null}
      <View style={styles.cell}>
        <TaxonName taxon={taxon} large />
        <T as="small">{by}</T>
        {from ? <T as="small">{from}</T> : null}
        {reference ? <T as="small" tone="quiet">{credit(reference.photo)}</T> : null}
      </View>
    </View>
  );
}

function Answer({ testID, onPress, children }: { testID: string; onPress: () => void; children: ReactNode }) {
  const theme = useTheme();
  const { stack } = useLayout();
  return (
    <Pressable
      accessibilityRole="button" testID={testID} onPress={onPress}
      style={({ pressed }) => [!stack && styles.half, styles.cell, { backgroundColor: pressed ? theme.press : theme.tint }]}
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
  half: { flex: 1 },
  photo: { width: '100%', aspectRatio: 4 / 3 },
  cell: { gap: space.xs, paddingHorizontal: space.l, paddingVertical: space.m },
  bar: { paddingHorizontal: space.l, paddingTop: space.s, gap: space.xs },
});
