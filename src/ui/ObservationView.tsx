import { ChevronDown, ChevronUp } from './icons';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Observation } from '../core/types';
import { PhotoPager } from './PhotoPager';
import { Row, T } from './primitives';
import { plainName, TaxonName } from './TaxonName';
import { space, TOUCH, useTheme, WIDE } from './theme';
import { day, people } from './words';

/** The photo, what the record says, and whatever the screen lets you do about it. */
export function ObservationView({ observation: o, stored, hidden, above, children }: {
  observation: Observation;
  stored: Map<number, string>;
  /** Blind: existing names and notes stay out of sight. */
  hidden: boolean;
  above?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const wide = useWindowDimensions().width >= WIDE;
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const current = o.identifications.filter((i) => i.current);
  const subject = hidden || !o.taxon ? 'organism to name' : plainName(o.taxon);

  return (
    <View style={[styles.fill, wide && styles.wide]}>
      <View style={wide ? styles.photoWide : styles.photo}>
        <PhotoPager key={o.uuid} photos={o.photos} stored={stored} subject={subject} />
      </View>
      <View style={[wide ? styles.panelWide : styles.panel, { backgroundColor: theme.card }]}>
        <ScrollView style={wide ? styles.fill : styles.facts} contentContainerStyle={styles.factsInner}>
          {above}
          {hidden ? (
            <View testID="names-hidden">
              <T as="heading" accessibilityRole="text">What is it?</T>
              <T as="small" tone="quiet">Existing names and notes stay hidden until you name it.</T>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button" accessibilityState={{ expanded: open }}
              accessibilityLabel={`On record: ${subject}. ${people(current.length)}`}
              accessibilityHint={open ? 'Hides who named it' : 'Shows who named it'}
              onPress={() => setOpen(!open)} style={styles.record}
            >
              <View style={styles.fill}>
                {o.taxon ? <TaxonName taxon={o.taxon} large /> : <T as="heading" accessibilityRole="text">No name yet</T>}
              </View>
              {current.length > 0 ? (
                <Row>
                  <T as="small" tone="quiet">{people(current.length)}</T>
                  {open ? <ChevronUp size={20} color={theme.quiet} /> : <ChevronDown size={20} color={theme.quiet} />}
                </Row>
              ) : null}
            </Pressable>
          )}
          <T as="small" tone="quiet">
            {[o.place, o.observedOn && day(o.observedOn)].filter(Boolean).join(', ') || 'No place or date'}
            {o.obscured ? '. Position blurred' : ''}
          </T>
          {hidden ? null : (
            <>
              {o.notes ? <T as="small">{o.notes}</T> : null}
              {open
                ? current.map((i) => (
                    <View key={i.uuid} style={[styles.slip, { borderColor: theme.line }]}>
                      <TaxonName taxon={i.taxon} />
                      <T as="small" tone="quiet">{i.login}, {day(i.createdAt)}{i.disagreement ? ', disagrees with the name before' : ''}</T>
                      {i.body ? <T as="small">{i.body}</T> : null}
                    </View>
                  ))
                : null}
            </>
          )}
        </ScrollView>
        <View style={[styles.actions, { borderColor: theme.line, paddingBottom: Math.max(insets.bottom, space.m) }]}>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  wide: { flexDirection: 'row' },
  photo: { flex: 1 },
  photoWide: { flex: 2 },
  panel: { maxHeight: '58%' },
  panelWide: { flex: 1, minWidth: 340, maxWidth: 440 },
  facts: { flexGrow: 0 },
  factsInner: { padding: space.l, gap: space.s },
  record: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: TOUCH },
  slip: { borderTopWidth: 1, paddingTop: space.s },
  actions: { borderTopWidth: 1, paddingHorizontal: space.l, paddingTop: space.m, gap: space.s },
});
