import { ApiError, createApi, type Api } from '../../src/api/client';
import { openDb } from '../../src/db/db';
import { createStore } from '../../src/db/store';
import { CAN_STILL_LAND_MS, sendUnderWay, sync } from '../../src/sync/sync';
import type { Observation, Taxon } from '../../src/core/types';
import { FAR_FROM_KNOWN_KM } from '../../src/core/filter';
import { fakeServer } from './fake-server';
import {
  connection, germanica, identification, identify, memoryStore, observation, pack, vespula, vulgaris,
} from './helpers';

async function decided(count: number) {
  const observations = Array.from({ length: count }, (_, i) => observation(i + 1));
  const store = await memoryStore();
  const server = fakeServer(observations);
  await store.addPack(pack, observations);
  for (const o of observations) await store.decide(o, identify(germanica));
  return { store, server, observations };
}
const states = async (store: Awaited<ReturnType<typeof memoryStore>>) =>
  (await store.decisions()).map((d) => d.state).sort();

test('sends every batch once, and a second sync sends nothing', async () => {
  const { store, server } = await decided(23);
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 23, held: 0, unsure: 0, stopped: null });
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 0, held: 0, unsure: 0, stopped: null });
  expect(server.mine()).toBe(23);
});

test('an ID that landed before the connection dropped is not posted twice', async () => {
  const { store, server } = await decided(3);
  server.failWith((_, land) => { land(); throw new ApiError('offline', 'timeout'); });
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 0, held: 0, unsure: 0, stopped: 'offline' });
  expect(await states(store)).toEqual(['pending', 'pending', 'pending']);
  server.failWith(null);
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 3 });
  expect(server.mine()).toBe(3);
});

test('a name that was sent can be changed and sent again', async () => {
  const { store, server } = await decided(1);
  await sync(store, server.api, 'me');
  const sent = (await store.decisionFor('obs-1'))!.observation;
  expect(sent.identifications.filter((i) => i.current).map((i) => i.taxon.id)).toContain(germanica.id);
  await store.decide(sent, identify(vulgaris));
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1, held: 0 });
  const names = server.records.get('obs-1')!.identifications.filter((i) => i.login === 'me' && i.current);
  expect(names.map((i) => i.taxon.id)).toEqual([vulgaris.id]);
});

test('a sent name changed on the website since is still held', async () => {
  const { store, server } = await decided(1);
  await sync(store, server.api, 'me');
  await server.api.send('obs-1', identify(vespula));
  await store.decide((await store.decisionFor('obs-1'))!.observation, identify(vulgaris));
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 0, held: 1 });
  expect((await store.decisionFor('obs-1'))!.reason).toBe('own-id-differs');
});

test('a name by someone else that arrived before the first send still holds a changed one', async () => {
  const { store, server, observations: [o] } = await decided(1);
  await store.decide(o!, identify(vespula));
  server.records.set(o!.uuid, { ...o!, identifications: [...o!.identifications, identification('ann', germanica)] });
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1, held: 0 });
  await store.decide((await store.decisionFor(o!.uuid))!.observation, identify(vulgaris));
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 0, held: 1 });
  expect((await store.decisionFor(o!.uuid))!.reason).toBe('contradicted');
});

test('a crash mid-send recovers without a duplicate', async () => {
  const { store, server } = await decided(1);
  await server.api.send('obs-1', identify(germanica));
  await store.claim((await store.decisionFor('obs-1'))!, 'me');
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1 });
  expect(server.mine()).toBe(1);
});

test('a rival name holds one decision, shows the new record, and sends once confirmed', async () => {
  const { store, server, observations } = await decided(2);
  const rival = { ...observations[0]!, identifications: [identification('ann', vulgaris)] };
  server.records.set('obs-1', rival);
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 1, held: 1, unsure: 0, stopped: null });
  const held = (await store.decisionFor('obs-1'))!;
  expect(held).toMatchObject({ state: 'held', reason: 'contradicted', observation: rival });

  await store.decide(held.observation, held.decision);
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1 });
});

