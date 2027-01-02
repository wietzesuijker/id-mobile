import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';
import type { SoFar } from '../db/store';
import { text } from '../text';
import { T } from './primitives';
import { space, TOUCH } from './theme';
import { soFar } from './words';

/** What happened in one feed so far, as a way to "Your names". Not announced, because it changes after almost every name. */
export function SoFarLink({ so, under = false }: { so: SoFar; under?: boolean }) {
  const router = useRouter();
  const line = soFar(so);
  return line && (
    <Pressable
      accessibilityRole="link" accessibilityLabel={text.feedEnd.soFarLabel(line)} testID="so-far"
      onPress={() => router.push('/outbox')} style={[styles.link, under && styles.under]}
    >
      <T as="small" tone="quiet" style={styles.line}>{line}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: TOUCH, minWidth: TOUCH, justifyContent: 'center' },
  // Up against the line above it, which has room left under its words.
  under: { alignSelf: 'center', marginTop: -space.m, paddingHorizontal: space.s },
  line: { textDecorationLine: 'underline' },
});
