import Constants from 'expo-constants';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../api/client';
import { CLIENT_ID } from '../api/session';
import { LANGUAGES, type Language } from '../core/language';
import type { Store } from '../db/store';
import { useApp, useLive } from '../ui/app-state';
import { REPO, report } from '../ui/Failed';
import { namesIn, phoneLanguages } from '../ui/language';
import { Page } from '../ui/Page';
import { Choice, Part } from '../ui/Part';
import { Actions, Button, T } from '../ui/primitives';
import { megabytes, REFUSED } from '../ui/words';

const facts = async (store: Store) => ({
  bytes: await store.photoBytes(), groups: (await store.packs()).length,
  sending: (await store.setting('sending')) ?? 'auto', ahead: (await store.setting('ahead')) ?? 'auto',
  names: await namesIn(store), hidden: await store.hidden(),
});

const SENDING = [
  { value: 'auto', label: 'As I go', text: 'Each name goes to iNaturalist when you move on to the next photo. Without signal it goes later.' },
  { value: 'asked', label: 'Only when I press send', text: 'Names wait in Your names until you press send there.' },
];
const AHEAD = [
  { value: 'auto', label: 'Automatic', text: 'Everything on a good connection, a few on mobile data or a slow one.' },
  { value: 'all', label: 'Everything', text: 'On mobile data too.' },
  { value: 'few', label: 'Only a few', text: 'The next five records. A trip still saves everything.' },
];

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
        ? 'iNaturalist did not answer. Check your connection and try again.' : 'Sign-in did not finish. Try again.');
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
        <T as="title">iNaturalist account</T>
        {login ? (
          <>
            <T>Signed in as {login}</T>
            <T as="small" tone="quiet">Signing out removes the sign-in from this phone. Your names stay, and so does everything you have sent.</T>
            <Button kind="tonal" label="Sign out" onPress={() => void signOut()} />
          </>
        ) : CLIENT_ID ? (
          <>
            <T>You need an account to send names and reports. Everything else works without one.</T>
            {data.sending === 'asked' ? null
              : <T>Once you sign in, each new name is sent as you go. You can change that under Connection.</T>}
            <T>By signing in you agree to iNaturalist&apos;s Terms and Community Guidelines, and to give only names and comments you would stand behind, with no abuse.</T>
            <Button kind="tonal" label="Read the Terms" onPress={() => void openBrowserAsync('https://www.inaturalist.org/pages/terms')} />
            <Button kind="tonal" label="Read the Community Guidelines" onPress={() => void openBrowserAsync('https://www.inaturalist.org/pages/community+guidelines')} />
            <Button label="Agree and sign in with iNaturalist" busy={busy || sending} testID="sign-in" onPress={() => void start()} />
          </>
        ) : (
          <T>This version of the app cannot sign in yet, so your names stay on this phone. Everything else works.</T>
        )}
        {problem ? <T tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
      </Part>
      <Part>
        <T as="title">Connection</T>
        {CLIENT_ID ? <Choice title="Send my names" options={SENDING} chosen={data.sending} onChoose={(v) => save('sending', v)} /> : null}
        <Choice title="Save photos ahead" options={AHEAD} chosen={data.ahead} onChoose={(v) => save('ahead', v)} />
      </Part>
      <Part>
        <T as="title">Species names</T>
        <Choice
          title="Language" chosen={data.names} onChoose={(v) => save('names', v)}
          options={languages.map((value) => ({ value, label: LANGUAGES[value] }))}
        />
        <T as="small" tone="quiet">Where a species has no name in this language, you see its scientific name.</T>
        {everyLanguage ? null : <Button kind="tonal" label="Other languages" testID="other-languages" onPress={() => setEveryLanguage(true)} />}
      </Part>
      {data.hidden.length > 0 || back ? (
        <Part>
          <T as="title">People you hid</T>
          <T>Their records, comments and notes do not show in your groups. Records you already answered stay. Only this phone knows.</T>
          {data.hidden.map((p) => <Button key={p} kind="tonal" label={`Show ${p} again`} onPress={() => show(p)} />)}
          <View accessibilityLiveRegion="polite">
            {back ? <T tone={back.failed ? 'warn' : 'ink'}>{back.failed ? REFUSED.unsaved : `You see ${back.person} again.`}</T> : null}
          </View>
        </Part>
      ) : null}
      <Part>
        <T as="title">Storage</T>
        <T>Photos take {megabytes(data.bytes)} on this phone.</T>
        {!data.groups ? null : asking ? (
          <>
            <T accessibilityLiveRegion="polite">
              Remove every group and its photos from this phone? Names you have not sent stay, with their photos. So do your answers in practice and what others said about the names you sent.
            </T>
            <Actions>
              <Button kind="tonal" grow label="Keep them" onPress={() => setAsking(false)} />
              <Button
                kind="tonal" grow label="Remove them" testID="clear-now" disabled={downloading}
                onPress={() => { setAsking(false); void clear(); }}
              />
            </Actions>
          </>
        ) : (
          <Button kind="tonal" label="Remove every group and its photos" testID="clear" disabled={downloading} onPress={() => setAsking(true)} />
        )}
        {downloading && data.groups ? <T as="small" tone="quiet">You can do this once the download is finished.</T> : null}
      </Part>
      <Part>
        <T as="title">About</T>
        <T>
          Namely Wild {Constants.expoConfig?.version} is an independent app. It is not made or endorsed by iNaturalist. Names and photos belong to the people credited on them.
        </T>
        <Button kind="tonal" label="Privacy" onPress={() => void openBrowserAsync(`${REPO}/blob/main/PRIVACY.md`)} />
        <Button kind="tonal" label="Source code and licences" onPress={() => void openBrowserAsync(REPO)} />
        <Button kind="tonal" label="Report a problem" onPress={() => report()} />
      </Part>
    </Page>
  );
}