test('a refusal from the server holds that one and carries on', async () => {
  const { store, server } = await decided(2);
  server.failWith((uuid, land) => {
    if (uuid === 'obs-1') throw new ApiError('rejected', 'Taxon is inactive', 422);
    land();
  });
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 1, held: 1, unsure: 0, stopped: null });
  expect(await store.decisionFor('obs-1')).toMatchObject({ reason: 'rejected', detail: 'Taxon is inactive' });
});

test('a name whose answer was lost is marked as possibly sent, until the record shows what happened', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  const { store, server, observations } = await decided(1);
  const maybeSent = async () => (await store.decisionFor('obs-1'))!.cutOff !== null;
  expect(await maybeSent()).toBe(false);
  server.failWith(() => { throw new ApiError('auth', '', 401); });
  await sync(store, server.api, 'me');
  expect(await maybeSent()).toBe(false);
  server.failWith((_, land) => { land(); throw new ApiError('offline', 'timeout'); });
  await sync(store, server.api, 'me');
  expect(await maybeSent()).toBe(true);
  server.failWith(() => { throw new ApiError('auth', '', 401); });
  server.records.set('obs-1', observations[0]!);
  await sync(store, server.api, 'me');
  expect(await maybeSent()).toBe(true);
  server.records.set('obs-1', { ...observations[0]!, identifications: [identification('me', germanica)] });
  await store.decide(observations[0]!, identify(vulgaris));
  expect(await maybeSent()).toBe(true);
  expect(await sync(store, server.api, 'me')).toMatchObject({ held: 1 });
  expect(await store.decisionFor('obs-1')).toMatchObject({ reason: 'own-id-differs' });
  expect(await maybeSent()).toBe(true);
  clock.mockRestore();
});

test.each([[500, true], [499, false], [408, true]])('an answer of %i leaves a name possibly sent: %s', async (status, expected) => {
  const { store, server } = await decided(1);
  server.failWith(() => { throw new ApiError('busy', '', status); });
  await sync(store, server.api, 'me');
  expect((await store.decisionFor('obs-1'))!.cutOff !== null).toBe(expected);
});

test('a name that arrives after the app gave up on it is not posted twice', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  const { store, server } = await decided(1);
  const arrive: (() => void)[] = [];
  server.failWith((_, land) => { arrive.push(land); throw new ApiError('offline', 'timeout'); });
  await sync(store, server.api, 'me');
  clock.mockReturnValue(31_000);
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 0, held: 0, unsure: 1, stopped: null });
  arrive[0]!();
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1 });
  expect(arrive.length).toBe(1);
  clock.mockRestore();
});

test('a name that never arrived is posted again a few minutes later', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  const { store, server } = await decided(1);
  server.failWith(() => { throw new ApiError('offline', 'timeout'); });
  await sync(store, server.api, 'me');
  server.failWith(null);
  clock.mockReturnValue(181_000);
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1, unsure: 0 });
  expect((await store.decisionFor('obs-1'))!.cutOff).toBeNull();
  clock.mockRestore();
});

/** The real client on a faked network, for what happens between a read and the post that relies on it. */
async function wired(token: () => Promise<string>) {
  const store = await memoryStore();
  const o = { ...observation(1), uuid: '00000000-0000-4000-8000-000000000001' };
  await store.addPack(pack, [o]);
  await store.decide(o, identify(germanica));
  const net = { live: o as Observation, posts: 0 };
  const wire = (t: Taxon | null) => t && { id: t.id, name: t.name, rank: t.rank, rank_level: t.rankLevel, ancestor_ids: t.ancestors };
  const api = createApi({
    gapMs: 0, token,
    fetch: async (_, init) => {
      if (init?.method === 'POST') net.posts++;
      return new Response(JSON.stringify({
        total_results: 1,
        results: [{
          id: 1, uuid: o.uuid, quality_grade: 'needs_id', user: { login: 'observer' }, taxon: wire(net.live.taxon),
          photos: net.live.photos.map((p) => ({ id: p.id, url: p.template, attribution: '' })),
          identifications: net.live.identifications.map((i) => ({
            uuid: i.uuid, current: i.current, disagreement: i.disagreement, created_at: i.createdAt, user: { login: i.login }, taxon: wire(i.taxon),
          })),
        }],
      }));
    },
  });
  return { store, api, net, uuid: o.uuid };
}

