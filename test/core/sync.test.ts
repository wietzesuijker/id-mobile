import { ApiError, createApi, type Api } from '../../src/api/client';
import { createPack, fillPack, removePack, type PhotoFiles } from '../../src/sync/download';
import { sync } from '../../src/sync/sync';
import type { Decision, Observation, Taxon } from '../../src/core/types';
import type { WantedPhoto } from '../../src/db/store';
import {
  germanica, identification, identify, insects, memoryStore, observation, pack, taxon, vespidae, vespula, vulgaris,
} from './helpers';

/** Behaves like iNaturalist for the calls the app makes, and can fail on cue. */
function fakeServer(observations: Observation[]) {
  const records = new Map(observations.map((o) => [o.uuid, o]));
  const reviewed: string[] = [];
  const unreadable = new Set<number>();
  let onRead: (() => void) | null = null;
  let onSend: ((uuid: string, land: () => void) => void) | null = null;
  const api = {
    pack: async () => [...records.values()],
    observations: async (ids: number[]) => {
      onRead?.();
      return new Map([...records.values()].filter((o) => ids.includes(o.id)).map((o) => [o.id, unreadable.has(o.id) ? 'unreadable' : o]));
    },
    checklist: async () => [{ taxon: germanica, count: 9, photo: { id: 77, template: 'https://photos.test/77/{size}.jpg', attribution: '(c) ann' } }],
    taxa: async (ids: number[]) => [insects, vespidae, vespula].filter((t) => ids.includes(t.id)),
    send: async (uuid: string, decision: Decision, onPost?: () => void) => {
      onPost?.();
      const land = () => {
        if (decision.kind === 'pass') return void reviewed.push(uuid);
        const o = records.get(uuid)!;
        const mine = identification('me', decision.taxon);
        records.set(uuid, { ...o, identifications: [
          ...o.identifications.map((i) => i.login === 'me' ? { ...i, current: false } : i), mine] });
        return { uuid: mine.uuid, asSent: true };
      };
      if (onSend) return void onSend(uuid, land);
      return land();
    },
  } as unknown as Api;
  return {
    api, records, reviewed, unreadable,
    whenRead: (f: typeof onRead) => (onRead = f),
    failWith: (f: typeof onSend) => (onSend = f),
    mine: () => [...records.values()].flatMap((o) => o.identifications).filter((i) => i.login === 'me').length,
  };
}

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

test('a download that fails to get names still finishes its photos first', async () => {
  const store = await memoryStore();
  const server = fakeServer([observation(1), observation(2)]);
  await createPack(store, server.api, { ...pack, size: 20 }, false);
  const api = { ...server.api, checklist: async () => { throw new ApiError('busy', ''); } };
  const files = { save: async ({ photo, size }: WantedPhoto) => ({ uri: `${photo.id}-${size}`, bytes: 1 }), remove: async () => {} };
  await expect(fillPack(store, api, files, 'q')).rejects.toMatchObject({ kind: 'busy' });
  expect(await store.packs()).toMatchObject([{ photosMissing: 0, namesReady: false }]);
});

test('a name given to a record, and its genus, can be found offline even if the area checklist lacks them', async () => {
  const polistes = taxon(6, 'Polistes', [insects, vespidae]);
  const rare = taxon(7, 'Polistes dominula', [insects, vespidae, polistes]);
  const rival = taxon(8, 'Polistes gallicus', [insects, vespidae, polistes]);
  const store = await memoryStore();
  const server = fakeServer([observation(1, { taxon: rare, identifications: [identification('ann', rival)] })]);
  const api = { ...server.api, taxa: async (ids: number[]) => [insects, vespidae, vespula, polistes].filter((t) => ids.includes(t.id)) };
  await createPack(store, api, { ...pack, size: 20 }, false);
  await fillPack(store, api, { save: async () => ({ uri: 'x', bytes: 1 }), remove: async () => {} }, 'q');
  expect((await store.searchTaxa('polistes', 'q')).map((t) => t.name).sort())
    .toEqual(['Polistes', 'Polistes dominula', 'Polistes gallicus']);
});

test('a download resumes where it stopped, and deleting the pack deletes its files', async () => {
  const store = await memoryStore();
  const server = fakeServer([observation(1), observation(2), observation(3)]);
  const saved: string[] = [];
  const removed: string[] = [];
  let broken = true;
  const files = {
    save: async ({ photo, size }: WantedPhoto) => {
      if (broken && photo.id === 20) throw new Error('network');
      saved.push(`${photo.id} ${size}`);
      return { uri: `file://${photo.id}`, bytes: 100 };
    },
    remove: async (uri: string) => void removed.push(uri),
  };
  await createPack(store, server.api, { ...pack, size: 20 }, false);
  expect(await fillPack(store, server.api, files, 'q')).toBe(1);
  expect(await store.packs()).toMatchObject([{ photosMissing: 1, namesReady: true }]);
  expect((await store.searchTaxa('vespidae', 'q')).length).toBe(1);
  broken = false;
  expect(await fillPack(store, server.api, files, 'q')).toBe(0);
  expect(saved.sort()).toEqual(['10 large', '20 large', '30 large', '77 medium']);
  await removePack(store, files, 'q');
  expect(removed.sort()).toEqual(['file://10', 'file://20', 'file://30', 'file://77']);
  expect(await store.photoBytes()).toBe(0);
});

