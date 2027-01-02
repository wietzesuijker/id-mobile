import { useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ApiError, type Reportable } from '../../api/client';
import { CLIENT_ID } from '../../api/session';
import { plain } from '../../core/plain';
import type { Observation } from '../../core/types';
import type { Store } from '../../db/store';
import { useApp, useLive } from '../../ui/app-state';
import { Page } from '../../ui/Page';
import { Choice, Part } from '../../ui/Part';
import { Button, Empty, Input, T } from '../../ui/primitives';
import { plainName } from '../../ui/TaxonName';
import { space } from '../../ui/theme';
import { couldNot, REFUSED } from '../../ui/words';

type Item = { value: string; label: string; text?: string; type: Reportable; id: number };

const OTHER = 'other';
/** iNaturalist's own words for a reason, and what each can be about. */
const REASONS: { value: string; label: string; only?: Reportable[] }[] = [
  { value: 'spam', label: 'Spam' },
  { value: 'inappropriate', label: 'Offensive or misleading' },
  { value: 'copyright infringement', label: 'Breaks copyright', only: ['Photo', 'Observation'] },
  { value: 'artificially generated content', label: 'Made by AI', only: ['Photo'] },
  { value: OTHER, label: 'Something else' },
];

const notSent: typeof couldNot = {
  ...couldNot,
  offline: 'iNaturalist did not answer. Your report may have arrived. If you send it again, iNaturalist does not take it twice.',
  auth: 'iNaturalist no longer accepts your sign-in. Sign out under Settings, then sign in again.',
  rejected: 'iNaturalist did not accept this report. You may have reported this before, or the reason does not fit it.',
};

const given = (o: Observation) => o.identifications.filter((i) => i.current);

/** What others put on the record. Records saved by an earlier version lack the numbers that iNaturalist finds words by. */
function itemsOn(o: Observation, me: string, hidden: string[]): Item[] {
  const by = ` by ${o.observer}`;
  /** Someone hidden can still be reported, but their words stay out of sight. */
  const words = (login: string, body: string | null) => (body && !hidden.includes(login) ? plain(body) : undefined);
  const nth = (i: number, all: unknown[]) => (all.length > 1 ? ` ${i + 1}` : '');
  const item = (type: Reportable, id: number, label: string, text?: string): Item => ({ value: `${type} ${id}`, type, id, label, text });
  const accounts = new Map([
    [o.observer, o.observerId], ...given(o).map((i) => [i.login, i.userId] as const), ...(o.comments ?? []).map((c) => [c.login, c.userId] as const),
  ]);
  return [
    ...(o.observer === me ? [] : [
      ...o.photos.map((p, i) => item('Photo', p.id, `Photo${nth(i, o.photos)}${by}`)),
      item('Observation', o.id, `The record${by}`),
    ]),
    ...(o.comments ?? []).flatMap((c) => {
      const same = o.comments!.filter((other) => other.login === c.login);
      return c.id && c.login !== me ? [item('Comment', c.id, `${c.login}'s comment${nth(same.indexOf(c), same)}`, words(c.login, c.body))] : [];
    }),
    ...given(o).flatMap((i) => (i.id && i.login !== me
      ? [item('Identification', i.id, `Name given by ${i.login}`, [plainName(i.taxon), words(i.login, i.body)].filter(Boolean).join(': '))] : [])),
    ...[...accounts].flatMap(([login, id]) => (id && login !== me ? [item('User', id, `${login}'s account`)] : [])),
  ];
}

