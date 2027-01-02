import Constants from 'expo-constants';
import { type ErrorBoundaryProps, usePathname, useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { Platform, ScrollView, StyleSheet } from 'react-native';
import type { ReactNode } from 'react';
import { text } from '../text';
import { Button, Empty } from './primitives';
import { space, useTheme } from './theme';

export const REPO = 'https://github.com/wietzesuijker/namely-wild';

/** Opens a new issue with the version filled in. Nothing is public until the person submits it. */
export function report(error?: Error) {
  const system = Platform.OS === 'web' ? navigator.userAgent : `${Platform.OS} ${Platform.Version}`;
  const about = `Namely Wild ${Constants.expoConfig?.version}, ${system}`;
  // A SyntaxError quotes the stored text that could not be read.
  const why = error instanceof SyntaxError ? '' : Array.from(error?.message ?? '').slice(0, 300).join('');
  const body = `${text.start.whatWereYouDoing}\n\n\n\n${about}${error ? `\n${error.name}: ${why}` : ''}`;
  void openBrowserAsync(`${REPO}/issues/new?body=${encodeURIComponent(body)}`);
}

/** `error` is what to report. Without one nothing went wrong. */
export function Failed({ title, error, children, retry, again = text.tryAgain, action }: {
  title: string; error?: Error; children: string; retry: () => void; again?: string; action?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <ScrollView style={{ backgroundColor: theme.page }} contentContainerStyle={styles.page}>
      <Empty
        alert
        title={title}
        action={
          <>
            <Button label={again} testID="reload" onPress={retry} />
            {action}
            {error && <Button kind="tonal" label={text.start.reportProblem} onPress={() => report(error)} />}
          </>
        }
      >
        {children}
      </Empty>
    </ScrollView>
  );
}

/** Stands in for a screen that threw. The header above it still leads back, but home has no way back. */
export function ScreenFailed({ error, retry }: ErrorBoundaryProps) {
  const router = useRouter();
  const onNames = usePathname() === '/outbox';
  return (
    <Failed
      title={text.start.screenStopped} error={error} retry={() => void retry()}
      action={onNames ? null : <Button kind="tonal" label={text.seeYourNames} testID="to-outbox" onPress={() => router.push('/outbox')} />}
    >
      {text.start.nothingDeleted}
    </Failed>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', padding: space.xl },
});
