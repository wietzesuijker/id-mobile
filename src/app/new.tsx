import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { ApiError } from '../api/client';
import { rich } from '../core/colour';
import type { Focus, PackFilter, PackKind } from '../core/filter';
import type { Position } from '../core/types';
import { here } from '../platform/here';
import { useApp } from '../ui/app-state';
import { useBegin } from '../ui/begin';
import { type Choice, Finder, useFinder } from '../ui/Finder';
import { GROUP, GROUP_KEYS, type GroupKey, GroupTile } from '../ui/Groups';
import { ArrowRight } from '../ui/icons';
import { Page } from '../ui/Page';
import { Actions, Button, Chip, T } from '../ui/primitives';
import { Stand } from '../ui/Stand';
import { plainName } from '../ui/TaxonName';
import { BRAND, radius, space, useTheme } from '../ui/theme';
import { couldNot } from '../ui/words';

const TRIPS = [null, 50, 100, 200];
/** Twenty insect records took 10 MB with the photos of the species to compare. */
const MB_EACH = 0.5;
const ORDERS = { random: 'A mix', newest: 'Newest', waited: 'Waited a week', oldest: 'Oldest' } as const;
const RECORDS: Record<Focus | 'all', { label: string; says: string }> = {
  finish: {
    label: 'One more name needed',
    says: 'Someone has named the species. If you reach the same one on your own, the record will probably become research grade.',
  },
  stuck: { label: 'Stuck above species', says: 'Named only as far as a genus, a family or wider. One step closer already helps.' },
  threatened: {
    label: 'Listed as threatened',
    says: 'Species with a threatened status somewhere. iNaturalist hides the exact place of some of these.',
  },
  introduced: { label: 'Introduced there', says: 'Species that people brought to the place where the photo was taken.' },
  unexpected: {
    label: 'Not expected there',
    says: 'iNaturalist does not expect the species at that place. The name may be wrong, the species may be new there, or the map it uses may have a gap.',
  },
  all: { label: 'All that wait', says: 'Every record with a photo that still needs a name.' },
};

type What = { group: GroupKey } | { taxon: Choice } | null;
type Where = { kind: 'near' } | { kind: 'place'; place: Choice | null } | { kind: 'anywhere' };
type Setup = { what: What; where: Where; records: Focus | 'all'; order: PackFilter['order']; trip?: number | null };

const START: Setup = { what: null, where: { kind: 'anywhere' }, records: 'finish', order: 'random' };
const SETTING = 'last-group';

const isGroup = (key: string | undefined): key is GroupKey => key !== undefined && Object.hasOwn(GROUP, key);

/** Nothing that waits without any name can stop at a species, be threatened, be introduced or be out of place. */
const unnamed = (what: What) => what !== null && 'group' in what && what.group === 'unnamed';

function filterOf({ what, where, records, order, trip }: Setup, near: Position | null, kind: PackKind): PackFilter {
  const group = what && 'group' in what && what.group !== 'any' ? what.group : null;
  return {
    group, taxon: what && 'taxon' in what ? what.taxon : null,
    place: where.kind === 'place' ? where.place : null, near,
    order, focus: records === 'all' || unnamed(what) ? null : records, trip: kind === 'practice' ? null : trip,
  };
}

const nameOf = (what: NonNullable<What>) => ('taxon' in what ? what.taxon.label : GROUP[what.group].name);

/** Someone says what they know, and gets photos of exactly that to put a name to. */
export default function KnowAGroup() {
  const { group, learn } = useLocalSearchParams<{ group?: string; learn?: string }>();
  const { store } = useApp();
  const [setup, setSetup] = useState<Setup | null>(null);

  useEffect(() => {
    void store.setting(SETTING).then((saved) => {
      const last = saved ? JSON.parse(saved) as Setup : START;
      // Another version of the app may have saved a choice that this one does not have.
      if (!(last.records in RECORDS)) last.records = START.records;
      setSetup(isGroup(group) ? { ...last, what: { group } } : last);
    });
  }, [store, group]);

  if (!setup) return null;
  const { what } = setup;
  return (
    <Stand colour={what && 'group' in what ? rich(GROUP[what.group].mean) : BRAND} screen style={styles.fill}>
      <Form setup={setup} change={(part) => setSetup({ ...setup, ...part })} learn={learn === '1'} />
    </Stand>
  );
}

