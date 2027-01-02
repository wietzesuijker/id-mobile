import { ApiError, type Api } from '../../src/api/client';
import type { Decision, Identification, Observation, Taxon } from '../../src/core/types';
import { sync } from '../../src/sync/sync';
import { germanica, identification, identify, memoryStore, observation, pack, vespidae, vespula, vulgaris } from './helpers';

/** One record on iNaturalist, which takes the finest name given. */
async function named(start: Observation = observation(1)) {
  const store = await memoryStore();
  await store.addPack(pack, [start]);
  let by = 'me';
  const site = {
    record: start,
    /** What a read still shows when iNaturalist has not caught up. */
    behind: null as Observation | null,
    posted: [] as string[],
    /** What iNaturalist saves in place of the name it is sent, as it does for an inactive one. */
    swap: null as Taxon | null,
    duringSend: async (): Promise<unknown> => undefined,
    set(identifications: Identification[]) {
      const finest = identifications.filter((i) => i.current)
        .reduce<Taxon | null>((a, i) => (!a || i.taxon.ancestors.includes(a.id) ? i.taxon : a), null);
      site.record = { ...site.record, identifications, taxon: finest };
    },
    name(taxon: Taxon, login: string) {
      site.withdraw(login);
      const mine = identification(login, taxon, { uuid: `site-${site.record.identifications.length}` });
      site.set([...site.record.identifications, mine]);
      return mine.uuid;
    },
    restore: (taxon: Taxon) =>
      site.set(site.record.identifications.map((i) => (i.login === 'me' ? { ...i, current: i.taxon.id === taxon.id } : i))),
    withdraw: (login: string) =>
      site.set(site.record.identifications.map((i) => (i.login === login ? { ...i, current: false } : i))),
  };
  const api = {
    observations: async () => new Map([[start.id, site.behind ?? site.record]]),
    send: async (_: string, decision: Decision, onPost: () => void) => {
      onPost();
      if (decision.kind === 'pass') return null;
      site.posted.push(`${by} ${decision.taxon.name}`);
      const saved = site.swap ?? decision.taxon;
      const uuid = site.name(saved, by);
      await site.duringSend();
      return { uuid, asSent: saved.id === decision.taxon.id };
    },
  } as unknown as Api;
  const decision = async () => (await store.decisionFor(start.uuid))!;
  return {
    store, site, decision,
    record: async () => (await store.observation(start.uuid))!,
    async send(taxon: Taxon | null, login = 'me') {
      if (taxon) await store.decide((await store.observation(start.uuid))!, identify(taxon));
      by = login;
      await sync(store, api, login);
      const { state, reason } = await decision();
      return reason ?? state;
    },
  };
}

test.each([
  ['a genus', observation(1), vespula], ['a record nobody had named', observation(1, { taxon: null, identifications: [] }), vespidae],
])('a species sent for %s can be taken back to a broader name', async (_, start, broader) => {
  const { send, site, record } = await named(start);
  await send(germanica);
  expect((await record()).taxon).toEqual(germanica);
  expect(await send(broader)).toBe('sent');
  expect(site.posted).toHaveLength(2);
});

test.each([[vulgaris], [germanica]])('a sent name withdrawn on the website since holds the next one, $name', async (next) => {
  const { send, site, decision, store } = await named();
  await send(germanica);
  site.withdraw('me');
  expect(await send(next)).toBe('withdrawn');
  expect(site.posted).toHaveLength(1);
  const held = await decision();
  await store.decide(held.observation, held.decision);
  expect(await send(null)).toBe('sent');
});

test.each([[vulgaris], [germanica]])('a name of theirs that they have not seen is not taken for one sent by another account, $name', async (next) => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  const { send, site } = await named();
  site.duringSend = async () => { throw new ApiError('offline', 'cut off'); };
  await send(germanica, 'alice');
  site.name(vespidae, 'bob');
  clock.mockReturnValue(500_000);
  expect(await send(null, 'bob')).toBe('sent');
  expect(await send(next, 'bob')).toBe('own-id-differs');
  clock.mockRestore();
  expect(site.posted).toEqual(['alice Vespula germanica']);
});

test('names that a download brings during the send are kept', async () => {
  const { send, site, store, record } = await named();
  const fresh = observation(1, { identifications: [identification('observer', vespula), identification('ann', germanica)] });
  site.duringSend = () => store.addPack({ ...pack, id: 'second' }, [fresh]);
  await send(germanica);
  expect((await record()).identifications.map((i) => i.login)).toEqual(['observer', 'ann', 'me']);
});

test('a name given and withdrawn on the website since the download holds the next one', async () => {
  const { send, site } = await named();
  site.name(vulgaris, 'me');
  site.withdraw('me');
  expect(await send(germanica)).toBe('withdrawn');
  expect(await send(germanica)).toBe('sent');
});

test.each([['', false], [', also after another download', true]])(
  'a name sent from this phone is one the next account has seen, like any other%s', async (_, again) => {
    const { send, site, store, record } = await named();
    await send(germanica, 'alice');
    if (again) await store.addPack({ ...pack, id: 'second' }, [site.record]);
    expect((await record()).identifications.filter((i) => i.current).map((i) => i.login)).toContain('alice');
    expect(await send(vulgaris, 'bob')).toBe('sent');
  });