test('a name is checked again when the app slept between reading the record and posting', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(0);
  let asked = 0;
  const { store, api, net, uuid } = await wired(async () => {
    if (++asked === 2) {
      clock.mockReturnValue(3 * 3_600_000);
      net.live = { ...net.live, identifications: [...net.live.identifications, identification('ann', vulgaris)] };
    }
    return 'jwt';
  });
  expect(await sync(store, api, 'me')).toEqual({ sent: 0, held: 1, unsure: 0, stopped: null });
  expect(net.posts).toBe(0);
  expect(await store.decisionFor(uuid)).toMatchObject({ state: 'held', reason: 'contradicted' });
  clock.mockRestore();
});

test('a name that never left the phone is not called possibly sent', async () => {
  let asked = 0;
  const { store, api, net, uuid } = await wired(async () => {
    if (++asked === 2) throw new ApiError('offline', 'no token');
    return 'jwt';
  });
  expect(await sync(store, api, 'me')).toMatchObject({ sent: 0, stopped: 'offline' });
  expect(net.posts).toBe(0);
  expect(await store.decisionFor(uuid)).toMatchObject({ state: 'pending', cutOff: null });
});

test('a name that landed and was then withdrawn is not posted again unasked', async () => {
  const { store, server } = await decided(1);
  server.failWith((_, land) => { land(); throw new ApiError('offline', 'timeout'); });
  await sync(store, server.api, 'me');
  server.failWith(null);
  const landed = server.records.get('obs-1')!;
  server.records.set('obs-1', { ...landed, identifications: landed.identifications.map((i) => ({ ...i, current: false })) });
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 0, held: 1 });
  const held = (await store.decisionFor('obs-1'))!;
  expect(held.reason).toBe('withdrawn');
  await store.decide(held.observation, held.decision);
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1 });
});

test('records are read again when sending a batch takes long', async () => {
  const { store, server, observations } = await decided(3);
  const clock = jest.spyOn(Date, 'now').mockReturnValue(0);
  server.failWith((uuid, land) => {
    land();
    if (uuid !== 'obs-1') return;
    clock.mockReturnValue(61_000);
    server.records.set('obs-2', { ...observations[1]!, identifications: [identification('ann', vulgaris)] });
  });
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 2, held: 1, unsure: 0, stopped: null });
  clock.mockRestore();
  expect(await store.decisionFor('obs-2')).toMatchObject({ reason: 'contradicted' });
});

test('a second send started during the first joins it', async () => {
  const { store, server } = await decided(2);
  let second: ReturnType<typeof sync> | undefined;
  server.failWith((_, land) => { second ??= sync(store, server.api, 'me'); land(); });
  const first = await sync(store, server.api, 'me');
  expect(first).toEqual({ sent: 2, held: 0, unsure: 0, stopped: null });
  expect(await second).toBe(first);
  expect(server.mine()).toBe(2);
});

test('a phone with no space left stops the send and says so', async () => {
  const { store, server } = await decided(2);
  const full = { ...store, markSent: async () => { throw new Error('database or disk is full'); } };
  expect(await sync(full, server.api, 'me')).toEqual({ sent: 0, held: 0, unsure: 0, stopped: 'unsaved' });
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 2 });
  expect(server.mine()).toBe(2);
});

test('an undo made while syncing is respected', async () => {
  const { store, server } = await decided(2);
  server.failWith((uuid, land) => { land(); if (uuid === 'obs-1') void store.undo('obs-2'); });
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1 });
  expect(server.mine()).toBe(1);
});

test('a name changed while the record is being checked waits for the next send', async () => {
  const { store, server, observations } = await decided(1);
  server.whenRead(() => void store.decide(observations[0]!, identify(vulgaris)));
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 0, held: 0, unsure: 0, stopped: null });
  expect(server.mine()).toBe(0);
  server.whenRead(null);
  await sync(store, server.api, 'me');
  expect(server.records.get('obs-1')!.identifications.at(-1)).toMatchObject({ login: 'me', taxon: vulgaris });
});

test('a name cannot be changed or undone once it is on its way', async () => {
  const { store, server, observations } = await decided(1);
  let changed: Promise<boolean>[] = [];
  server.failWith((uuid, land) => {
    changed = [store.decide(observations[0]!, identify(vulgaris)), store.undo(uuid)];
    land();
  });
  await sync(store, server.api, 'me');
  expect(await Promise.all(changed)).toEqual([false, false]);
  expect(await store.decisionFor('obs-1')).toMatchObject({ state: 'sent', decision: { taxon: { id: germanica.id } } });
});

