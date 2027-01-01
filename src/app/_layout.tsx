import { AtkinsonHyperlegibleNext_400Regular } from '@expo-google-fonts/atkinson-hyperlegible-next/400Regular';
import { AtkinsonHyperlegibleNext_400Regular_Italic } from '@expo-google-fonts/atkinson-hyperlegible-next/400Regular_Italic';
import { AtkinsonHyperlegibleNext_600SemiBold } from '@expo-google-fonts/atkinson-hyperlegible-next/600SemiBold';
import { AtkinsonHyperlegibleNext_600SemiBold_Italic } from '@expo-google-fonts/atkinson-hyperlegible-next/600SemiBold_Italic';
import { AtkinsonHyperlegibleNext_700Bold } from '@expo-google-fonts/atkinson-hyperlegible-next/700Bold';
import { useFonts } from '@expo-google-fonts/atkinson-hyperlegible-next/useFonts';
import { reloadAppAsync } from 'expo';
import { type ErrorBoundaryProps, router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { maybeCompleteAuthSession } from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { signedInAs } from '../api/session';
import { openAppDb } from '../db/open';
import { createStore, type Store } from '../db/store';
import { start } from '../platform/start';
import { AppProvider } from '../ui/app-state';
import { Failed, ScreenFailed } from '../ui/Failed';
import { X } from '../ui/icons';
import { IconButton } from '../ui/primitives';
import { font, useTheme } from '../ui/theme';

maybeCompleteAuthSession();
start();
void SplashScreen.preventAutoHideAsync();

/** Opening any address directly still gives a way back to the packs. */
export const unstable_settings = { initialRouteName: 'index', screenErrorBoundary: ScreenFailed };

let opening: Promise<Store> | undefined;
/** Once per run. Android can rebuild the screens at any time, and a send under way must not be recovered then. */
const openStore = () => (opening ??= (async () => {
  const store = createStore(await openAppDb());
  // A name caught mid-send by a crash belongs to the person again until they press Send.
  // With no space to save that, the app still opens. Sending recovers it too.
  await store.recover().catch(() => {});
  return store;
})());

type Boot = { store: Store; login: string | null } | { error: Error } | null;

/** An iPhone draws no back button on a sheet, and swiping it down is not open to everyone. */
const sheet = (title: string) => ({
  title,
  presentation: 'modal' as const,
  ...(Platform.OS === 'ios' && {
    headerLeft: () => <IconButton icon={X} label="Close" testID="close" onPress={() => router.back()} />,
  }),
});

/** Stands in for the whole app, when what surrounds the screens threw. */
export function ErrorBoundary({ error }: ErrorBoundaryProps) {
  return (
    <Failed title="The app stopped working" error={error} retry={() => void reloadAppAsync()}>
      Nothing was deleted. If this keeps happening, please report it.
    </Failed>
  );
}

export default function Layout() {
  const theme = useTheme();
  const [boot, setBoot] = useState<Boot>(null);
  const [fontsLoaded, fontError] = useFonts({
    AtkinsonHyperlegibleNext_400Regular, AtkinsonHyperlegibleNext_400Regular_Italic,
    AtkinsonHyperlegibleNext_600SemiBold, AtkinsonHyperlegibleNext_600SemiBold_Italic,
    AtkinsonHyperlegibleNext_700Bold,
  });

  useEffect(() => {
    (async () => {
      const store = await openStore();
      setBoot({ store, login: await signedInAs() });
    })().catch((e: unknown) => setBoot({ error: e instanceof Error ? e : new Error(String(e)) }));
  }, []);

  const ready = boot !== null && (fontsLoaded || fontError !== null);
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  if ('error' in boot)
    return (
      <Failed title="Your data could not be opened" error={boot.error} retry={() => void reloadAppAsync()}>
        {boot.error.message}
      </Failed>
    );

  return (
    <GestureHandlerRootView style={styles.fill}>
      <AppProvider store={boot.store} initialLogin={boot.login}>
        <StatusBar style="auto" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: theme.page },
            headerTintColor: theme.ink,
            headerTitleStyle: { fontFamily: font.semibold, fontSize: 18 },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: theme.page },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'ID Mobile' }} />
          <Stack.Screen name="new" options={{ title: 'New pack' }} />
          <Stack.Screen name="pack/[id]" options={{ title: '' }} />
          <Stack.Screen name="name/[uuid]" options={sheet('Name it')} />
          <Stack.Screen name="photos/[uuid]" options={sheet('Photos')} />
          <Stack.Screen name="compare/[uuid]" options={sheet('Compare')} />
          <Stack.Screen name="review/[uuid]" options={{ title: 'Review' }} />
          <Stack.Screen name="outbox" options={{ title: 'Outbox' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack>
      </AppProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