test('the next account is asked when the answer to the first name was lost and it was never shown', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  const { send, site, record } = await named();
  site.duringSend = async () => { throw new ApiError('offline', 'cut off'); };
  await send(germanica, 'alice');
  clock.mockReturnValue(500_000);
  expect((await record()).identifications.map((i) => i.login)).not.toContain('alice');
  expect(await send(vulgaris, 'bob')).toBe('contradicted');
  clock.mockRestore();
  expect(site.posted).toEqual(['alice Vespula germanica']);
});

test('a changed name takes the place of the earlier one on the record', async () => {
  const { send, record } = await named();
  await send(germanica);
  await send(vulgaris);
  expect((await record()).taxon).toEqual(vulgaris);
  await send(vespidae);
  expect((await record()).taxon).toEqual(vespula);
});

test('a name that someone else gave too stays on the record', async () => {
  const { send, record } = await named(observation(1, {
    taxon: germanica, identifications: [identification('ann', germanica), identification('me', germanica)],
  }));
  await send(vulgaris);
  expect((await record()).taxon).toEqual(germanica);
});

test('a name picked on a screen that opened before the send finished still replaces the one that was sent', async () => {
  const { store, send, record, site } = await named();
  const onScreen = await record();
  await send(germanica);
  await store.decide(onScreen, identify(vulgaris));
  expect(await send(null)).toBe('sent');
  expect(site.posted).toHaveLength(2);
});

test('a download read before the send and saved after it does not hold the next name', async () => {
  const { store, send, record } = await named();
  const before = await record();
  await send(germanica);
  await store.addPack({ ...pack, id: 'second' }, [before]);
  expect(await send(vulgaris)).toBe('sent');
  await store.addPack({ ...pack, id: 'third' }, [before]);
  expect(await send(germanica)).toBe('sent');
});

test('the next account is asked when an older download took the name of the first one off the phone', async () => {
  const { store, send, record, site } = await named();
  const before = await record();
  await send(germanica, 'alice');
  await store.addPack({ ...pack, id: 'second' }, [before]);
  expect(await send(vulgaris, 'bob')).toBe('contradicted');
  expect(site.posted).toEqual(['alice Vespula germanica']);
});

test('"it is not that" waits when somebody has since backed the finer name', async () => {
  const { store, send, record, site } = await named();
  await send(germanica);
  site.name(germanica, 'ann');
  await store.decide(await record(), identify(vespidae, true));
  expect(await send(null)).toBe('contradicted');
  expect(site.posted).toHaveLength(1);
});

const rufa: Taxon = { ...vulgaris, id: 6, name: 'Vespula rufa' };

describe('while a read still lacks the latest name sent from here', () => {
  let clock: jest.SpyInstance;
  beforeEach(() => { clock = jest.spyOn(Date, 'now').mockReturnValue(1_000); });
  afterEach(() => clock.mockRestore());

  test.each([['the earlier name', germanica], ['a third name', rufa], ['a broader name', vespidae]])(
    '%s waits until the latest one shows', async (_, next) => {
      const { send, site } = await named();
      await send(germanica);
      site.behind = site.record;
      await send(vulgaris);
      expect(await send(next)).toBe('pending');
      expect(site.posted).toHaveLength(2);
      site.behind = null;
      expect(await send(null)).toBe('sent');
      expect(site.posted).toHaveLength(3);
    });

  test('the same name again is not posted twice', async () => {
    const { send, site } = await named();
    site.behind = site.record;
    await send(germanica);
    expect(await send(germanica)).toBe('pending');
    site.behind = null;
    expect(await send(null)).toBe('sent');
    expect(site.posted).toHaveLength(1);
  });

  test.each([['the earlier name', germanica, 'sent'], ['a third name', rufa, 'own-id-differs']])(
    'two minutes on, the latest one was deleted there, and %s is judged by what is left', async (_, next, outcome) => {
      const { send, site } = await named();
      await send(germanica);
      const before = site.record;
      await send(vulgaris);
      site.record = before;
      expect(await send(next)).toBe('pending');
      clock.mockReturnValue(122_000);
      expect(await send(null)).toBe(outcome);
      expect(site.posted).toHaveLength(2);
    });
});

test('a name restored on the website is not posted again', async () => {
  const { send, site } = await named();
  await send(germanica);
  await send(vulgaris);
  site.restore(germanica);
  expect(await send(germanica)).toBe('sent');
  expect(site.posted).toHaveLength(2);
});

test('a name restored on the website since the last download holds the next one', async () => {
  const { send, site, store } = await named();
  await send(germanica);
  site.withdraw('me');
  await store.addPack({ ...pack, id: 'second' }, [site.record]);
  site.restore(germanica);
  expect(await send(vulgaris)).toBe('own-id-differs');
  expect(site.posted).toHaveLength(1);
});

test('a name that iNaturalist saved as another one is still known as sent from here', async () => {
  const { send, site, decision, record } = await named();
  site.swap = vulgaris;
  expect(await send(germanica)).toBe('sent');
  expect((await decision()).seen.sent).toMatchObject({ uuid: 'site-1' });
  expect((await record()).identifications.map((i) => i.login)).toEqual(['observer']);
  site.swap = null;
  expect(await send(germanica)).toBe('sent');
  expect(site.posted).toHaveLength(2);
});