function Form({ setup, change, learn }: {
  setup: Setup; change: (part: Partial<Setup>) => void;
  /** Someone comes from the first round, so learning is the next step for them. */
  learn: boolean;
}) {
  const theme = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { store, api, online } = useApp();
  const beginFeed = useBegin();
  const [busy, setBusy] = useState<PackKind | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const taxa = useFinder(async (q) =>
    (await api.searchTaxa(q)).map((t) => ({ id: t.id, label: plainName(t), detail: `${t.rank} ${t.name}` })));
  const places = useFinder((q) => api.searchPlaces(q));
  const { what, where, records, order, trip = null } = setup;
  const set = (part: Partial<Setup>) => { change(part); setProblem(null); };

  const column = Math.min(width, 640) - 2 * space.l;
  const across = column >= 500 ? 4 : column >= 320 ? 3 : 2;
  const tile = Math.floor((column - (across - 1) * space.m) / across);

  const begin = async (kind: PackKind) => {
    if (!what) return;
    if (where.kind === 'place' && !where.place) {
      await places.run();
      setProblem(places.query.trim() ? `Choose what you mean by “${places.query.trim()}” above.` : 'Choose a place above, or “Anywhere”.');
      return;
    }
    setBusy(kind);
    setProblem(null);
    try {
      const near = where.kind === 'near' ? await here() : null;
      if (where.kind === 'near' && !near) {
        setProblem('This phone did not say where it is. Choose a place by name instead.');
        return;
      }
      const id = await beginFeed(nameOf(what), filterOf(setup, near, kind), kind);
      if (!id) {
        setProblem(kind === 'practice' ? 'Nobody has settled enough records of these there yet. Try a wider group or place.'
          : order === 'waited' ? 'Nothing there has waited a week for a name. Try “A mix”, or a wider group or place.'
            : 'Nothing there waits for this right now. Try other records, or a wider group or place.');
        return;
      }
      // Losing what this screen remembers is no reason to call it a failure.
      await store.saveSetting(SETTING, JSON.stringify(setup)).catch(() => {});
      router.replace(kind === 'practice' ? { pathname: '/round', params: { feed: id } } : { pathname: '/pack/[id]', params: { id } });
    } catch (e) {
      setProblem(couldNot[e instanceof ApiError ? e.kind : 'unsaved']);
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <Stack.Screen
      options={{ title: '', headerStyle: { backgroundColor: theme.page }, headerTintColor: theme.ink, contentStyle: { backgroundColor: theme.page } }}
    />
  );

  if (!what)
    return (
      <>
        {header}
        <Page>
          <T as="title">{learn ? 'What do you want to learn?' : 'What do you know?'}</T>
          <Finder label="Search for a family, a genus or a species" chosen={null} finder={taxa} onChoose={(taxon) => { if (taxon) set({ what: { taxon } }); }} />
          <View style={[styles.wrap, { gap: space.m }]}>
            {GROUP_KEYS.map((g) => <GroupTile key={g} group={g} width={tile} onPress={() => set({ what: { group: g } })} />)}
          </View>
        </Page>
      </>
    );

  return (
    <>
      {header}
      <Page
        bar={
          <>
            {problem ? <T tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
            {online ? null : <T as="small">Connect to get new photos.</T>}
            <Actions>
              {unnamed(what) ? null : (
                <Button label="Learn them first" kind={learn ? 'filled' : 'tonal'} grow busy={busy === 'practice'} disabled={busy !== null} onPress={() => void begin('practice')} testID="learn" />
              )}
              <Button label="Name photos" icon={ArrowRight} kind={learn && !unnamed(what) ? 'tonal' : 'filled'} grow busy={busy === 'identify'} disabled={busy !== null} onPress={() => void begin('identify')} testID="download" />
            </Actions>
          </>
        }
      >
        <View style={styles.what}>
          {'group' in what ? <Image source={GROUP[what.group].photo} contentFit="cover" accessibilityLabel="" style={[styles.photo, { backgroundColor: theme.card }]} /> : null}
          <View style={styles.names}>
            <T as="title">{nameOf(what)}</T>
            <View style={styles.wrap}><Button label="Choose another" kind="tonal" onPress={() => set({ what: null })} /></View>
          </View>
        </View>
        <Part title="Where">
          <View style={styles.wrap} accessibilityRole="radiogroup">
            <Chip label="Near me" selected={where.kind === 'near'} onPress={() => set({ where: { kind: 'near' } })} />
            <Chip label="Anywhere" selected={where.kind === 'anywhere'} onPress={() => set({ where: { kind: 'anywhere' } })} />
            <Chip label="A place" selected={where.kind === 'place'} onPress={() => set({ where: { kind: 'place', place: null } })} />
          </View>
          {where.kind === 'place' ? (
            <Finder label="Country, region or park" chosen={where.place} finder={places} onChoose={(place) => set({ where: { kind: 'place', place } })} />
          ) : null}
        </Part>
        {unnamed(what) ? null : (
          <Part title="Which records">
            <View style={styles.wrap} accessibilityRole="radiogroup">
              {(Object.keys(RECORDS) as (keyof typeof RECORDS)[]).map((r) => (
                <Chip key={r} label={RECORDS[r].label} selected={records === r} onPress={() => set({ records: r })} />
              ))}
            </View>
            <T>{RECORDS[records].says}</T>
          </Part>
        )}
        <Part title="Which first">
          <View style={styles.wrap} accessibilityRole="radiogroup">
            {(Object.keys(ORDERS) as (keyof typeof ORDERS)[]).map((o) => (
              <Chip key={o} label={ORDERS[o]} selected={order === o} onPress={() => set({ order: o })} />
            ))}
          </View>
          {order === 'newest' ? (
            <T as="small" tone="quiet">Other people often get to new records within a week. Name these soon, or choose “Waited a week”.</T>
          ) : null}
        </Part>
        <Part title="How many">
          <View style={styles.wrap} accessibilityRole="radiogroup">
            {TRIPS.map((t) => (
              <Chip key={t} label={t ? `${t} for a trip` : 'A few at a time'} selected={trip === t} onPress={() => set({ trip: t })} />
            ))}
          </View>
          <T>
            {trip ? `About ${trip * MB_EACH} MB, also on mobile data. Keep the app open until Home says they are all saved. Then you can name them without signal.`
              : 'More come as you go, whenever you are connected.'}
          </T>
        </Part>
      </Page>
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.part}>
      <T as="heading">{title}</T>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  what: { flexDirection: 'row', gap: space.l, alignItems: 'center' },
  photo: { width: 132, height: 132, borderRadius: radius },
  names: { flex: 1, gap: space.m },
  part: { gap: space.m, paddingTop: space.s },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
