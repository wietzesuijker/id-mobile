import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { credit } from '../../core/photo';
import { needsDisagreementAnswer } from '../../core/reconcile';
import type { Observation, Taxon } from '../../core/types';
import type { Store } from '../../db/store';
import { openPhoto } from '../../platform/photos';
import { useApp, useLive } from '../../ui/app-state';
import { NameSearch } from '../../ui/NameSearch';
import { Actions, Button, T } from '../../ui/primitives';
import { RecordStand } from '../../ui/RecordStand';
import { ENOUGH, takenFor } from '../../ui/taken';
import { Among, plainName, TaxonName } from '../../ui/TaxonName';
import { space, useLayout, useTheme } from '../../ui/theme';
import { namedBy, suggestedTo } from '../../ui/words';

type Step = { at: 'search' } | { at: 'reveal' | 'coarser'; taxon: Taxon };

/** Comments typed but not saved, by observation. shortcut: lost when the app is killed, store them if that bites. */
const drafts = new Map<string, string>();

/** Search for a name, answer whatever iNaturalist needs to know about it, save, go back. */
export default function NameScreen() {
  const { uuid, pack, pick } = useLocalSearchParams<{ uuid: string; pack?: string; pick?: string }>();
  const router = useRouter();
  const { store, decide, release } = useApp();
  // Picked on the screen underneath, which leaves only the question about it.
  const [picked] = useState(() => (pick === 'feed' ? takenFor(uuid) : null));
  const load = useCallback(async (s: Store) => {
    const [observation, blindPick, near, record] = await Promise.all([
      s.observation(uuid), s.blindPick(uuid), s.nearby(uuid), s.decisionFor(uuid),
    ]);
    const before = record?.decision.kind === 'identify' ? record.decision : null;
    return {
      observation,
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
  const { blind, few, preset } = data;
  // Coming from a held decision, only the comment shown with it is sent, never a draft from somewhere else.
  const body = step === null && preset ? (preset.body ?? '') : (typed ?? data.comment);
  const setBody = (text: string) => {
    drafts.set(uuid, text);
    setTyped(text);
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
    // Undo is on the naming screen, and this answer was not given from there.
    if (taken && !pack) release();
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
  const by = namedBy(observation.identifications.filter((i) => i.current).reverse());
  const another = (kind: 'plain' | 'tonal') => (
    <Button kind={kind} grow={kind === 'tonal'} label="Choose another name" testID="another" onPress={() => setStep({ at: 'search' })} />
  );

  if (now.at === 'reveal')
    return (
      <Asked
        observation={observation} title="Two names" question="You see it differently"
        actions={
          <Actions>
            <Button kind="tonal" grow label={`Keep ${plainName(now.taxon)}`} testID="keep" onPress={() => void save(now.taxon, null)} />
            {another('tonal')}
          </Actions>
        }
      >
        <T style={styles.words}>You and the first name differ. That is worth knowing. Keep yours only if the photo shows it.</T>
        <Two>
          <Half taxon={now.taxon} by="Your name" />
          <Half taxon={existing} by={by} from={suggestedTo(observation, existing)} />
        </Two>
      </Asked>
    );

  const theirs = plainName(existing);
  return (
    <Asked observation={observation} title="One question" question={`Could it still be ${theirs}?`} actions={another('plain')}>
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
function Half({ taxon, by, from }: { taxon: Taxon; by: string; from?: string | null }) {
  const theme = useTheme();
  const load = useCallback((s: Store) => s.references([taxon.id]), [taxon.id]);
  const reference = useLive(load)?.get(taxon.id);
  return (
    <View style={[styles.half, { backgroundColor: theme.tint }]}>
      <View style={styles.cell}>
        <TaxonName taxon={taxon} large />
        <T as="small">{by}</T>
        {from ? <T as="small">{from}</T> : null}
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
