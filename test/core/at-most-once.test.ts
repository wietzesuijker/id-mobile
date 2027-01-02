/** iNaturalist may answer late or never. Whatever the person does meanwhile, a name is posted at most once. */
import { ApiError, type Api } from '../../src/api/client';
import type { Decision, Observation } from '../../src/core/types';
import { openDb } from '../../src/db/db';
import { createStore } from '../../src/db/store';
import { sync } from '../../src/sync/sync';
import { connection, germanica, identification, identify, observation, pack, vulgaris } from './helpers';

const original = observation(1);
const { uuid } = original;

/** Like iNaturalist, where a second name by one person withdraws their first. A post cut off here lands on `arrive`. */
function server(start: Observation) {
  let record = start;
  const posts: string[] = [];
  const late: (() => void)[] = [];
  const state = { author: 'me', cutOff: false, gone: false };
  const land = (decision: Decision, by: string) => {
    if (decision.kind === 'pass') return;
    record = {
      ...record,
      identifications: [
        ...record.identifications.map((i) => (i.login === by ? { ...i, current: false } : i)),
        identification(by, decision.taxon, { uuid: `posted-${posts.length}` }),
      ],
    };
  };
  const api = {
    observations: async () => new Map(state.gone ? [] : [[record.id, record]]),
    send: async (_: string, decision: Decision, onPost: () => void) => {
      onPost();
      const by = state.author;
      posts.push(decision.kind === 'identify' ? decision.taxon.name : 'pass');
      if (state.cutOff) {
        late.push(() => land(decision, by));
        throw new ApiError('offline', 'timeout');
      }
      land(decision, by);
      return decision.kind === 'pass' ? null : { uuid: `posted-${posts.length}`, asSent: true };
    },
  } as unknown as Api;
  return {
    api, posts, state,
    arrive: () => late.splice(0).forEach((l) => l()),
    put: (to: Observation) => { record = to; },
    rival: () => (record = { ...record, identifications: [...record.identifications, identification('ann', vulgaris)] }),
    withdraw: () => (record = { ...record, identifications: record.identifications.map((i) => ({ ...i, current: i.login !== 'me' })) }),
  };
}

let clock: jest.SpyInstance;
const at = (seconds: number) => clock.mockReturnValue(1_800_000_000_000 + seconds * 1_000);
beforeEach(() => { clock = jest.spyOn(Date, 'now'); at(0); });
afterEach(() => clock.mockRestore());

async function decided(start = original) {
  const store = createStore(await openDb(connection()));
  await store.addPack(pack, [start]);
  await store.decide(start, identify(germanica));
  const s = server(start);
  const send = (me = 'me') => { s.state.author = me; return sync(store, s.api, me); };
  return { store, s, send, record: async () => (await store.decisionFor(uuid))! };
}

async function cutOff(start = original) {
  const all = await decided(start);
  all.s.state.cutOff = true;
  expect(await all.send()).toMatchObject({ stopped: 'offline' });
  all.s.state.cutOff = false;
  return all;
}

