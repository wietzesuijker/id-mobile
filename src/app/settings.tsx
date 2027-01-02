import Constants from 'expo-constants';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../api/client';
import { CLIENT_ID } from '../api/session';
import { LANGUAGES, type Language } from '../core/language';
import type { Store } from '../db/store';
import { text } from '../text';
import { useApp, useLive } from '../ui/app-state';
import { REPO, report } from '../ui/Failed';
import { namesIn, phoneLanguages } from '../ui/language';
import { Page } from '../ui/Page';
import { Choice, Part } from '../ui/Part';
import { Actions, Button, T } from '../ui/primitives';
import { megabytes } from '../ui/words';

const facts = async (store: Store) => ({
  bytes: await store.photoBytes(), groups: (await store.packs()).length,
  sending: (await store.setting('sending')) ?? 'auto', ahead: (await store.setting('ahead')) ?? 'auto',
  names: await namesIn(store), hidden: await store.hidden(),
});

const choicesOf = (options: Record<string, { label: string; says: string }>) =>
  Object.entries(options).map(([value, { label, says }]) => ({ value, label, text: says }));
const SENDING = choicesOf(text.setup.sending);
const AHEAD = choicesOf(text.setup.ahead);

const byName = (Object.keys(LANGUAGES) as Language[]).sort((a, b) => LANGUAGES[a].localeCompare(LANGUAGES[b]));

export default function SettingsScreen() {
  const { store, login, sending, filling, signIn, signOut, clear, release } = useApp();
  const data = useLive(facts);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [back, setBack] = useState<{ person: string; failed: boolean } | null>(null);
  const [everyLanguage, setEveryLanguage] = useState(false);
  const start = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await signIn();
    } catch (e) {
      setProblem(e instanceof ApiError && e.kind === 'offline'
        ? text.couldNot.offline : text.setup.notFinished);
    } finally {
      setBusy(false);
    }
  };
  const show = (person: string) =>
    void store.unhide(person).then(() => setBack({ person, failed: false }), () => setBack({ person, failed: true }));
  const downloading = filling.size > 0;
  const save = (key: string, value: string) => void store.saveSetting(key, value).then(() => release(), () => {});
  if (!data) return null;
  const languages = everyLanguage ? byName : [...new Set([...phoneLanguages(), data.names])];

  return (
    <Page>
      <Part>
        <T as="title">{text.setup.account}</T>
        {login ? (
          <>
            <T>{text.setup.signedInAs(login)}</T>
            <T as="small" tone="quiet">{text.setup.signOutNote}</T>
            <Button kind="tonal" label={text.setup.signOut} onPress={() => void signOut()} />
          </>
        ) : CLIENT_ID ? (
          <>
            <T>{text.setup.whyAccount}</T>
            {data.sending === 'asked' ? null
              : <T>{text.setup.sentAsYouGo}</T>}
            <T>{text.setup.agree}</T>
            <Button kind="tonal" label={text.setup.terms} onPress={() => void openBrowserAsync('https://www.inaturalist.org/pages/terms')} />
            <Button kind="tonal" label={text.setup.guidelines} onPress={() => void openBrowserAsync('https://www.inaturalist.org/pages/community+guidelines')} />
            <Button label={text.setup.agreeAndSignIn} busy={busy || sending} testID="sign-in" onPress={() => void start()} />
          </>
        ) : (
          <T>{text.setup.cannotSignIn}</T>
        )}
        {problem ? <T tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
      </Part>
      <Part>
        <T as="title">{text.setup.connection}</T>
        {CLIENT_ID ? <Choice title={text.setup.sendNames} options={SENDING} chosen={data.sending} onChoose={(v) => save('sending', v)} /> : null}
        <Choice title={text.setup.saveAhead} options={AHEAD} chosen={data.ahead} onChoose={(v) => save('ahead', v)} />
      </Part>
      <Part>
        <T as="title">{text.setup.speciesNames}</T>
        <Choice
          title={text.setup.language} chosen={data.names} onChoose={(v) => save('names', v)}
          options={languages.map((value) => ({ value, label: LANGUAGES[value] }))}
        />
        <T as="small" tone="quiet">{text.setup.noNameInLanguage}</T>
        {everyLanguage ? null : <Button kind="tonal" label={text.setup.otherLanguages} testID="other-languages" onPress={() => setEveryLanguage(true)} />}
      </Part>
      {data.hidden.length > 0 || back ? (
        <Part>
          <T as="title">{text.setup.hidden}</T>
          <T>{text.setup.hiddenText}</T>
          {data.hidden.map((p) => <Button key={p} kind="tonal" label={text.setup.showAgain(p)} onPress={() => show(p)} />)}
          <View accessibilityLiveRegion="polite">
            {back ? <T tone={back.failed ? 'warn' : 'ink'}>{back.failed ? text.refused.unsaved : text.setup.shownAgain(back.person)}</T> : null}
          </View>
        </Part>
      ) : null}
      <Part>
        <T as="title">{text.setup.storage}</T>
        <T>{text.setup.photosTake(megabytes(data.bytes))}</T>
        {!data.groups ? null : asking ? (
          <>
            <T accessibilityLiveRegion="polite">
              {text.setup.askRemove}
            </T>
            <Actions>
              <Button kind="tonal" grow label={text.setup.keepThem} onPress={() => setAsking(false)} />
              <Button
                kind="tonal" grow label={text.setup.removeThem} testID="clear-now" disabled={downloading}
                onPress={() => { setAsking(false); void clear(); }}
              />
            </Actions>
          </>
        ) : (
          <Button kind="tonal" label={text.setup.removeAll} testID="clear" disabled={downloading} onPress={() => setAsking(true)} />
        )}
        {downloading && data.groups ? <T as="small" tone="quiet">{text.setup.afterDownload}</T> : null}
      </Part>
      <Part>
        <T as="title">{text.setup.about}</T>
        <T>{text.setup.aboutText(Constants.expoConfig?.version ?? '')}</T>
        <Button kind="tonal" label={text.setup.privacy} onPress={() => void openBrowserAsync(`${REPO}/blob/main/PRIVACY.md`)} />
        <Button kind="tonal" label={text.setup.source} onPress={() => void openBrowserAsync(REPO)} />
        <Button kind="tonal" label={text.setup.reportProblem} onPress={() => report()} />
      </Part>
    </Page>
  );
}
