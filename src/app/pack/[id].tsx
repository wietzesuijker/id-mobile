import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Check, ChevronLeft, ChevronRight, PenLine, Undo2 } from '../../ui/icons';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import type { Decision, Observation } from '../../core/types';
import type { Store } from '../../db/store';
import { useApp, useLive } from '../../ui/app-state';
import { ObservationView } from '../../ui/ObservationView';
import { Page } from '../../ui/Page';
import { Actions, Button, Empty, IconButton, Row, T } from '../../ui/primitives';
import { Slip } from '../../ui/Slip';
import { plainName } from '../../ui/TaxonName';
import { describe, HELD, lostAnswer, REFUSED } from '../../ui/words';

/** A second tap meant for the last observation must not decide the next one unseen. */
const SETTLE_MS = 400;

export default function PackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const focused = useIsFocused();
  const { last, refused, sending, decide, undo } = useApp();
  const load = useCallback(async (store: Store) => {
    const [[pack], observations, decisions, stored, picked] = await Promise.all([
      store.packs(id), store.observations(id), store.packDecisions(id), store.photoUris(),
      store.blindPicked(),
    ]);
    return {
      pack, observations, stored, picked,
      decided: new Map(decisions.map((d) => [d.observation.uuid, d])),
    };
  }, [id]);
  const data = useLive(load);
  const [at, setAt] = useState<string | null>(null);
  const [handled, setHandled] = useState(last);

  const observations = data?.observations ?? [];
  const firstOpen = (from: number) => {
    const order = [...observations.slice(from), ...observations.slice(0, from)];
    return order.find((o) => !data?.decided.has(o.uuid) && o.uuid !== last?.uuid) ?? null;
  };

  // A new decision moves on to the next undecided observation. Undo comes back to the one undone.
  if (data && last !== handled) {
    setHandled(last);
    if (last) setAt(firstOpen(observations.findIndex((o) => o.uuid === last.uuid) + 1)?.uuid ?? 'done');
    else if (handled) setAt(handled.uuid);
  }

  const position = at ? observations.findIndex((o) => o.uuid === at) : -1;
  const shown: Observation | null = at === 'done' ? null : (observations[position] ?? firstOpen(0));
  const index = shown ? observations.indexOf(shown) : -1;
  const uuid = shown?.uuid ?? '';

  const go = (by: number) => {
    const next = observations[index + by];
    if (next) setAt(next.uuid);
  };
  /** The record and its photos: a download can replace a photo while it is being looked at. */
  const sight = [uuid, ...(shown?.photos ?? []).map((p) => p.id)].join();
  const settling = useRef(true);
  useLayoutEffect(() => {
    settling.current = true;
    const timer = setTimeout(() => { settling.current = false; }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [sight]);
  const act = async (decision: Decision) => {
    if (!shown || settling.current) return;
    settling.current = true;
    if (Platform.OS !== 'web') void Haptics.selectionAsync();
    if (!(await decide(shown, decision))) settling.current = false;
  };
  const name = () => shown && router.push({ pathname: '/name/[uuid]', params: { uuid: shown.uuid, pack: id } });

  const mine = data?.decided.get(uuid);
  // The record moved against this one, and only the review screen shows how.
  const held = mine?.reason ?? null;
  const hidden = data?.pack?.blind === true && !data.picked.has(uuid) && !data.decided.has(uuid);
  const canAgree = !hidden && !held && shown?.taxon != null;
  const agree = () => shown?.taxon && void act({ kind: 'identify', taxon: shown.taxon, disagreement: null, body: null });
  const pass = () => void act({ kind: 'pass' });

  useEffect(() => {
    if (Platform.OS !== 'web' || !focused) return;
    const keys: Record<string, () => unknown> = {
      a: () => canAgree && agree(), i: () => !held && name(), r: () => !held && pass(), ArrowLeft: () => go(-1), ArrowRight: () => go(1),
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return;
      const run = keys[e.key];
      if (run) { e.preventDefault(); run(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!data) return null;
  if (!data.pack)
    return <Page><Empty title="This pack is gone">It was deleted from this phone.</Empty></Page>;

  const lastOne = last && data.decided.get(last.uuid);
  const undoRow = refused && [uuid, last?.uuid].includes(refused.uuid) ? (
    <T as="small" tone="warn" accessibilityLiveRegion="polite" testID="refused">{REFUSED[refused.why]}</T>
  ) : last && lastOne?.state === 'pending' && lastOne.cutOff === null ? (
    <View key={last.uuid} accessibilityLiveRegion="polite">
      <Row>
        <T as="small" style={{ flex: 1 }} numberOfLines={2}>Last one: {describe(last.decision)}. Not sent.</T>
        <Button kind="plain" label="Undo" icon={Undo2} testID="undo" onPress={() => void undo()} />
      </Row>
    </View>
  ) : null;

  if (data.pack.total === 0)
    return (
      <Page bar={undoRow}>
        <Stack.Screen options={{ title: data.pack.label }} />
        <Empty title="Nothing left in this pack">Its photos are no longer on iNaturalist.</Empty>
      </Page>
    );

  if (!shown)
    return (
      <Page bar={undoRow}>
        <Stack.Screen options={{ title: data.pack.label }} />
        <Empty
          title={`All ${data.pack.total} done`}
          action={<Button label="Open the outbox" testID="to-outbox" onPress={() => router.replace('/outbox')} />}
        >
          Your names are saved on this phone. They go to iNaturalist when you send them.
        </Empty>
        <Button kind="tonal" label="Look through them again" onPress={() => setAt(observations[0]?.uuid ?? null)} />
      </Page>
    );

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: `${index + 1} of ${observations.length}`,
          headerRight: () => (
            <Row>
              <IconButton icon={ChevronLeft} label="Previous observation" disabled={index === 0} onPress={() => go(-1)} />
              <IconButton
                icon={ChevronRight} label="Next observation" testID="next" disabled={index === observations.length - 1}
                onPress={() => go(1)}
              />
            </Row>
          ),
        }}
      />
      <ObservationView
        observation={shown} stored={data.stored} hidden={hidden}
        above={mine ? (
          <Slip tone={held ? 'warnTint' : 'tint'}>
            <T as="strong">{describe(mine.decision)}</T>
            <T as="small">
              {held ? HELD[held].title : mine.state === 'sent' ? 'You sent this'
                : lostAnswer(mine, sending)?.title ?? 'You chose this. Not sent yet'}
            </T>
          </Slip>
        ) : null}
      >
        {undoRow}
        {held ? (
          <Button
            label="Check this one" testID="to-review"
            onPress={() => router.push({ pathname: '/review/[uuid]', params: { uuid } })}
          />
        ) : <Actions>
          <Button kind="plain" label="Pass" testID="pass" onPress={pass} hint="Marks it reviewed without a name" />
          <Button kind={canAgree ? 'tonal' : 'filled'} label="Name it" icon={PenLine} grow testID="name-it" onPress={name} />
          {canAgree ? (
            <Button
              label="Agree" icon={Check} grow testID="agree" onPress={agree}
              accessibilityLabel={`Agree with ${plainName(shown.taxon!)}`}
            />
          ) : null}
        </Actions>}
      </ObservationView>
    </View>
  );
}
