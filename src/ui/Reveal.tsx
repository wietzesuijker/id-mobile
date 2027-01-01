import { Image } from 'expo-image';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';
import type { Asked } from '../core/round';
import { credit } from '../core/photo';
import type { ChecklistEntry, Photo, Taxon } from '../core/types';
import type { Picture } from './questions';
import { T } from './primitives';
import { plainName, TaxonName } from './TaxonName';
import { HEAD, space, useLayout } from './theme';
import { plural } from './words';

/** A keyframe given as `entering` would keep the size it had on the web, also after the phone is turned. */
const rise = {
  animationName: { from: { transform: [{ translateY: 56 }] }, to: { transform: [{ translateY: 0 }] } },
  animationDuration: 280, animationTimingFunction: cubicBezier(0.2, 0.9, 0.25, 1),
} as const;

type Pictures = (photo: Photo, size: 'medium' | 'large') => Picture;

/** People whose name for the record is this species or something finer. */
const namedBy = ({ question: { observation, species } }: Asked) =>
  new Set(observation.identifications
    .filter((i) => i.current && (i.taxon.id === species.id || i.taxon.ancestors.includes(species.id)))
    .map((i) => i.login)).size;

export const verdict = ({ question, matched }: Asked) =>
  matched ? `Yes, ${plainName(question.species)}`
    : `This is ${plainName(question.species)}`;

/** What the answer was, with the species it is next to the one that was picked or could have been, both at the same size. */
export function Reveal({ asked, picture }: { asked: Asked; picture: Pictures }) {
  const { question, pick, matched } = asked;
  const { stack, beside } = useLayout();
  const still = useReducedMotion();
  const said = verdict(asked);
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  const { species } = question;
  const other = pick && !matched ? pick : question.choices.find((c) => c.taxon.id !== species.id)?.taxon;
  const people = namedBy(asked);
  const photoOf = (t: Taxon) => question.choices.find((c) => c.taxon.id === t.id);
  const community = people > 0 ? `${plural(people, 'person', 'people')} gave it this name on iNaturalist.` : 'The name it has on iNaturalist.';
  return (
    <View accessibilityLiveRegion="polite" testID="reveal" style={styles.reveal}>
      <View style={styles.words}>
        <T as="title">{said}</T>
        <T>{community}</T>
      </View>
      <Animated.View style={[styles.halves, (stack || beside) && styles.stacked, !still && rise]}>
        <Half entry={photoOf(species)} taxon={species} picture={picture} />
        {other ? <Half entry={photoOf(other)} taxon={other} picture={picture} /> : null}
      </Animated.View>
    </View>
  );
}

/** Words on top and the photo at the bottom, so that two of these have their photos at the same height whatever the words need. */
function Half({ entry, taxon, picture }: { entry: ChecklistEntry | undefined; taxon: Taxon; picture: Pictures }) {
  const { height } = useWindowDimensions();
  const { beside, short } = useLayout();
  const photo = entry?.photo ?? undefined;
  return (
    <View style={styles.half}>
      <View style={styles.caption}>
        <TaxonName taxon={taxon} large />
        {photo ? <T as="small" tone="quiet">{credit(photo)}</T> : null}
      </View>
      {photo ? (
        <Image
          source={picture(photo, beside ? 'large' : 'medium')} style={{ width: '100%', height: height * (beside ? 0.27 : short ? 0.22 : 0.25) }} contentFit="cover" contentPosition={HEAD} cachePolicy="memory"
          accessibilityLabel={`Another photo of ${plainName(taxon)}`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  reveal: { flexGrow: 1, gap: space.m },
  words: { paddingHorizontal: space.l, gap: space.xs },
  halves: { flexGrow: 1, flexDirection: 'row', gap: 2 },
  stacked: { flexDirection: 'column' },
  half: { flex: 1 },
  caption: { flexGrow: 1, paddingHorizontal: space.l, paddingVertical: space.m, gap: 2 },
});
