import { Link, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import type { Identification, Observation } from '../core/types';
import { text } from '../text';
import { useApp } from './app-state';
import { ChevronDown, ChevronUp, ExternalLink } from './icons';
import { PhotoPanel } from './PhotoPanel';
import { Button, Row, T } from './primitives';
import { Slip } from './Slip';
import { plainName, TaxonName } from './TaxonName';
import { space, TOUCH, useTheme } from './theme';
import { day, namedBy, written } from './words';

export const placeAndDate = (o: Observation) =>
  [o.place, o.observedOn && day(o.observedOn)].filter(Boolean).join(', ') || text.record.noPlaceOrDate;

/** The same as a sentence. In some languages a date already ends in a full stop. */
export const placeAndDateSentence = (o: Observation) => placeAndDate(o).replace(/\.?$/, '.');

const NEW_TAB = { hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } };

/** The photo, what the record says, and whatever the screen lets you do about it. */
export function ObservationView({ observation: o, stored, above, children }: {
  observation: Observation;
  stored: Map<number, string>;
  above?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { online } = useApp();
  return (
    <PhotoPanel
      observation={o} stored={stored} actions={children} tall={!!above}
      subject={!o.taxon ? text.record.toName : plainName(o.taxon)}
    >
      {above}
      <Record key={o.uuid} observation={o} />
      <Row>
        <T as="small" tone="quiet" style={styles.fill}>
          {o.obscured ? text.record.hiddenPlace(placeAndDate(o)) : placeAndDate(o)}
        </T>
        {online ? (
          <Link href={`https://www.inaturalist.org/observations/${o.id}`} asChild>
            {/* Link hands on neither its own target nor a style that is a function or a list. */}
            <Pressable accessibilityLabel={text.openOnINaturalist} style={styles.link} {...NEW_TAB}>
              <ExternalLink size={20} color={theme.accent} />
            </Pressable>
          </Link>
        ) : null}
      </Row>
      {o.notes ? <T as="small" dir="auto">{written(o.notes)}</T> : null}
      {o.comments?.map((c) => (
        <View key={c.uuid}>
          <T as="small" tone="quiet">{c.login}, {day(c.createdAt)}</T>
          <T as="small" dir="auto">{written(c.body)}</T>
        </View>
      ))}
      <ToReport uuid={o.uuid} />
    </PhotoPanel>
  );
}

export function ToReport({ uuid }: { uuid: string }) {
  const router = useRouter();
  return (
    <View style={styles.report}>
      <Button kind="plain" label={text.record.report} testID="to-report" onPress={() => router.push({ pathname: '/report/[uuid]', params: { uuid } })} />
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
        aria-expanded={expandable ? open : undefined}
        accessibilityLabel={text.record.onRecord(o.taxon ? plainName(o.taxon) : text.record.onRecordUnnamed, by)}
        accessibilityHint={expandable ? (open ? text.record.hideNames : text.record.showNames) : undefined}
        disabled={!expandable} onPress={() => setOpen(!open)} testID="record"
        style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
      >
        <Slip>
          {o.taxon ? <TaxonName taxon={o.taxon} large /> : <T as="heading" accessibilityRole="text">{text.record.noNameYet}</T>}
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
      <T as="small">{i.login}, {day(i.createdAt)}</T>
      {i.disagreement ? <T as="small">{text.record.disagrees}</T> : null}
      {i.body ? <T as="small" tone="quiet" dir="auto">{written(i.body)}</T> : null}
    </Slip>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  record: { gap: space.xs },
  by: { minHeight: 20 },
  given: { marginLeft: space.l },
  /** The words start where the other lines do. */
  report: { alignSelf: 'flex-start', marginLeft: -space.l },
  /** As big as a finger, over the gaps around its line. */
  link: {
    width: TOUCH, height: TOUCH, marginVertical: -space.m, marginRight: -space.m,
    alignItems: 'center', justifyContent: 'center',
  },
});
