import { Redirect, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CLIENT_ID } from '../api/session';
import { useApp, useLive, useSentNames, useWaits } from '../ui/app-state';
import { Feed } from '../ui/Feed';
import { GROUP_KEYS, GroupTile } from '../ui/Groups';
import { Hero } from '../ui/Hero';
import { loadHome } from '../ui/home';
import { ArrowRight, Search, Settings } from '../ui/icons';
import { Button, IconButton, T } from '../ui/primitives';
import { useGround, usePictures } from '../ui/questions';
import { Stand } from '../ui/Stand';
import { space } from '../ui/theme';
import { Wall } from '../ui/Wall';
import { goesAlone, plural } from '../ui/words';

/** Opens on the next photo that waits, with what happened to earlier names above it. */
export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const home = useLive(loadHome);
  const names = useSentNames();
  const waits = useWaits();
  const { online, login } = useApp();
  const picture = usePictures();
  const hero = home?.hero;
  const shown = hero && (hero.kind === 'name' ? hero.observation : hero.question.observation);
  const photo = shown?.photos[0];
  const source = photo && picture?.(photo, 'large');
  const ground = useGround(photo, source ?? undefined, shown?.taxon);

  if (!home || !names || !waits || !picture) return null;
  if (home.fresh) return <Redirect href="/round" />;

  const settled = names.filter((n) => n.finished).length;
  const differ = names.filter((n) => n.unseen && n.result?.kind === 'disagreed').length;
  const asking = home.ready.filter(waits).length;
  const going = home.ready.length - asking;
  const news = [
    differ > 0 && `Someone disagrees on ${plural(differ, 'record')}. Look again`,
    home.held > 0 && `${plural(home.held, 'name needs', 'names need')} another look`,
    asking > 0 && `${plural(asking, 'name')} ${CLIENT_ID ? 'ready to send' : 'on this phone'}`,
    // With a connection they are gone in a moment, and a line would take everything under it along. The button says it.
    going > 0 && !online && goesAlone(going, online),
    settled > 0 && `${plural(settled, 'record')} became research grade after your name`,
  ].filter((line) => line !== false);
  const next = home.held > 0 ? 'Look again'
    : asking > 0 && CLIENT_ID ? 'Check and send'
      : going + home.sending > 0 && online ? `${plural(going + home.sending, 'name')} on the way`
        : home.sent > 0 ? 'See what happened' : 'See your names';
  const met = home.species.filter((s) => home.matched.has(s.taxon.id)).length;

  return (
    <Stand colour={ground} screen style={[styles.fill, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.page, {
          paddingBottom: insets.bottom + space.xxl, paddingLeft: insets.left, paddingRight: insets.right,
        }]}
      >
        <View>
          <View style={styles.top}>
            <Button label="I know a group" icon={Search} kind="plain" onPress={() => router.push('/new')} testID="new-pack" />
            <View style={styles.account}>
              {login ? <T as="small" numberOfLines={1} style={styles.login}>{login}</T>
                : CLIENT_ID ? <Button label="Sign in" kind="plain" onPress={() => router.push('/settings')} testID="account" /> : null}
              <IconButton icon={Settings} label="Settings" onPress={() => router.push('/settings')} />
            </View>
          </View>
          {hero && source ? <Hero hero={hero} source={source} /> : null}
        </View>
        {news.length > 0 || going > 0 || home.sent > 0 ? (
          <View style={styles.section}>
            <T as="heading">Your names</T>
            {news.map((line) => <T key={line}>{line}</T>)}
            <Button label={next} icon={ArrowRight} kind="tonal" onPress={() => router.push('/outbox')} testID="outbox" />
          </View>
        ) : null}
        {home.feeds.map((feed) => <Feed key={feed.pack.id} {...feed} />)}
        <View style={styles.groups}>
          <View style={styles.section}>
            <T as="heading">Real records wait for a second name</T>
            <T>Most already have one. If you reach the same species on your own, the record will probably become research grade. Start with what you know.</T>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {GROUP_KEYS.map((g) => <GroupTile key={g} group={g} width={132} onPress={() => router.push({ pathname: '/new', params: { group: g } })} />)}
          </ScrollView>
        </View>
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
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', paddingHorizontal: space.xs, minHeight: 56 },
  account: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },
  login: { maxWidth: 120 },
  section: { gap: space.m, paddingHorizontal: space.l, maxWidth: 640 },
  wall: { gap: space.l },
  groups: { gap: space.l },
  strip: { gap: space.s, paddingHorizontal: space.l },
});