test('it waits two minutes, then finds the name that arrived', async () => {
  const { s, send } = await cutOff();
  at(115);
  expect(await send()).toMatchObject({ unsure: 1 });
  s.arrive();
  at(200);
  expect(await send()).toMatchObject({ sent: 1 });
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('taking the name back and giving it again', async () => {
  const { store, s, send } = await cutOff();
  at(20);
  await store.undo(uuid);
  at(25);
  await store.decide(original, identify(germanica));
  at(30);
  expect(await send()).toMatchObject({ unsure: 1 });
  s.arrive();
  at(200);
  expect(await send()).toMatchObject({ sent: 1 });
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('taking the name back and giving another, which the first may still overtake', async () => {
  const { store, s, send, record } = await cutOff();
  at(20);
  await store.undo(uuid);
  at(25);
  await store.decide(original, identify(vulgaris));
  at(30);
  expect(await send()).toMatchObject({ unsure: 1 });
  s.arrive();
  at(200);
  expect(await send()).toMatchObject({ held: 1 });
  expect(await record()).toMatchObject({ reason: 'own-id-differs' });
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('going back to the name you already had, which the cut-off one may still replace', async () => {
  const mine = { ...original, identifications: [identification('me', vulgaris, { uuid: 'had' })] };
  const { store, s, send, record } = await cutOff(mine);
  at(10);
  await store.decide(mine, identify(vulgaris));
  expect(await send()).toMatchObject({ sent: 0, unsure: 1 });
  at(20);
  await store.decide(mine, identify(germanica));
  expect(await send()).toMatchObject({ unsure: 1 });
  s.arrive();
  at(200);
  expect(await send()).toMatchObject({ sent: 1 });
  expect((await record()).cutOff).toBeNull();
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('a second try that is cut off starts the wait again', async () => {
  const { s, send } = await cutOff();
  at(150);
  s.state.cutOff = true;
  expect(await send()).toMatchObject({ stopped: 'offline' });
  s.state.cutOff = false;
  at(200);
  expect(await send()).toMatchObject({ unsure: 1 });
  expect(s.posts).toHaveLength(2);
});

test('a clock set back by an hour does not block the name for an hour', async () => {
  const { s, send } = await cutOff();
  at(-3_600);
  expect(await send()).toMatchObject({ sent: 1 });
  expect(s.posts).toHaveLength(2);
});

test('confirming the name after someone else disagreed', async () => {
  const { store, s, send, record } = await cutOff();
  s.rival();
  at(20);
  expect(await send()).toMatchObject({ held: 1 });
  const held = await record();
  at(40);
  await store.decide(held.observation, held.decision);
  at(45);
  expect(await send()).toMatchObject({ unsure: 1 });
  s.arrive();
  at(200);
  expect(await send()).toMatchObject({ sent: 1 });
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('putting back a held name does not forget that it was cut off', async () => {
  const { store, s, send, record } = await cutOff();
  s.rival();
  at(20);
  await send();
  const held = await record();
  await store.decide(held.observation, identify(vulgaris));
  await store.restore(held);
  expect((await record()).cutOff).not.toBeNull();
});

test('passing the record in between', async () => {
  const { store, s, send } = await cutOff();
  await store.decide(original, { kind: 'pass' });
  at(20);
  expect(await send()).toMatchObject({ sent: 1 });
  await store.decide(original, identify(germanica));
  at(30);
  expect(await send()).toMatchObject({ unsure: 1 });
  expect(s.posts).toEqual(['Vespula germanica', 'pass']);
});

test('a record that is gone for a moment', async () => {
  const { store, s, send, record } = await cutOff();
  s.state.gone = true;
  at(200);
  expect(await send()).toMatchObject({ held: 1 });
  expect(await record()).toMatchObject({ reason: 'gone', cutOff: { by: 'me' } });
  s.state.gone = false;
  s.arrive();
  s.withdraw();
  await store.decide(original, identify(germanica));
  expect(await send()).toMatchObject({ held: 1 });
  expect(await record()).toMatchObject({ reason: 'withdrawn' });
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('signing in as someone else after the name arrived', async () => {
  const { s, send } = await cutOff();
  s.arrive();
  at(600);
  expect(await send('other')).toMatchObject({ sent: 1 });
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('signing in as someone else while the name may still arrive', async () => {
  const { s, send } = await cutOff();
  at(30);
  expect(await send('other')).toMatchObject({ unsure: 1 });
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('a crash in the middle of a send, continued by someone else', async () => {
  const { store, s, send, record } = await decided();
  await store.claim(await record(), 'me');
  at(10);
  await store.recover();
  expect(await record()).toMatchObject({ state: 'pending', cutOff: { by: 'me', at: 1_800_000_010_000 } });
  expect(await send('other')).toMatchObject({ unsure: 1 });
  at(200);
  expect(await send('other')).toMatchObject({ sent: 1 });
  expect(s.posts).toEqual(['Vespula germanica']);
  expect((await record()).cutOff).toBeNull();
});

test('a clock set back does not let an old read through', async () => {
  const { s, send, record } = await decided();
  const post = s.api.send;
  let first = true;
  s.api.send = async (...args) => {
    if (first) { first = false; at(-3_600); s.rival(); }
    return post(...args);
  };
  expect(await send()).toMatchObject({ held: 1 });
  expect(await record()).toMatchObject({ reason: 'contradicted', cutOff: null });
  expect(s.posts).toEqual([]);
});

test('someone else signs in, and the app stops before it posts anything for them', async () => {
  const { store, s, send } = await cutOff();
  s.arrive();
  at(600);
  const { markSent } = store;
  store.markSent = async () => { throw new Error('disk full'); };
  expect(await send('other')).toMatchObject({ stopped: 'unsaved' });
  store.markSent = markSent;
  expect(await send('other')).toMatchObject({ stopped: null });
  at(900);
  await send('other');
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('a name withdrawn on the website is not taken for the one just cut off', async () => {
  const mine = { ...original, identifications: [identification('me', germanica, { uuid: 'had' })] };
  const all = await decided({ ...original, identifications: [] });
  const { store, s, send, record } = all;
  await store.undo(uuid);
  await store.decide(mine, identify(germanica));
  s.put(mine);
  s.withdraw();
  expect(await send()).toMatchObject({ held: 1 });
  await store.decide((await record()).observation, identify(germanica));
  s.state.cutOff = true;
  expect(await send()).toMatchObject({ stopped: 'offline' });
  s.state.cutOff = false;
  at(10);
  await send();
  await store.decide((await record()).observation, identify(vulgaris));
  at(20);
  expect(await send()).toMatchObject({ unsure: 1 });
  expect(s.posts).toEqual(['Vespula germanica']);
});

test('a changed name already given on the website, which the cut-off one may still replace', async () => {
  const { store, s, send, record } = await cutOff();
  at(10);
  await store.decide(original, identify(vulgaris));
  s.put({ ...original, identifications: [identification('me', vulgaris, { uuid: 'website' })] });
  at(20);
  expect(await send()).toMatchObject({ sent: 0, unsure: 1 });
  s.arrive();
  at(200);
  expect(await send()).toMatchObject({ held: 1 });
  expect(await record()).toMatchObject({ reason: 'own-id-differs' });
});
