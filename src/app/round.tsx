import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROUND } from '../core/round';
import { credit } from '../core/photo';
import { Choices } from '../ui/Choices';
import { Search, X } from '../ui/icons';
import { placeAndDate } from '../ui/ObservationView';
import { Button, IconButton, T } from '../ui/primitives';
import { useGround, usePictures, useRound } from '../ui/questions';
import { Reveal } from '../ui/Reveal';
import { RoundEnd } from '../ui/RoundEnd';
import { Stand } from '../ui/Stand';
import { plainName } from '../ui/TaxonName';
import { BRAND, space, useLayout, useTheme } from '../ui/theme';
import { WholePhoto } from '../ui/WholePhoto';

/** Eight photos, each with a few species to pick from, and after every pick what it is. */
export default function RoundScreen() {
  const { feed } = useLocalSearchParams<{ feed?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { beside, short } = useLayout();
  const picture = usePictures();
  const { question, answer, asked, pick, next, again } = useRound(feed);
  const photo = question?.observation.photos[0];
  const source = photo && picture?.(photo, 'large');
  const ground = useGround(photo, source);
  const over = question === null;
  const scroll = useRef<ScrollViewInstance>(null);
  const shown = question?.observation.uuid;
  useEffect(() => scroll.current?.scrollTo({ y: 0, animated: false }), [shown, answer]);

  if (question === undefined || !picture) return null;
  if (question === null && asked.length === 0) return <Redirect href="/" />;

  const home = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const words = question ? (
    answer ? <Reveal asked={answer} picture={picture} /> : (
      <View style={styles.ask}>
        <View style={styles.words}>
          <T as="title">{ask(question.choices.map((c) => plainName(c.taxon)))}</T>
          {feed || asked.length > 0 ? null : <T>Tell look-alikes apart, eight photos at a time.</T>}
        </View>
        <Choices choices={question.choices} picture={picture} onPick={pick} />
      </View>
    )
  ) : null;

  return (
    <Stand colour={over ? BRAND : ground} screen style={[styles.fill, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <Bands asked={asked.map((a) => a.matched)} />
      <View style={styles.top}>
        <IconButton icon={X} label="Close" onPress={home} testID="close-round" />
        <T as="strong" accessibilityRole="text">{question ? `${asked.length + (answer ? 0 : 1)} of ${ROUND}` : ''}</T>
        <Button label="I know a group" icon={Search} kind="plain" onPress={() => router.push('/new')} testID="know-a-group" />
      </View>
      {question && photo && source ? (
        <>
          <View style={[styles.fill, beside && styles.beside]}>
            {beside ? <View style={styles.fill}><Record question={question} source={source} share={0.8} /></View> : null}
            <ScrollView ref={scroll} style={styles.fill} contentContainerStyle={styles.body}>
              {beside ? null : <Record question={question} source={source} share={short ? 0.32 : 0.4} />}
              {words}
            </ScrollView>
          </View>
          <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.m) }]}>
            {answer
              ? <Button label={asked.length === ROUND ? 'See how it went' : 'Next photo'} onPress={next} testID="next" />
              : <Button label="Not sure, show me" kind="plain" onPress={() => pick(null)} testID="show-me" />}
          </View>
        </>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.l }}>
          <View style={styles.column}>
            <RoundEnd asked={asked} picture={picture} onName={() => router.replace('/new')} onAgain={feed ? again : undefined} />
          </View>
        </ScrollView>
      )}
    </Stand>
  );
}

const ask = (names: string[]) => (names.length === 2 ? `${names[0]} or ${names[1]}?` : 'Which of these is it?');

function Record({ question: { observation }, source, share }: {
  question: NonNullable<ReturnType<typeof useRound>['question']>; source: number | string; share: number;
}) {
  const router = useRouter();
  return (
    <View>
      <WholePhoto
        picture={source} share={share} label="Photo of the record, open it large"
        onPress={() => router.push({ pathname: '/photos/[uuid]', params: { uuid: observation.uuid } })}
      />
      <View style={styles.credit}>
        <T as="small" tone="quiet">{placeAndDate(observation)}. {credit(observation.photos[0]!)}</T>
      </View>
    </View>
  );
}

/** One band for each photo of the round. Filled for a match, half high for a miss. */
function Bands({ asked }: { asked: boolean[] }) {
  const theme = useTheme();
  return (
    <View style={styles.bands} aria-hidden>
      {Array.from({ length: ROUND }, (_, i) => (
        <View
          key={i}
          style={[styles.band, { backgroundColor: asked[i] === undefined ? theme.press : theme.ink, height: asked[i] === false ? 2 : 6 }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  beside: { flexDirection: 'row', gap: space.l },
  bands: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 6, marginTop: space.xs, paddingHorizontal: space.l },
  band: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xs },
  body: { flexGrow: 1, gap: space.m },
  ask: { flexGrow: 1, gap: space.m },
  words: { paddingHorizontal: space.l, gap: space.xs },
  credit: { paddingHorizontal: space.l, paddingTop: space.s },
  bar: { paddingHorizontal: space.l, paddingTop: space.s, width: '100%', maxWidth: 640, alignSelf: 'center' },
  column: { width: '100%', maxWidth: 720, alignSelf: 'center' },
});
