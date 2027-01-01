import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { needsDisagreementAnswer } from '../../core/reconcile';
import type { Store } from '../../db/store';
import { useApp, useLive } from '../../ui/app-state';
import { Given, ObservationView } from '../../ui/ObservationView';
import { Page } from '../../ui/Page';
import { Actions, Button, Empty, T } from '../../ui/primitives';
import { Slip } from '../../ui/Slip';
import { describe, HELD, lostAnswer, REFUSED } from '../../ui/words';

/** One decision beside the record as it stands now. */
export default function Review() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const router = useRouter();
  const { decide, drop, refused, sending } = useApp();
  const load = useCallback(async (s: Store) => {
    const [record, stored] = await Promise.all([s.decisionFor(uuid), s.photoUris()]);
    return { record, stored };
  }, [uuid]);
  const data = useLive(load);
  if (!data) return null;
  const { record, stored } = data;
  if (!record)
    return <Page><Empty title="Nothing to review">You took this one back.</Empty></Page>;

  const { observation, decision, state, reason, detail, seen } = record;
  const lost = lostAnswer(record, sending);
  const name = describe(decision);
  const unseen = reason ? observation.identifications.filter((i) => i.current && !seen.identifications.includes(i.uuid)).reverse() : [];
  const change = (pick?: string) =>
    router.push({ pathname: '/name/[uuid]', params: { uuid, ...(pick ? { pick } : {}) } });
  const takeBack = async () => {
    if (await drop(uuid)) router.back();
  };
  const confirm = async () => {
    if (decision.kind === 'identify' && needsDisagreementAnswer(decision.taxon, observation.taxon)) return change('mine');
    if (await decide(observation, decision)) router.back();
  };

  return (
    <ObservationView
      observation={observation} stored={stored} hidden={false}
      above={
        <Slip tone={reason ? 'warnTint' : 'tint'}>
          {reason ? <T as="heading" testID="held-reason">{HELD[reason].title}</T> : null}
          <T as="strong">{decision.kind === 'pass' ? name : `Yours: ${name}`}</T>
          {decision.kind === 'identify' && decision.body ? <T as="small">{decision.body}</T> : null}
          {unseen.map((i) => <Given key={i.uuid} identification={i} />)}
          {reason ? <T as="small">{HELD[reason].text}</T> : null}
          {lost ? (
            <View testID="maybe-sent"><T as="strong">{lost.title}</T><T as="small">{lost.text}</T></View>
          ) : null}
          {detail ? <T as="small">iNaturalist said: {detail}</T> : null}
        </Slip>
      }
    >
      {refused?.uuid === uuid ? <T as="small" tone="warn" accessibilityLiveRegion="polite">{REFUSED[refused.why]}</T> : null}
      {state === 'held' && reason !== 'gone' ? (
        <Button kind="tonal" label={decision.kind === 'pass' ? 'Try again' : `Still ${name}`} testID="confirm" onPress={() => void confirm()} />
      ) : null}
      {state === 'sending' ? (sending ? <T tone="quiet">On its way to iNaturalist.</T> : null) : (
        <Actions>
          {state !== 'sent' ? <Button kind="plain" label="Take it back" testID="drop" onPress={() => void takeBack()} /> : null}
          {reason !== 'gone' ? <Button kind="tonal" grow label="Change the name" testID="change" onPress={() => change()} /> : null}
        </Actions>
      )}
    </ObservationView>
  );
}
