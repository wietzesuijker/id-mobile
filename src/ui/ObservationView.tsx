import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Identification, Observation } from '../core/types';
import { ChevronDown, ChevronUp } from './icons';
import { PhotoPager } from './PhotoPager';
import { Row, T } from './primitives';
import { Slip } from './Slip';
import { plainName, TaxonName } from './TaxonName';
import { space, useTheme, WIDE } from './theme';
import { day, namedBy } from './words';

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
  const subject = hidden || !o.taxon ? 'organism to name' : plainName(o.taxon);

  return (
    <View style={[styles.fill, wide && styles.wide]}>
      <View style={wide ? styles.photoWide : styles.photo}>
        <PhotoPager key={o.uuid} photos={o.photos} stored={stored} subject={subject} />
      </View>
      <View style={[wide ? styles.panelWide : styles.panel, { backgroundColor: theme.page }]}>
        <ScrollView style={wide ? styles.fill : styles.facts} contentContainerStyle={styles.factsInner}>
          {above}
          {hidden ? (
            <Slip testID="names-hidden">
              <T as="heading" accessibilityRole="text">What is it?</T>
              <T as="small" tone="quiet">Existing names and notes stay hidden until you name it.</T>
            </Slip>
          ) : <Record key={o.uuid} observation={o} />}
          <T as="small" tone="quiet">
            {[o.place, o.observedOn && day(o.observedOn)].filter(Boolean).join(', ') || 'No place or date'}
            {o.obscured ? '. Position blurred' : ''}
          </T>
          {!hidden && o.notes ? <T as="small">{o.notes}</T> : null}
        </ScrollView>
        <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom, space.m) }]}>
          {children}
        </View>
      </View>
    </View>
  );
}

/** The name on record as the top slip. Tap it to fan out the names people gave. */
function Record({ observation: o }: { observation: Observation }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const given = o.identifications.filter((i) => i.current).reverse();
  const expandable = given.length > 1 || given.some((i) => i.body);
  const by = namedBy(given);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={styles.record}>
      <Pressable
        accessible accessibilityRole={expandable ? 'button' : 'text'}
        accessibilityState={expandable ? { expanded: open } : undefined}
        accessibilityLabel={`On record: ${o.taxon ? plainName(o.taxon) : 'no name yet'}. ${by}`}
        accessibilityHint={expandable ? (open ? 'Hides who named it' : 'Shows who named it') : undefined}
        disabled={!expandable} onPress={() => setOpen(!open)} testID="record"
      >
        <Slip under={open ? 0 : given.length - 1}>
          {o.taxon ? <TaxonName taxon={o.taxon} large /> : <T as="heading" accessibilityRole="text">No name yet</T>}
          <Row style={styles.by}>
            <T as="small" style={styles.fill}>{by}</T>
            {expandable ? <Chevron size={20} color={theme.quiet} /> : null}
          </Row>
        </Slip>
      </Pressable>
      {open ? given.map((i, at) => <Given key={i.uuid} identification={i} at={at} />) : null}
    </View>
  );
}

function Given({ identification: i, at }: { identification: Identification; at: number }) {
  return (
    <Animated.View entering={FadeInUp.duration(180).delay(Math.min(at, 4) * 30)}>
      <Slip style={styles.given}>
        <TaxonName taxon={i.taxon} />
        <T as="small">{i.login}, {day(i.createdAt)}{i.disagreement ? '. Disagrees with the name before' : ''}</T>
        {i.body ? <T as="small" tone="quiet">{i.body}</T> : null}
      </Slip>
    </Animated.View>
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
  factsInner: { padding: space.l, paddingBottom: space.s, gap: space.m },
  record: { gap: space.xs },
  by: { minHeight: 20 },
  given: { marginLeft: space.l },
  actions: { paddingHorizontal: space.l, paddingTop: space.s, gap: space.s },
});
