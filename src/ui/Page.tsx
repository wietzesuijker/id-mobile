import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space } from './theme';

/** A scrolling page with a readable width on tablets, and an optional bar that stays at the bottom. */
export function Page({ children, bar }: { children: ReactNode; bar?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, space.l);
  return (
    <View style={styles.fill}>
      <ScrollView
        style={styles.fill} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        tabIndex={Platform.OS === 'web' ? 0 : undefined}
        contentContainerStyle={[styles.column, { paddingBottom: bar ? space.l : bottom }]}
      >
        {children}
      </ScrollView>
      {bar ? <View style={[styles.column, { paddingTop: space.s, paddingBottom: bottom }]}>{bar}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: space.l, gap: space.l },
});
