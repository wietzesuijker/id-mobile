import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { Download, X } from '../ui/icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { ApiError } from '../api/client';
import { GROUPS, PACK_SIZES, type PackFilter } from '../core/filter';
import { createPack } from '../sync/download';
import { useApp } from '../ui/app-state';
import { Page } from '../ui/Page';
import { Button, Card, Chip, IconButton, Input, Row, T } from '../ui/primitives';
import { plainName } from '../ui/TaxonName';
import { space, useTheme } from '../ui/theme';
import { couldNot } from '../ui/words';

const GROUP_NAMES: Record<NonNullable<PackFilter['group']>, string> = {
  unnamed: 'No name yet',
  Plantae: 'Plants', Aves: 'Birds', Insecta: 'Insects', Fungi: 'Fungi', Mammalia: 'Mammals', Reptilia: 'Reptiles',
  Amphibia: 'Amphibians', Actinopterygii: 'Ray-finned fishes', Arachnida: 'Arachnids', Mollusca: 'Molluscs',
};
const ORDERS = { newest: 'Newest', waited: 'Waited a week', oldest: 'Oldest', random: 'Random' } as const;
/** Mean large photo is about 290 KB, with 1.75 photos per observation (30 and 200 sampled from the live API). */
const MB_EACH = 0.5;
/** Photos to compare with: about 172 of the 200 commonest species had one that may be kept, at 0.12 MB each. */
const MB_TO_COMPARE = 20;

type Choice = { id: number; label: string };
type Setup = { filter: PackFilter; size: number; blind: boolean };
const START: Setup = {
  filter: { group: null, taxon: null, place: null, order: 'newest' }, size: 50, blind: false,
};

