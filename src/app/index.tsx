import { Redirect, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLive, useSentNames } from '../ui/app-state';
import { Feed } from '../ui/Feed';
import { Hero } from '../ui/Hero';
import { loadHome } from '../ui/home';
import { ArrowRight, Search, Settings } from '../ui/icons';
import { Button, IconButton, T } from '../ui/primitives';
import { useGround, usePictures } from '../ui/questions';
import { Stand } from '../ui/Stand';
import { space } from '../ui/theme';
import { Wall } from '../ui/Wall';
import { plural } from '../ui/words';

/** Opens on the next photo that waits, with what happened to earlier names above it. */
export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const home = useLive(loadHome);
  const names = useSentNames();
  const picture = usePictures();
  const hero = home?.hero;
  const photo = hero && (hero.kind === 'name' ? hero.observation : hero.question.observation).photos[0];
  const source = photo && picture?.(photo, 'large');
  const ground = useGround(photo ?? undefined, source ?? undefined);

  if (!home || !names || !picture) return null;
  if (home.fresh) return <Redirect href="/round" />;

  const settled = names.filter((n) => n.record?.grade === 'research' && n.result?.kind !== 'disagreed' && n.result?.kind !== 'withdrawn').length;
  const differ = names.filter((n) => n.unseen && n.result?.kind === 'disagreed').length;
  const news = [
    home.held > 0 && `${plural(home.held, 'name needs', 'names need')} another look`,
    home.ready > 0 && `${plural(home.ready, 'name')} ready to send`,
    differ > 0 && `${plural(differ, 'person', 'people')} disagreed with you`,
    settled > 0 && `${plural(settled, 'record')} you named ${settled === 1 ? 'is' : 'are'} now research grade`,
  ].filter((line) => line !== false);
  const naming = home.feeds.some((f) => f.pack.kind === 'identify');
  const met = home.species.filter((s) => home.matched.has(s.taxon.id)).length;

  return (
    <Stand colour={ground} screen style={styles.fill}>
      <ScrollView
        contentContainerStyle={[styles.page, {
          paddingTop: insets.top, paddingBottom: insets.bottom + space.xxl, paddingLeft: insets.left, paddingRight: insets.right,
        }]}
      >
        <View>
          <View style={styles.top}>
            <Button label="I know a group" icon={Search} kind="plain" onPress={() => router.push('/new')} testID="new-pack" />
            <IconButton icon={Settings} label="Settings" onPress={() => router.push('/settings')} />
          </View>
          {hero && source ? <Hero hero={hero} source={source} /> : null}
        </View>
        {news.length > 0 || home.sent > 0 ? (
          <View style={styles.section}>
            <T as="heading">Your names</T>
            {news.map((line) => <T key={line}>{line}</T>)}
            <Button label={home.held > 0 ? 'Look again' : home.ready > 0 ? 'Check and send' : 'See what happened'} icon={ArrowRight} kind="tonal" onPress={() => router.push('/outbox')} testID="outbox" />
          </View>
        ) : null}
        {naming ? null : (
          <View style={styles.section}>
            <T as="heading">Some records need one more name</T>
            <T>When a second person names the same species, iNaturalist usually counts a record as research grade, and researchers can use it. Find the ones you can settle.</T>
            <Button label="Find records to settle" kind={hero ? 'tonal' : 'filled'} onPress={() => router.push('/new')} testID="settle" />
          </View>
        )}
        {home.feeds.map(({ pack, photos }) => <Feed key={pack.id} pack={pack} photos={photos} />)}
        <View style={styles.wall}>
          <View style={styles.section}>
            <T as="heading">{met === 0 ? 'Species to meet' : `You have matched ${met} of ${home.species.length}`}</T>
            <T>{home.speciesNear ? 'The most recorded species around here.' : 'The species in your first round.'} Each gets its colour once you match it.</T>
          </View>
          <Wall species={home.species} matched={home.matched} />
        </View>
      </ScrollView>
    </Stand>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { gap: space.xxl, width: '100%', maxWidth: 1080, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xs, minHeight: 56 },
  section: { gap: space.m, paddingHorizontal: space.l, maxWidth: 640 },
  wall: { gap: space.l },
});
