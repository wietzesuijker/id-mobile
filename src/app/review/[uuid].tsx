import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import { CLIENT_ID } from '../../api/session';
import { masked, maskedSince } from '../../core/hidden';
import { needsDisagreementAnswer } from '../../core/reconcile';
import type { Store } from '../../db/store';
import { text } from '../../text';
import { useApp, useLive, useWaits } from '../../ui/app-state';
import { Given, ObservationView } from '../../ui/ObservationView';
import { Page } from '../../ui/Page';
import { Actions, Button, Empty, T } from '../../ui/primitives';
import { useGround, usePictures } from '../../ui/questions';
import { Stand } from '../../ui/Stand';
import { plainName } from '../../ui/TaxonName';
import { space, themeOf } from '../../ui/theme';
import { describe, heard, lostAnswer } from '../../ui/words';

/** One name beside the record as it stands now. */
export default function Review() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const router = useRouter();
  const night = useColorScheme() === 'dark';
  const { decide, drop, refused, sending } = useApp();
  const load = useCallback(async (s: Store) => {
    const [record, observation, names, stored, hidden] = await Promise.all([
      s.decisionFor(uuid), s.observation(uuid), s.sentNames(), s.photoUris(), s.hidden(),
    ]);
    return { record, observation, sent: names.find((n) => n.uuid === uuid), stored, hidden };
  }, [uuid]);
  const data = useLive(load);
  const waits = useWaits();
  const picture = usePictures();
  const photo = data?.observation?.photos[0];
  const ground = useGround(photo, photo && picture?.(photo, 'large'), data?.observation?.taxon);
  if (!data || !waits || !picture) return null;
  const { record, observation, sent, stored, hidden } = data;
  const since = !record || record.state === 'sent' ? maskedSince(sent?.result ?? null, hidden, text.record.someoneHidden) : null;
  const heardFrom = since && 'other' in since ? since : null;
  if (!observation || (!record && !sent))
    return <Page><Empty title={text.review.nothing}>{text.review.nothingText}</Empty></Page>;

  const shown = masked(observation, hidden, text.record.someoneHidden);
  const { decision, state, reason = null, detail, seen } = record ?? {};
  const lost = record && lostAnswer(record, sending);
  const name = decision ? describe(decision) : null;
  const said = decision?.kind === 'pass' ? text.noNameGiven : text.names.youSaid(name ?? plainName(sent!.taxon));
  const unseen = reason ? shown.identifications.filter((i) => i.current && !seen?.identifications.includes(i.uuid)).reverse() : [];
  const change = (pick?: string) =>
    router.push({ pathname: '/name/[uuid]', params: { uuid, ...(pick ? { pick } : {}) } });
  const takeBack = async () => {
    if (await drop(uuid)) router.back();
  };
  const confirm = async () => {
    if (!decision) return;
    if (decision.kind === 'identify' && needsDisagreementAnswer(decision.taxon, observation.taxon)) return change('mine');
    if (!(await decide(observation, decision))) return;
    router.back();
  };
  const title = reason ? text.held[reason].title
    : heardFrom && sent ? heard(sent.taxon, heardFrom)
    : lost ? lost.title
    : state === 'pending' ? (waits(record!) ? (CLIENT_ID ? text.readyToSend : text.onThisPhone) : text.review.byItself) : state === 'sending' ? text.onItsWay : text.sentToINaturalist;
  const theme = themeOf(ground, night);

  return (
    <Stand colour={ground} screen style={styles.fill}>
      <Stack.Screen options={{ headerStyle: { backgroundColor: theme.page }, headerTintColor: theme.ink }} />
      <ObservationView
        observation={shown} stored={stored}
        above={
          <View style={styles.above}>
            <T as="title" testID={reason ? 'held-reason' : undefined}>{title}</T>
            {heardFrom?.kind === 'disagreed' && !reason ? null : <T as="strong">{said}</T>}
            {decision?.kind === 'identify' && decision.body ? <T dir="auto">{decision.body}</T> : null}
            {reason ? <T>{text.held[reason].text}</T> : null}
            {[...(heardFrom ? [heardFrom.other] : []), ...unseen].map((i) => <Given key={i.uuid} identification={i} />)}
            {lost ? (
              <View testID="maybe-sent">{reason ? <T as="strong">{lost.title}</T> : null}<T>{lost.text}</T></View>
            ) : null}
            {detail ? <T>{text.review.iNaturalistSaid(detail)}</T> : null}
            {reason && reason !== 'gone' ? <T as="strong">{text.review.now}</T> : null}
            {heardFrom ? <T as="strong">{text.review.kept}</T> : null}
          </View>
        }
      >
        {refused?.uuid === uuid ? <T as="small" tone="warn" accessibilityLiveRegion="polite">{text.refused[refused.why]}</T> : null}
        {state === 'sending' ? null : (
          <>
            {reason === 'gone' || !record ? null : (
              <Actions>
                {state === 'held' ? (
                  <Button kind="tonal" grow label={decision?.kind === 'pass' ? text.tryAgain : text.name.keep(name!)} testID="confirm" onPress={() => void confirm()} />
                ) : null}
                <Button kind="tonal" grow label={text.review.change} testID="change" onPress={() => change()} />
              </Actions>
            )}
            {record && state !== 'sent' ? <Button kind={reason === 'gone' ? 'tonal' : 'plain'} label={text.review.takeBack} testID="drop" onPress={() => void takeBack()} /> : null}
          </>
        )}
      </ObservationView>
    </Stand>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  above: { gap: space.s },
});