test('a photo no longer on iNaturalist does not keep a pack unfinished', async () => {
  const photo = (id: number, at = 'a') => ({ id, template: `https://photos.test/${id}/${at}/{size}.jpg`, attribution: '' });
  const start = [
    observation(1, { photos: [photo(10), photo(11)] }), observation(2), observation(3),
    observation(4, { photos: [photo(40)] }), observation(5), observation(6),
  ];
  const store = await memoryStore();
  const server = fakeServer(start);
  const files = {
    save: async ({ photo: { id, template } }: WantedPhoto) => {
      if ([11, 20, 30, 50, 60].includes(id) || template.includes('40/a')) throw new Error('404');
      return { uri: `file://${id}`, bytes: 100 };
    },
    remove: async () => {},
  };
  await createPack(store, server.api, { ...pack, size: 20 }, false);
  await store.decide(start[2]!, identify(germanica));
  server.records.set('obs-1', { ...start[0]!, photos: [photo(10)], identifications: [] });
  server.records.delete('obs-2');
  server.records.delete('obs-3');
  server.records.set('obs-4', { ...start[3]!, photos: [photo(40, 'b')] });
  server.unreadable.add(5);
  server.records.set('obs-6', { ...start[5]!, photos: [photo(61)] });

  expect(await fillPack(store, server.api, files, 'q')).toBe(1);

  const kept = await store.observations('q');
  expect(kept.map((o) => [o.id, o.photos.map((p) => p.id)])).toEqual([[1, [10]], [3, []], [4, [40]], [5, [50]], [6, [61]]]);
  expect(kept[0]!.identifications).toEqual(start[0]!.identifications);
  expect(await store.packs()).toMatchObject([{ total: 5, photosMissing: 1 }]);

  expect(await store.undo('obs-3')).toBe(true);
  expect(await store.packs()).toMatchObject([{ total: 4 }]);
});

test('a download that fails offline keeps every record', async () => {
  const store = await memoryStore();
  const server = fakeServer([observation(1)]);
  await createPack(store, server.api, { ...pack, size: 20 }, false);
  server.whenRead(() => { throw new ApiError('offline', 'no network'); });
  const save = async () => { throw new Error('network'); };
  expect(await fillPack(store, server.api, { save, remove: async () => {} }, 'q')).toBe(2);
  expect(await store.packs()).toMatchObject([{ total: 1, photosMissing: 1, namesReady: true }]);
});

test('only the commonest 200 species get a photo to compare with', async () => {
  const store = await memoryStore();
  const entries = Array.from({ length: 201 }, (_, i) => ({
    taxon: taxon(1000 + i, `Species ${i}`), count: 500 - i,
    photo: { id: 1000 + i, template: 'https://photos.test/{size}.jpg', attribution: '' },
  }));
  const api = { ...fakeServer([observation(1)]).api, checklist: async () => entries } as Api;
  await createPack(store, api, { ...pack, size: 20 }, false);
  await fillPack(store, api, { save: async ({ photo }) => ({ uri: `${photo.id}`, bytes: 1 }), remove: async () => {} }, 'q');
  expect([...(await store.references([1000, 1199, 1200])).keys()].sort()).toEqual([1000, 1199]);
});

test('a species photo that cannot be had leaves the pack ready', async () => {
  const store = await memoryStore();
  const reference = { id: 77, template: 'https://photos.test/{size}.jpg', attribution: '' };
  const api = { ...fakeServer([observation(1)]).api, checklist: async () => [{ taxon: vulgaris, count: 9, photo: reference }] } as Api;
  await createPack(store, api, { ...pack, size: 20 }, false);
  const save: PhotoFiles['save'] = async ({ photo, size }) => {
    if (size === 'medium') throw new Error('403');
    return { uri: `${photo.id}`, bytes: 1 };
  };
  expect(await fillPack(store, api, { save, remove: async () => {} }, 'q')).toBe(1);
  expect(await store.packs()).toMatchObject([{ namesReady: true, photosMissing: 0, referencesMissing: 1 }]);
});

test('two packs that want the same photo fetch it once, one after the other', async () => {
  const store = await memoryStore();
  const { api } = fakeServer([observation(1)]);
  await createPack(store, api, { ...pack, size: 20 }, false);
  await createPack(store, api, { ...pack, id: 'r', size: 20 }, false);
  const saved: number[] = [];
  const save: PhotoFiles['save'] = async ({ photo }) => {
    saved.push(photo.id);
    await new Promise((done) => setTimeout(done, 5));
    return { uri: `${photo.id}`, bytes: 1 };
  };
  const files = { save, remove: async () => {} };
  await Promise.all([fillPack(store, api, files, 'q'), fillPack(store, api, files, 'r')]);
  expect(saved).toEqual([10, 77]);
});

test('a name refused before it was posted stays in line', async () => {
  const { store, server } = await decided(1);
  const api = { ...server.api, send: async () => { throw new ApiError('rejected', '', 403); } } as Api;
  expect(await sync(store, api, 'me')).toEqual({ sent: 0, held: 0, unsure: 0, stopped: 'rejected' });
  expect(await store.decisionFor('obs-1')).toMatchObject({ state: 'pending', cutOff: null });
});
