import Constants from 'expo-constants';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { ApiError } from '../api/client';
import { CLIENT_ID } from '../api/session';
import type { Store } from '../db/store';
import { useApp, useLive } from '../ui/app-state';
import { REPO, report } from '../ui/Failed';
import { Page } from '../ui/Page';
import { Actions, Button, Chip, T } from '../ui/primitives';
import { space } from '../ui/theme';
import { megabytes } from '../ui/words';

const facts = async (store: Store) => ({
  bytes: await store.photoBytes(), groups: (await store.packs()).length,
  sending: (await store.setting('sending')) ?? 'auto', ahead: (await store.setting('ahead')) ?? 'auto',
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

export default function SettingsScreen() {
  const { store, login, sending, filling, signIn, signOut, clear, release } = useApp();
  const data = useLive(facts);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await signIn();
    } catch (e) {
      setProblem(e instanceof ApiError && e.kind === 'offline'
        ? 'You are offline. Connect to sign in.' : 'Sign-in did not finish. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const downloading = filling.size > 0;
  const save = (key: string, value: string) => void store.saveSetting(key, value).then(() => release(), () => {});
  if (!data) return null;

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
            <T>You need an account to send names. Everything else works without one.</T>
            {data.sending === 'asked' ? null
              : <T>Once you sign in, each new name is sent as you go. You can change that under Connection.</T>}
            <Button label="Sign in with iNaturalist" busy={busy || sending} testID="sign-in" onPress={() => void start()} />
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

const Part = (props: ViewProps) => <View style={styles.part} {...props} />;

function Choice({ title, options, chosen, onChoose }: {
  title: string; options: typeof SENDING; chosen: string; onChoose: (value: string) => void;
}) {
  return (
    <View style={styles.choice}>
      <T as="heading">{title}</T>
      <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={title}>
        {options.map((o) => <Chip key={o.value} label={o.label} selected={o.value === chosen} onPress={() => onChoose(o.value)} />)}
      </View>
      <T as="small" tone="quiet" accessibilityLiveRegion="polite">{options.find((o) => o.value === chosen)?.text}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  choice: { gap: space.s, paddingBottom: space.m },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  part: { gap: space.m, paddingBottom: space.xl },
});