export default function ReportSheet() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const { store, login } = useApp();
  const load = useCallback(async (s: Store) => {
    const [observation, hidden] = await Promise.all([s.observation(uuid), s.hidden()]);
    return { observation, hidden };
  }, [uuid]);
  const data = useLive(load);
  const [justHid, setJustHid] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  if (!data) return null;
  const { observation, hidden } = data;
  if (!observation) return <Page><Empty title="Nothing to report">This record is no longer on this phone.</Empty></Page>;
  const people = [...new Set([observation.observer, ...given(observation).map((i) => i.login), ...(observation.comments ?? []).map((c) => c.login)])]
    .filter((p) => p !== login && !hidden.includes(p));
  const hide = (person: string) => {
    setUnsaved(false);
    store.hide(person).then(() => setJustHid(person), () => setUnsaved(true));
  };

  return (
    <Page>
      <Part testID="report">
        <T as="title">Report to iNaturalist</T>
        <T>iNaturalist&apos;s volunteer curators read each report. A wrong species name is no reason for one. Add your own name instead.</T>
        {CLIENT_ID && login ? <Form items={itemsOn(observation, login, hidden)} login={login} /> : <OnTheWebsite id={observation.id} />}
      </Part>
      <Part>
        <T as="title">Hide someone</T>
        <T>You no longer get their photos, and their comments and notes do not show. Names they gave still count. They are not told, and this stays on your phone.</T>
        {people.map((p) => <Button key={p} kind="tonal" label={`Hide everything by ${p}`} onPress={() => hide(p)} />)}
        <View accessibilityLiveRegion="polite">
          {unsaved ? <T tone="warn">{REFUSED.unsaved}</T> : justHid ? <T>You hid {justHid}. You can show them again under Settings.</T> : null}
        </View>
      </Part>
    </Page>
  );
}

/** Sent now or not at all: a report that waits could go out after its writer thought better of it. */
function Form({ items, login }: { items: Item[]; login: string }) {
  const { api, online } = useApp();
  const [what, setWhat] = useState<string | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ text: string; failed: boolean } | null>(null);
  const item = items.find((i) => i.value === what);
  const reasons = REASONS.filter((r) => !r.only || (item && r.only.includes(item.type)));
  const chosen = reasons.find((r) => r.value === why)?.value;
  const reason = chosen === OTHER ? typed.trim() : (chosen ?? '');
  const choose = (set: (value: string) => void) => (value: string) => {
    set(value);
    setTold(null);
  };
  const send = async () => {
    if (!item) return;
    setBusy(true);
    setTold(null);
    try {
      await api.report(item.type, item.id, reason, login);
      setWhat(null);
      setWhy(null);
      setTyped('');
      setTold({ text: 'Your report is sent.', failed: false });
    } catch (e) {
      const kind = e instanceof ApiError ? e.kind : 'unreadable';
      setTold({ text: notSent[kind], failed: true });
    } finally {
      setBusy(false);
    }
  };

  if (items.length === 0) return <T>There is nothing by anyone else here.</T>;
  return (
    <>
      <T>Your report is public, under your login {login}.</T>
      <Choice title="What do you want to report?" options={items} chosen={what} onChoose={choose(setWhat)} />
      {item ? <Choice title="What is wrong with it?" options={reasons} chosen={why} onChoose={choose(setWhy)} /> : null}
      {item && chosen === OTHER ? (
        <View style={styles.field}>
          <T as="small">What is wrong, in a few words</T>
          <Input
            value={typed} onChangeText={choose(setTyped)} multiline maxLength={256} style={styles.words}
            accessibilityLabel="What is wrong, in a few words" testID="reason"
          />
        </View>
      ) : null}
      {told ? <T tone={told.failed ? 'warn' : 'ink'} accessibilityLiveRegion="polite">{told.text}</T> : null}
      {online ? (
        <Button label="Send the report" busy={busy} disabled={!item || reason.length < 3} onPress={() => void send()} />
      ) : <T accessibilityLiveRegion="polite">Reports need a connection.</T>}
    </>
  );
}

function OnTheWebsite({ id }: { id: number }) {
  const { online } = useApp();
  return (
    <>
      <T>
        You can report this record, and what people wrote on it, on its page on iNaturalist. That takes an account there.
        {CLIENT_ID ? ' Once you sign in under Settings, you can also do it here.' : ''}
      </T>
      {online ? <Button label="Open the record on iNaturalist" onPress={() => void openBrowserAsync(`https://www.inaturalist.org/observations/${id}`)} />
        : <T accessibilityLiveRegion="polite">Reports need a connection.</T>}
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  words: { minHeight: 96, paddingVertical: space.m, textAlignVertical: 'top' },
});
