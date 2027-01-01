import { Image } from 'expo-image';
import { useEffect, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import type { Asked } from '../core/round';
import { credit } from '../core/photo';
import type { ChecklistEntry, Photo, Taxon } from '../core/types';
import type { Picture } from './questions';
import { useGround } from './questions';
import { T } from './primitives';
import { Stand } from './Stand';
import { plainName, TaxonName } from './TaxonName';
import { font, space, useLayout } from './theme';
import { plural } from './words';

const rise = new Keyframe({
  0: { transform: [{ translateY: 56 }] },
  100: { transform: [{ translateY: 0 }], easing: Easing.bezier(0.2, 0.9, 0.25, 1) },
}).duration(280);

type Pictures = (photo: Photo, size: 'medium' | 'large') => Picture;

/** People whose name for the record is this species or something finer. */
const namedBy = ({ question: { observation, species } }: Asked) =>
  new Set(observation.identifications
    .filter((i) => i.current && (i.taxon.id === species.id || i.taxon.ancestors.includes(species.id)))
    .map((i) => i.login)).size;

export const verdict = ({ question, matched }: Asked) =>
  matched ? `Yes, ${plainName(question.species)}`
    : `This is ${plainName(question.species)}`;

/** What the answer was, with the species it is next to the one that was picked, both at the same size. */
export function Reveal({ asked, picture }: { asked: Asked; picture: Pictures }) {
  const { question, pick, matched } = asked;
  const { stack } = useLayout();
  const said = verdict(asked);
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  // Only a wrong answer leaves two species to tell apart. Otherwise the title has the name already.
  const two = pick !== null && !matched;
  const people = namedBy(asked);
  const photoOf = (t: Taxon) => question.choices.find((c) => c.taxon.id === t.id);
  const community = people > 0 ? `${plural(people, 'person', 'people')} gave it this name on iNaturalist.` : 'The name it has on iNaturalist.';
  return (
    <View accessibilityLiveRegion="polite" testID="reveal" style={styles.reveal}>
      <View style={styles.words}>
        <T as="title">{said}</T>
        <T>{community}</T>
      </View>
      <Animated.View entering={rise} style={[styles.halves, stack && styles.stacked]}>
        {two ? <Half entry={photoOf(pick)} taxon={pick} picture={picture}><TaxonName taxon={pick} large /></Half> : null}
        <Half entry={photoOf(question.species)} taxon={question.species} picture={picture} whole={!two}>
          {two ? <TaxonName taxon={question.species} large /> : <T style={styles.latin}>{question.species.name}</T>}
        </Half>
      </Animated.View>
    </View>
  );
}

/** Words on top and the photo at the bottom, so that two of these have their photos at the same height whatever the words need. */
function Half({ entry, taxon, picture, whole = false, children }: {
  entry: ChecklistEntry | undefined; taxon: Taxon; picture: Pictures; whole?: boolean; children: ReactNode;
}) {
  const { height } = useWindowDimensions();
  const { beside, short } = useLayout();
  const photo = entry?.photo ?? undefined;
  const source = photo && picture(photo, 'medium');
  const ground = useGround(photo, source);
  return (
    <Stand colour={ground} style={styles.half}>
      <View style={styles.caption}>
        {children}
        {photo ? <T as="small" tone="quiet">{credit(photo)}</T> : null}
      </View>
      {source ? (
        <Image
          source={source} style={{ width: '100%', height: height * (beside ? 0.5 : short ? 0.22 : 0.25) }} contentFit={whole ? 'contain' : 'cover'} cachePolicy="memory"
          accessibilityLabel={`Another photo of ${plainName(taxon)}`}
        />
      ) : null}
    </Stand>
  );
}

const styles = StyleSheet.create({
  reveal: { flexGrow: 1, gap: space.m },
  words: { paddingHorizontal: space.l, gap: space.xs },
  halves: { flexGrow: 1, flexDirection: 'row' },
  stacked: { flexDirection: 'column' },
  half: { flex: 1 },
  caption: { flexGrow: 1, paddingHorizontal: space.l, paddingVertical: space.m, gap: 2 },
  latin: { fontFamily: font.italic },
});
