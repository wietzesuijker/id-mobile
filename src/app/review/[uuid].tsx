import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { needsDisagreementAnswer } from '../../core/reconcile';
import type { Store } from '../../db/store';
import { useApp, useLive } from '../../ui/app-state';
import { ObservationView } from '../../ui/ObservationView';
import { Page } from '../../ui/Page';
import { Button, Empty, Row, T } from '../../ui/primitives';
import { Slip } from '../../ui/Slip';
import { plainName } from '../../ui/TaxonName';
import { HELD } from '../../ui/words';

/** One decision beside the record as it stands now. */
export default function Review() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const router = useRouter();
  const { store, decide } = useApp();
  const load = useCallback(async (s: Store) => {
    const [record, stored] = await Promise.all([s.decisionFor(uuid), s.photoUris()]);
    return { record, stored };
  }, [uuid]);
  const data = useLive(load);
  if (!data) return null;
  const { record, stored } = data;
  if (!record)
    return <Page><Empty title="Nothing to review">You took this one back.</Empty></Page>;

  const { observation, decision, state, reason, detail } = record;
  const name = decision.kind === 'pass' ? 'Passed' : plainName(decision.taxon);
  const change = (pick?: string) =>
    router.push({ pathname: '/name/[uuid]', params: { uuid, ...(pick ? { pick } : {}) } });
  const drop = async () => {
    await store.undo(uuid);
    router.back();
  };
  const confirm = async () => {
    if (decision.kind === 'identify' && needsDisagreementAnswer(decision.taxon, observation.taxon)) return change('mine');
    await decide(observation, decision);
    router.back();
  };

  return (
    <ObservationView
      observation={observation} stored={stored} hidden={false}
      above={
        <Slip tone={reason ? 'warnTint' : 'tint'}>
          {reason ? (
            <>
              <T as="heading" testID="held-reason">{HELD[reason].title}</T>
              <T as="small">{HELD[reason].text}</T>
              {detail ? <T as="small" tone="quiet">iNaturalist said: {detail}</T> : null}
            </>
          ) : null}
          <T as="strong">{decision.kind === 'pass' ? name : `Yours: ${name}`}</T>
          {decision.kind === 'identify' && decision.body ? <T as="small">{decision.body}</T> : null}
        </Slip>
      }
    >
      {state === 'held' && reason !== 'gone' ? (
        <Button label={decision.kind === 'pass' ? 'Try again' : `Still ${name}`} testID="confirm" onPress={() => void confirm()} />
      ) : null}
      {state === 'sending' ? <T tone="quiet">On its way to iNaturalist.</T> : (
        <Row>
          {state !== 'sent' ? <Button kind="plain" label="Take it back" testID="drop" onPress={() => void drop()} /> : null}
          {reason !== 'gone' ? <Button kind="tonal" grow label="Change the name" testID="change" onPress={() => change()} /> : null}
        </Row>
      )}
    </ObservationView>
  );
}
