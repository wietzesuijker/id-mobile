import { useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ApiError, type Reportable } from '../../api/client';
import { CLIENT_ID } from '../../api/session';
import type { Observation } from '../../core/types';
import type { Store } from '../../db/store';
import { text } from '../../text';
import { useApp, useLive } from '../../ui/app-state';
import { Page } from '../../ui/Page';
import { Choice, Part } from '../../ui/Part';
import { Button, Empty, Input, T } from '../../ui/primitives';
import { plainName } from '../../ui/TaxonName';
import { space } from '../../ui/theme';
import { written } from '../../ui/words';

type Item = { value: string; label: string; text?: string; type: Reportable; id: number };

const OTHER = 'other';
/** iNaturalist's own words for a reason, and what each can be about. */
const REASONS: { value: string; label: string; only?: Reportable[] }[] = [
  { value: 'spam', label: text.report.reasons.spam },
  { value: 'inappropriate', label: text.report.reasons.offensive },
  { value: 'copyright infringement', label: text.report.reasons.copyright, only: ['Photo', 'Observation'] },
  { value: 'artificially generated content', label: text.report.reasons.ai, only: ['Photo'] },
  { value: OTHER, label: text.report.reasons.other },
];

const notSent = { ...text.couldNot, ...text.report.notSent };

const given = (o: Observation) => o.identifications.filter((i) => i.current);

/** What others put on the record. Records saved by an earlier version lack the numbers that iNaturalist finds words by. */
function itemsOn(o: Observation, me: string, hidden: string[]): Item[] {
  /** Someone hidden can still be reported, but their words stay out of sight. */
  const words = (login: string, body: string | null) => (body && !hidden.includes(login) ? written(body) : undefined);
  const item = (type: Reportable, id: number, label: string, body?: string): Item => ({ value: `${type} ${id}`, type, id, label, text: body });
  const accounts = new Map([
    [o.observer, o.observerId], ...given(o).map((i) => [i.login, i.userId] as const), ...(o.comments ?? []).map((c) => [c.login, c.userId] as const),
  ]);
  return [
    ...(o.observer === me ? [] : [
      ...o.photos.map((p, i) => item('Photo', p.id, o.photos.length > 1 ? text.report.photoNumber(i + 1, o.observer) : text.report.photo(o.observer))),
      item('Observation', o.id, text.report.record(o.observer)),
    ]),
    ...(o.comments ?? []).flatMap((c) => {
      const same = o.comments!.filter((other) => other.login === c.login);
      const label = same.length > 1 ? text.report.commentNumber(same.indexOf(c) + 1, c.login) : text.report.comment(c.login);
      return c.id && c.login !== me ? [item('Comment', c.id, label, words(c.login, c.body))] : [];
    }),
    ...given(o).flatMap((i) => (i.id && i.login !== me
      ? [item('Identification', i.id, text.report.name(i.login), [plainName(i.taxon), words(i.login, i.body)].filter(Boolean).join(': '))] : [])),
    ...[...accounts].flatMap(([login, id]) => (id && login !== me ? [item('User', id, text.report.account(login))] : [])),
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
  if (!observation) return <Page><Empty title={text.report.nothing}>{text.report.nothingText}</Empty></Page>;
  const people = [...new Set([observation.observer, ...given(observation).map((i) => i.login), ...(observation.comments ?? []).map((c) => c.login)])]
    .filter((p) => p !== login && !hidden.includes(p));
  const hide = (person: string) => {
    setUnsaved(false);
    store.hide(person).then(() => setJustHid(person), () => setUnsaved(true));
  };

  return (
    <Page>
      <Part testID="report">
        <T as="title">{text.report.title}</T>
        <T>{text.report.intro}</T>
        {CLIENT_ID && login ? <Form items={itemsOn(observation, login, hidden)} login={login} /> : <OnTheWebsite id={observation.id} />}
      </Part>
      <Part>
        <T as="title">{text.report.hide}</T>
        <T>{text.report.hideText}</T>
        {people.map((p) => <Button key={p} kind="tonal" label={text.report.hideEverything(p)} onPress={() => hide(p)} />)}
        <View accessibilityLiveRegion="polite">
          {unsaved ? <T tone="warn">{text.refused.unsaved}</T> : justHid ? <T>{text.report.youHid(justHid)}</T> : null}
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
      setTold({ text: text.report.sent, failed: false });
    } catch (e) {
      const kind = e instanceof ApiError ? e.kind : 'unreadable';
      setTold({ text: notSent[kind], failed: true });
    } finally {
      setBusy(false);
    }
  };

  if (items.length === 0) return <T>{text.report.nobodyElse}</T>;
  return (
    <>
      <T>{text.report.isPublic(login)}</T>
      <Choice title={text.report.what} options={items} chosen={what} onChoose={choose(setWhat)} />
      {item ? <Choice title={text.report.why} options={reasons} chosen={why} onChoose={choose(setWhy)} /> : null}
      {item && chosen === OTHER ? (
        <View style={styles.field}>
          <T as="small">{text.report.inWords}</T>
          <Input
            value={typed} onChangeText={choose(setTyped)} multiline maxLength={256} style={styles.words}
            accessibilityLabel={text.report.inWords} testID="reason"
          />
        </View>
      ) : null}
      {told ? <T tone={told.failed ? 'warn' : 'ink'} accessibilityLiveRegion="polite">{told.text}</T> : null}
      {online ? (
        <Button label={text.report.send} busy={busy} disabled={!item || reason.length < 3} onPress={() => void send()} />
      ) : <T accessibilityLiveRegion="polite">{text.report.connect}</T>}
    </>
  );
}

function OnTheWebsite({ id }: { id: number }) {
  const { online } = useApp();
  return (
    <>
      <T>
        {text.report.onTheWebsite}
        {CLIENT_ID ? ` ${text.report.orSignIn}` : null}
      </T>
      {online ? <Button label={text.report.open} onPress={() => void openBrowserAsync(`https://www.inaturalist.org/observations/${id}`)} />
        : <T accessibilityLiveRegion="polite">{text.report.connect}</T>}
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.xs },
  words: { minHeight: 96, paddingVertical: space.m, textAlignVertical: 'top' },
});
