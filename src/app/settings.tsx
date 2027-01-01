import Constants from 'expo-constants';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { ApiError } from '../api/client';
import { CLIENT_ID } from '../api/session';
import type { Store } from '../db/store';
import { useApp, useLive } from '../ui/app-state';
import { REPO, report } from '../ui/Failed';
import { Page } from '../ui/Page';
import { Button, Card, T } from '../ui/primitives';
import { megabytes, plural } from '../ui/words';

const facts = async (store: Store) => ({ bytes: await store.photoBytes(), tally: await store.blindTally() });

export default function SettingsScreen() {
  const { login, sending, signIn, signOut } = useApp();
  const data = useLive(facts);
  const [busy, setBusy] = useState(false);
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
  const { same = 0, finer = 0, coarser = 0, different = 0 } = data?.tally ?? {};
  const named = same + finer + coarser + different;

  return (
    <Page>
      <Card>
        <T as="heading">iNaturalist account</T>
        {login ? (
          <>
            <T>Signed in as {login}</T>
            <Button kind="tonal" label="Sign out" onPress={() => void signOut()} />
          </>
        ) : CLIENT_ID ? (
          <>
            <T tone="quiet">You need an account to send names. Everything else works without one.</T>
            <Button label="Sign in with iNaturalist" busy={busy || sending} testID="sign-in" onPress={() => void start()} />
          </>
        ) : (
          <T tone="quiet">This build cannot sign in yet, so names stay on this phone. Downloading and naming work.</T>
        )}
        {problem ? <T tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
      </Card>
      {named > 0 ? (
        <Card>
          <T as="heading">Names given first</T>
          <T>
            Of {plural(named, 'record')} you named before seeing the existing name, {same} matched it, {finer} went finer, {coarser} stayed broader and {different} differed.
          </T>
          <T as="small" tone="quiet">This measures agreement, not who was right. The existing name can be wrong too.</T>
        </Card>
      ) : null}
      <Card>
        <T as="heading">On this device</T>
        <T>Photos take {megabytes(data?.bytes ?? 0)}. Delete a pack to free its share.</T>
      </Card>
      <Card>
        <T as="heading">About</T>
        <T>
          ID Mobile {Constants.expoConfig?.version} is an independent app. It is not made or endorsed by iNaturalist. Names and photos belong to the people credited on them.
        </T>
        <Button kind="tonal" label="Report a problem" onPress={() => report()} />
        <Button kind="tonal" label="Privacy" onPress={() => void openBrowserAsync(`${REPO}/blob/main/PRIVACY.md`)} />
        <Button kind="tonal" label="Source code and licences" onPress={() => void openBrowserAsync(REPO)} />
      </Card>
    </Page>
  );
}
