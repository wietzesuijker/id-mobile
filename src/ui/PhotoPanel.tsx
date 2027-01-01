import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Observation } from '../core/types';
import { PhotoPager } from './PhotoPager';
import { space, useLayout, useTheme } from './theme';

/** The photo, with words and buttons under it, or beside it when there is more width than height. */
export function PhotoPanel({ observation: o, stored, subject, tall, actions, children }: {
  observation: Observation;
  stored: Map<number, string>;
  subject: string;
  /** More to read than a record, so the words get more of the screen. */
  tall?: boolean;
  actions: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { beside, stack, short } = useLayout();
  const scrollAll = stack || (tall && short);
  const bar = (
    <View style={[styles.actions, scrollAll && styles.inline, { paddingBottom: Math.max(insets.bottom, space.m) }]}>
      {actions}
    </View>
  );
  return (
    <View style={[styles.fill, beside && styles.row]}>
      <View style={styles.fill}>
        <PhotoPager key={o.uuid} photos={o.photos} stored={stored} subject={subject} />
      </View>
      <View style={[beside ? styles.beside : tall || stack ? styles.tall : styles.under, { backgroundColor: theme.page }]}>
        <ScrollView
          style={beside ? styles.fill : styles.words} contentContainerStyle={styles.inner}
          tabIndex={Platform.OS === 'web' ? 0 : undefined}
        >
          {children}
          {scrollAll ? bar : null}
        </ScrollView>
        {scrollAll ? null : bar}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row' },
  beside: { width: '45%', maxWidth: 440 },
  under: { maxHeight: '58%' },
  tall: { maxHeight: '68%' },
  words: { flexGrow: 0 },
  inner: { padding: space.l, paddingBottom: space.s, gap: space.m },
  actions: { paddingHorizontal: space.l, paddingTop: space.s, gap: space.s },
  inline: { paddingHorizontal: 0 },
});