test('a record that cannot be read is held, and the rest are sent', async () => {
  const { store, server } = await decided(3);
  server.unreadable.add(2);
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 2, held: 1, unsure: 0, stopped: null });
  expect(await store.decisionFor('obs-2')).toMatchObject({ state: 'held', reason: 'unreadable' });
});

test('a name refused before it was posted stays in line', async () => {
  const { store, server } = await decided(1);
  const api = { ...server.api, send: async () => { throw new ApiError('rejected', '', 403); } } as Api;
  expect(await sync(store, api, 'me')).toEqual({ sent: 0, held: 0, unsure: 0, stopped: 'rejected' });
  expect(await store.decisionFor('obs-1')).toMatchObject({ state: 'pending', cutOff: null });
});

describe('sending without being asked', () => {
  const ALL = { may: () => true };
  /** Names given on records 1 to `count`, each to go out as this login, or only when they press send. */
  async function given(...releases: (string | null)[]) {
    const observations = releases.map((_, i) => observation(i + 1));
    const store = await memoryStore();
    const server = fakeServer(observations);
    await store.addPack(pack, observations);
    for (const [i, o] of observations.entries()) await store.decide(o, identify(germanica), releases[i]);
    return { store, server, observations };
  }
  const stateOf = async (store: Awaited<ReturnType<typeof memoryStore>>, uuid: string) => (await store.decisionFor(uuid))?.state;

  test('takes only the names given to go out as this person', async () => {
    const { store, server } = await given('me', null, 'bob');
    expect(await sync(store, server.api, 'me', ALL)).toEqual({ sent: 1, held: 0, unsure: 0, stopped: null });
    expect(await Promise.all(['obs-1', 'obs-2', 'obs-3'].map((id) => stateOf(store, id)))).toEqual(['sent', 'pending', 'pending']);
    expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 2 });
  });

  test('leaves the name that can still be undone', async () => {
    const { store, server } = await given('me', 'me');
    expect(await sync(store, server.api, 'me', { may: (uuid) => uuid !== 'obs-2' })).toMatchObject({ sent: 1 });
    expect(await stateOf(store, 'obs-2')).toBe('pending');
    expect(server.mine()).toBe(1);
  });

  test('follows the latest answer, also when it is put back', async () => {
    const { store, server, observations: [o] } = await given('me');
    const first = (await store.decisionFor('obs-1'))!;
    await store.decide(o!, identify(vulgaris));
    expect(await sync(store, server.api, 'me', ALL)).toMatchObject({ sent: 0 });
    await store.restore(first);
    expect(await sync(store, server.api, 'me', ALL)).toMatchObject({ sent: 1 });
  });

  test('holds a conflict for the person and does not try it again', async () => {
    const { store, server, observations: [o] } = await given('me');
    server.records.set(o!.uuid, { ...o!, identifications: [...o!.identifications, identification('ann', vulgaris)] });
    expect(await sync(store, server.api, 'me', ALL)).toMatchObject({ sent: 0, held: 1 });
    expect(await sync(store, server.api, 'me', ALL)).toEqual({ sent: 0, held: 0, unsure: 0, stopped: null });
    expect(server.mine()).toBe(0);
  });

  test('a press in the meantime still sends the rest', async () => {
    const { store, server } = await given('me', null);
    const [unasked, pressed, again] = await Promise.all([
      sync(store, server.api, 'me', ALL), sync(store, server.api, 'me'), sync(store, server.api, 'me', ALL),
    ]);
    expect([unasked.sent, pressed.sent]).toEqual([1, 1]);
    expect(again).toBe(pressed);
    expect(sendUnderWay()).toBeNull();
    expect(server.mine()).toBe(2);
  });

  test('a name that was cut off is not asked about until it can no longer land, and is posted once', async () => {
    const clock = jest.spyOn(Date, 'now');
    let time = 10_000;
    clock.mockImplementation(() => time);
    try {
      const observations = [observation(1)];
      const store = createStore(await openDb(connection()), () => time);
      const server = fakeServer(observations);
      await store.addPack(pack, observations);
      await store.decide(observations[0]!, identify(germanica), 'me');
      let arrive = () => {};
      server.failWith((_, land) => { arrive = land; throw new ApiError('offline', 'timeout'); });
      expect(await sync(store, server.api, 'me', ALL)).toMatchObject({ stopped: 'offline' });
      server.failWith(null);
      const read = jest.fn();
      server.whenRead(read);
      time += CAN_STILL_LAND_MS - 1;
      expect(await sync(store, server.api, 'me', ALL)).toEqual({ sent: 0, held: 0, unsure: 1, stopped: null });
      expect(read).not.toHaveBeenCalled();
      arrive();
      time += 1;
      expect(await sync(store, server.api, 'me', ALL)).toMatchObject({ sent: 1, unsure: 0 });
      expect(server.mine()).toBe(1);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('a species with no confirmed record near the photo', () => {
  const montreal = { lat: 45.5, lng: -73.6 };
  async function far(over: Partial<Observation> = {}, count: () => Promise<number> = async () => 0) {
    const o = observation(1, { location: montreal, ...over });
    const store = await memoryStore();
    const server = fakeServer([o]);
    const asked: unknown[] = [];
    const api = { ...server.api, confirmedNear: (...a: unknown[]) => { asked.push(a); return count(); } } as Api;
    await store.addPack(pack, [o]);
    await store.decide(o, identify(germanica));
    return { o, store, server, api, asked };
  }

  test('goes back to the person, and is sent once they keep it', async () => {
    const { o, store, server, api, asked } = await far();
    expect(await sync(store, api, 'me')).toMatchObject({ sent: 0, held: 1 });
    expect((await store.decisionFor(o.uuid))!.reason).toBe('far');
    expect(server.mine()).toBe(0);
    await store.decide(o, identify(germanica));
    expect(await sync(store, api, 'me')).toMatchObject({ sent: 1, held: 0 });
    expect(asked).toEqual([[montreal, germanica.id, FAR_FROM_KNOWN_KM]]);
  });

  test.each<[string, Partial<Observation>, () => Promise<number>]>([
    ['it was confirmed near there', {}, async () => 1],
    ['the count does not come', {}, async () => { throw new ApiError('busy', '', 503); }],
    ['the record has no position', { location: null }, async () => 0],
  ])('is sent when %s', async (_, over, count) => {
    const { store, api } = await far(over, count);
    expect(await sync(store, api, 'me')).toMatchObject({ sent: 1, held: 0, stopped: null });
  });

  test.each([[10, 50, 0], [9, 50, 1], [10, 500, 1]])('%i records saved within %i km: asked %i times', async (count, radiusKm, times) => {
    const { o, store, api, asked } = await far({}, async () => 1);
    await store.saveNearby(o.uuid, [{ taxon: germanica, count, photo: null }], radiusKm);
    expect(await sync(store, api, 'me')).toMatchObject({ sent: 1 });
    expect(asked).toHaveLength(times);
  });

  test('keeping it lasts when the same name comes back for another reason', async () => {
    const { o, store, api, asked } = await far();
    await sync(store, api, 'me');
    await store.decide(o, identify(germanica));
    await store.hold(o.uuid, 'rejected', null, false);
    await store.decide(o, identify(germanica, true));
    expect(await sync(store, api, 'me')).toMatchObject({ sent: 1 });
    expect(asked).toHaveLength(1);
  });

  test('another name after that is asked about again', async () => {
    const { o, store, api, asked } = await far({ taxon: null, identifications: [] });
    await sync(store, api, 'me');
    await store.decide(o, identify(vulgaris));
    expect(await sync(store, api, 'me')).toMatchObject({ sent: 0, held: 1 });
    expect(asked).toHaveLength(2);
  });

  test.each([['genus', vespula], ['subspecies', { ...germanica, id: 99, rank: 'subspecies', rankLevel: 5 }]])('a %s is not asked about', async (_, name) => {
    const { o, store, api, asked } = await far({ taxon: null, identifications: [] });
    await store.decide(o, identify(name));
    expect(await sync(store, api, 'me')).toMatchObject({ sent: 1 });
    expect(asked).toEqual([]);
  });
});
