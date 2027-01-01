import { ApiError, type Api } from '../../src/api/client';
import { createPack, fillPack, removePack } from '../../src/sync/download';
import { sync } from '../../src/sync/sync';
import type { Decision, Observation } from '../../src/core/types';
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
    checklist: async () => [{ taxon: germanica, count: 9 }],
    taxa: async (ids: number[]) => [insects, vespidae, vespula].filter((t) => ids.includes(t.id)),
    send: async (uuid: string, decision: Decision) => {
      const land = () => {
        if (decision.kind === 'pass') return void reviewed.push(uuid);
        const o = records.get(uuid)!;
        records.set(uuid, { ...o, identifications: [...o.identifications, identification('me', decision.taxon)] });
      };
      if (onSend) onSend(uuid, land);
      else land();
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
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 23, held: 0, stopped: null });
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 0, held: 0, stopped: null });
  expect(server.mine()).toBe(23);
});

test('an ID that landed before the connection dropped is not posted twice', async () => {
  const { store, server } = await decided(3);
  server.failWith((_, land) => { land(); throw new ApiError('offline', 'timeout'); });
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 0, held: 0, stopped: 'offline' });
  expect(await states(store)).toEqual(['pending', 'pending', 'pending']);
  server.failWith(null);
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 3 });
  expect(server.mine()).toBe(3);
});

test('a crash mid-send recovers without a duplicate', async () => {
  const { store, server } = await decided(1);
  await server.api.send('obs-1', identify(germanica));
  await store.claim((await store.decisionFor('obs-1'))!);
  expect(await sync(store, server.api, 'me')).toMatchObject({ sent: 1 });
  expect(server.mine()).toBe(1);
});

test('a rival name holds one decision, shows the new record, and sends once confirmed', async () => {
  const { store, server, observations } = await decided(2);
  const rival = { ...observations[0]!, identifications: [identification('ann', vulgaris)] };
  server.records.set('obs-1', rival);
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 1, held: 1, stopped: null });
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
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 1, held: 1, stopped: null });
  expect(await store.decisionFor('obs-1')).toMatchObject({ reason: 'rejected', detail: 'Taxon is inactive' });
});

test('a name whose answer was lost is marked as possibly sent, until the record shows what happened', async () => {
  const { store, server, observations } = await decided(1);
  const maybeSent = async () => (await store.decisionFor('obs-1'))!.maybeSent;
  expect(await maybeSent()).toBe(false);
  server.failWith(() => { throw new ApiError('auth', '', 401); });
  await sync(store, server.api, 'me');
  expect(await maybeSent()).toBe(false);
  server.failWith((_, land) => { land(); throw new ApiError('offline', 'timeout'); });
  await sync(store, server.api, 'me');
  expect(await maybeSent()).toBe(true);
  await store.decide(observations[0]!, identify(vulgaris));
  expect(await maybeSent()).toBe(true);
  expect(await sync(store, server.api, 'me')).toMatchObject({ held: 1 });
  expect(await store.decisionFor('obs-1')).toMatchObject({ reason: 'own-id-differs', maybeSent: false });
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
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 2, held: 1, stopped: null });
  clock.mockRestore();
  expect(await store.decisionFor('obs-2')).toMatchObject({ reason: 'contradicted' });
});

test('a second send started during the first joins it', async () => {
  const { store, server } = await decided(2);
  let second: ReturnType<typeof sync> | undefined;
  server.failWith((_, land) => { second ??= sync(store, server.api, 'me'); land(); });
  const first = await sync(store, server.api, 'me');
  expect(first).toEqual({ sent: 2, held: 0, stopped: null });
  expect(await second).toBe(first);
  expect(server.mine()).toBe(2);
});

test('a phone with no space left stops the send and says so', async () => {
  const { store, server } = await decided(2);
  const full = { ...store, markSent: async () => { throw new Error('database or disk is full'); } };
  expect(await sync(full, server.api, 'me')).toEqual({ sent: 0, held: 0, stopped: 'unsaved' });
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
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 0, held: 0, stopped: null });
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
  expect(await sync(store, server.api, 'me')).toEqual({ sent: 2, held: 1, stopped: null });
  expect(await store.decisionFor('obs-2')).toMatchObject({ state: 'held', reason: 'unreadable' });
});

test('a download that fails to get names still finishes its photos first', async () => {
  const store = await memoryStore();
  const server = fakeServer([observation(1), observation(2)]);
  await createPack(store, server.api, { ...pack, size: 20 }, false);
  const api = { ...server.api, checklist: async () => { throw new ApiError('busy', ''); } };
  const files = { save: async (p: { id: number }) => ({ uri: `${p.id}`, bytes: 1 }), remove: async () => {} };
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
    save: async (p: { id: number }) => {
      if (broken && p.id === 20) throw new Error('network');
      saved.push(String(p.id));
      return { uri: `file://${p.id}`, bytes: 100 };
    },
    remove: async (uri: string) => void removed.push(uri),
  };
  await createPack(store, server.api, { ...pack, size: 20 }, false);
  expect(await fillPack(store, server.api, files, 'q')).toBe(1);
  expect(await store.packs()).toMatchObject([{ photosMissing: 1, namesReady: true }]);
  expect((await store.searchTaxa('vespidae', 'q')).length).toBe(1);
  broken = false;
  expect(await fillPack(store, server.api, files, 'q')).toBe(0);
  expect(saved.sort()).toEqual(['10', '20', '30']);
  await removePack(store, files, 'q');
  expect(removed.sort()).toEqual(['file://10', 'file://20', 'file://30']);
  expect(await store.photoBytes()).toBe(0);
});
