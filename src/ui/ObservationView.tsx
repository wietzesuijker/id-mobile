import { Link } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import type { Identification, Observation } from '../core/types';
import { useApp } from './app-state';
import { ChevronDown, ChevronUp, ExternalLink } from './icons';
import { PhotoPanel } from './PhotoPanel';
import { Row, T } from './primitives';
import { Slip } from './Slip';
import { plainName, TaxonName } from './TaxonName';
import { space, TOUCH, useTheme } from './theme';
import { day, namedBy } from './words';

export const placeAndDate = (o: Observation) =>
  [o.place, o.observedOn && day(o.observedOn)].filter(Boolean).join(', ') || 'No place or date';

const NEW_TAB = { hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } };

/** The photo, what the record says, and whatever the screen lets you do about it. */
export function ObservationView({ observation: o, stored, hidden, above, children }: {
  observation: Observation;
  stored: Map<number, string>;
  /** Blind: existing names, notes and comments stay out of sight. */
  hidden: boolean;
  above?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { online } = useApp();
  return (
    <PhotoPanel
      observation={o} stored={stored} actions={children} tall={!!above}
      subject={hidden || !o.taxon ? 'organism to name' : plainName(o.taxon)}
    >
      {above}
      {hidden ? (
        <Slip testID="names-hidden">
          <T as="heading" accessibilityRole="text">What is it?</T>
          <T as="small" tone="quiet">Existing names, notes and comments stay hidden until you name it.</T>
        </Slip>
      ) : <Record key={o.uuid} observation={o} />}
      <Row>
        <T as="small" tone="quiet" style={styles.fill}>
          {placeAndDate(o)}
          {o.obscured ? '. Position blurred' : ''}
        </T>
        {online && !hidden ? (
          <Link href={`https://www.inaturalist.org/observations/${o.id}`} asChild>
            {/* Link hands on neither its own target nor a style that is a function or a list. */}
            <Pressable accessibilityLabel="Open on iNaturalist" style={styles.link} {...NEW_TAB}>
              <ExternalLink size={20} color={theme.accent} />
            </Pressable>
          </Link>
        ) : null}
      </Row>
      {hidden ? null : (
        <>
          {o.notes ? <T as="small">{o.notes}</T> : null}
          {o.comments?.map((c) => (
            <View key={c.uuid}>
              <T as="small" tone="quiet">{c.login}, {day(c.createdAt)}</T>
              <T as="small">{c.body}</T>
            </View>
          ))}
        </>
      )}
    </PhotoPanel>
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
        aria-expanded={expandable ? open : undefined}
        accessibilityLabel={`On record: ${o.taxon ? plainName(o.taxon) : 'no name yet'}. ${by}`}
        accessibilityHint={expandable ? (open ? 'Hides who named it' : 'Shows who named it') : undefined}
        disabled={!expandable} onPress={() => setOpen(!open)} testID="record"
        style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
      >
        <Slip under={open ? 0 : given.length - 1}>
          {o.taxon ? <TaxonName taxon={o.taxon} large /> : <T as="heading" accessibilityRole="text">No name yet</T>}
          <Row style={styles.by}>
            <T as="small" style={styles.fill}>{by}</T>
            {expandable ? <Chevron size={20} color={theme.quiet} /> : null}
          </Row>
        </Slip>
      </Pressable>
      {open ? given.map((i) => <Given key={i.uuid} identification={i} style={styles.given} />) : null}
    </View>
  );
}

/** One name as its giver wrote it. */
export function Given({ identification: i, style }: {
  identification: Identification; style?: ViewStyle;
}) {
  return (
    <Slip style={style}>
      <TaxonName taxon={i.taxon} />
      <T as="small">{i.login}, {day(i.createdAt)}{i.disagreement ? '. Disagrees with the name before' : ''}</T>
      {i.body ? <T as="small" tone="quiet">{i.body}</T> : null}
    </Slip>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  record: { gap: space.xs },
  by: { minHeight: 20 },
  given: { marginLeft: space.l },
  /** As big as a finger, over the gaps around its line. */
  link: {
    width: TOUCH, height: TOUCH, marginVertical: -space.m, marginRight: -space.m,
    alignItems: 'center', justifyContent: 'center',
  },
});