export default function NewPack() {
  const theme = useTheme();
  const router = useRouter();
  const { store, api, login, fill } = useApp();
  const [setup, setSetup] = useState(START);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { filter, size, blind } = setup;
  const taxa = useFinder(async (q) =>
    (await api.searchTaxa(q)).map((t) => ({ id: t.id, label: plainName(t), detail: `${t.rank} ${t.name}` })));
  const places = useFinder((q) => api.searchPlaces(q));
  const change = (f: Partial<PackFilter>) => setSetup((s) => ({ ...s, filter: { ...s.filter, ...f } }));

  useEffect(() => {
    void store.setting('last-setup').then((saved) => saved && setSetup(JSON.parse(saved) as Setup));
  }, [store]);

  const label = [
    filter.taxon?.label ?? (filter.group ? GROUP_NAMES[filter.group] : 'Everything'),
    filter.place?.label,
  ].filter(Boolean).join(', ');

  const download = async () => {
    const unchosen = [!filter.taxon && taxa, !filter.place && places].filter((f) => f && f.query.trim());
    for (const f of unchosen) if (f) await f.run();
    if (unchosen[0]) {
      setProblem(`Choose what you mean by “${unchosen[0].query.trim()}” above, or clear it.`);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const id = randomUUID();
      const found = await createPack(store, api, { id, label, filter, size, blind }, login !== null);
      if (found === 0) {
        setProblem(filter.order === 'waited'
          ? 'Nothing there has waited a week for a name. Try “Newest”, or a wider group or place.'
          : 'Nothing needs a name there right now. Try a wider group or place.');
        return;
      }
      void fill(id);
      router.back();
      // The pack is saved. Losing what this form remembers is no reason to call it a failure.
      await store.saveSetting('last-setup', JSON.stringify(setup)).catch(() => {});
    } catch (e) {
      setProblem(couldNot[e instanceof ApiError ? e.kind : 'unsaved']);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page
      bar={
        <>
          {problem ? <T tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
          <Button
            label={`Download ${size}, about ${Math.round(size * MB_EACH + MB_TO_COMPARE)} MB`} icon={Download} busy={busy}
            testID="download" onPress={() => void download()}
          />
        </>
      }
    >
      <Section title="What">
        {filter.taxon ? null : (
          <View style={styles.wrap} accessibilityRole="radiogroup">
            <Chip label="Everything" selected={!filter.group} onPress={() => change({ group: null })} />
            {(['unnamed', ...GROUPS] as const).map((g) => (
              <Chip key={g} label={GROUP_NAMES[g]} selected={filter.group === g} onPress={() => change({ group: g })} />
            ))}
          </View>
        )}
        <Finder
          label="Or one taxon, such as a family or genus" chosen={filter.taxon}
          onChoose={(taxon) => { change({ taxon }); setProblem(null); }} finder={taxa}
        />
      </Section>
      <Section title="Where">
        <Finder
          label="Country, region or park" chosen={filter.place} finder={places}
          onChoose={(place) => { change({ place }); setProblem(null); }}
        />
      </Section>
      <Section title="Which first">
        <View style={styles.wrap} accessibilityRole="radiogroup">
          {(Object.keys(ORDERS) as (keyof typeof ORDERS)[]).map((o) => (
            <Chip key={o} label={ORDERS[o]} selected={filter.order === o} onPress={() => change({ order: o })} />
          ))}
        </View>
        <T as="small" tone="quiet">
          Sending days later? Other people have often settled new records by then. Those that waited a week are seldom settled so soon.
        </T>
      </Section>
      <Section title="How many">
        <View style={styles.wrap} accessibilityRole="radiogroup">
          {PACK_SIZES.map((n) => (
            <Chip key={n} label={String(n)} selected={size === n} onPress={() => setSetup((s) => ({ ...s, size: n }))} />
          ))}
        </View>
      </Section>
      <Card>
        <Row>
          <View style={styles.fill}>
            <T as="strong">Name it first</T>
            <T as="small" tone="quiet">Hide the names other people gave until you have given yours.</T>
          </View>
          <Switch
            value={blind} onValueChange={(b) => setSetup((s) => ({ ...s, blind: b }))}
            trackColor={{ true: theme.accent, false: theme.quiet }} thumbColor={theme.card}
            accessibilityLabel="Name it first" testID="blind"
          />
        </Row>
      </Card>
    </Page>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <T as="heading">{title}</T>
      {children}
    </View>
  );
}

type Found = Choice & { detail?: string };

function useFinder(search: (q: string) => Promise<Found[]>) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; list: Found[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const typed = query.trim();
  return {
    query, setQuery, problem, busy,
    found: found?.query === typed ? found.list : null,
    async run() {
      if (typed.length < 2) return;
      setProblem(null);
      setBusy(true);
      try {
        setFound({ query: typed, list: await search(typed) });
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        setProblem(couldNot[e.kind]);
      } finally {
        setBusy(false);
      }
    },
  };
}

function Finder({ label, chosen, onChoose, finder: { query, setQuery, found, problem, busy, run } }: {
  label: string; chosen: Choice | null; onChoose: (c: Choice | null) => void;
  finder: ReturnType<typeof useFinder>;
}) {
  if (chosen)
    return (
      <Card tone="tint">
        <Row>
          <T as="strong" style={styles.fill}>{chosen.label}</T>
          <IconButton icon={X} label={`Remove ${chosen.label}`} onPress={() => onChoose(null)} />
        </Row>
      </Card>
    );
  return (
    <View style={styles.section}>
      <T as="small" tone="quiet">{label}</T>
      <Row>
        <Input
          value={query} onChangeText={setQuery} onSubmitEditing={() => void run()} returnKeyType="search"
          accessibilityLabel={label} autoCorrect={false} style={styles.fill}
        />
        <Button kind="tonal" label="Search" busy={busy} onPress={() => void run()} accessibilityLabel={`Search, ${label}`} />
      </Row>
      {problem ? <T as="small" tone="warn" accessibilityLiveRegion="polite">{problem}</T> : null}
      {found?.length === 0 ? <T as="small" tone="quiet">Nothing found by that name.</T> : null}
      <View style={styles.wrap}>
        {found?.slice(0, 6).map((c) => (
          <Chip
            key={c.id} role="button" label={c.detail ? `${c.label}, ${c.detail}` : c.label} selected={false}
            onPress={() => { onChoose({ id: c.id, label: c.label }); setQuery(''); }}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  section: { gap: space.s },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
});
