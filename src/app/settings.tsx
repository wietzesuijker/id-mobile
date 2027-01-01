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
import { Actions, Button, T } from '../ui/primitives';
import { space } from '../ui/theme';
import { megabytes } from '../ui/words';

const facts = async (store: Store) => ({ bytes: await store.photoBytes(), groups: (await store.packs()).length });

export default function SettingsScreen() {
  const { login, sending, filling, signIn, signOut, clear } = useApp();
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
            <Button label="Sign in with iNaturalist" busy={busy || sending} testID="sign-in" onPress={() => void start()} />
          </>
        ) : (
          <T>This version of the app cannot sign in yet, so your names stay on this phone. Everything else works.</T>
        )}
        {problem ? <T tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
      </Part>
      <Part>
        <T as="title">Storage</T>
        <T>Photos take {megabytes(data?.bytes ?? 0)} on this phone.</T>
        {!data?.groups ? null : asking ? (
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
        {downloading && data?.groups ? <T as="small" tone="quiet">You can do this once the download is finished.</T> : null}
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

const styles = StyleSheet.create({
  part: { gap: space.m, paddingBottom: space.xl },
});
