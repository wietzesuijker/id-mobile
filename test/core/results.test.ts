import { DatabaseSync } from 'node:sqlite';
import { ApiError, type Api } from '../../src/api/client';
import type { Since } from '../../src/core/since';
import type { Observation, Taxon } from '../../src/core/types';
import { MIGRATIONS, openDb } from '../../src/db/db';
import { createStore, SENT_SHOWN } from '../../src/db/store';
import { readResults } from '../../src/sync/results';
import { sync } from '../../src/sync/sync';
import { connection, germanica, identification, identify, insects, observation, pack, taxon, vespidae, vespula, vulgaris } from './helpers';

const HOUR = 3_600_000;
const START = Date.parse('2027-01-02T00:00:00Z');
const maculifrons = taxon(6, 'Vespula maculifrons', [insects, vespidae, vespula]);

let now = START;
beforeEach(() => {
  now = START;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

const answered = (o: Observation, login: string, t: Taxon, day = 3): Observation => ({
  ...o, identifications: [...o.identifications, identification(login, t, { createdAt: `2027-01-0${day}T00:00:00Z` })],
});

/** Two hours after ann sent a name for records 1 up to `count`, in that order. */
async function sent(count: number) {
  const store = createStore(await openDb(connection()));
  const records = new Map<number, Observation | 'unreadable'>();
  const asked: number[][] = [];
  const api = {
    observations: async (ids: number[]) => {
      asked.push(ids);
      return new Map(ids.flatMap((id) => (records.has(id) ? [[id, records.get(id)!]] : [])));
    },
  } as unknown as Api;
  const all = Array.from({ length: count }, (_, i) => observation(i + 1));
  await store.addPack(pack, all);
  for (const o of all) {
    now += 1;
    await store.decide(o, identify(germanica));
    const mine = identification('ann', germanica, { uuid: `mine-${o.id}` });
    await store.markSent(o.uuid, mine, true);
    records.set(o.id, { ...o, identifications: [...o.identifications, mine] });
  }
  now += 2 * HOUR;
  const change = (id: number, f: (o: Observation) => Observation) => records.set(id, f(records.get(id) as Observation));
  const results = async () => (await store.sentNames()).map((n): [number, Since['kind'] | undefined] => [n.id, n.result?.kind]);
  return { store, api, records, asked, change, results };
}

test('sent names come with what happened to them, what needs a look first, and newest first within each', async () => {
  const { store, api, change, results } = await sent(7);
  change(1, (o) => answered(o, 'bob', vulgaris));
  change(2, (o) => answered(o, 'bob', vulgaris));
  change(3, (o) => answered(o, 'bob', taxon(9, 'Vespula germanica x', [insects, vespidae, vespula, germanica])));
  change(4, (o) => answered(o, 'bob', germanica));
  change(6, (o) => ({ ...o, identifications: [] }));
  expect(await results()).toEqual([7, 6, 5, 4, 3, 2, 1].map((id) => [id, undefined]));
  await readResults(store, api, 'ann');
  expect(await results()).toEqual([
    [2, 'disagreed'], [1, 'disagreed'], [3, 'finer'], [4, 'agreed'], [7, 'waiting'], [5, 'waiting'], [6, 'withdrawn'],
  ]);
  expect((await store.sentNames())[0]).toMatchObject({
    uuid: 'obs-2', taxon: germanica, record: { id: 2 }, result: { mine: { uuid: 'mine-2' }, other: { login: 'bob' } },
  });
});

test('a name is read again only after an hour, and counts as read when it is sent', async () => {
  const { store, api, asked } = await sent(2);
  now -= 1.5 * HOUR;
  await readResults(store, api, 'ann');
  expect(asked).toEqual([]);
  now += HOUR;
  await readResults(store, api, 'ann');
  await readResults(store, api, 'ann');
  expect(asked).toEqual([[2, 1]]);
  now += HOUR + 1;
  await readResults(store, api, 'ann');
  expect(asked).toHaveLength(2);
});

test('only a result that changed is new, until the person has seen it', async () => {
  const { store, api, change } = await sent(3);
  const look = async () => {
    now += 2 * HOUR;
    await readResults(store, api, 'ann');
    expect(await store.unseenResults()).toBe((await store.sentNames()).filter((n) => n.unseen).length);
    return (await store.sentNames()).filter((n) => n.unseen).map((n) => n.id);
  };
  expect(await look()).toEqual([]);
  change(1, (o) => answered(o, 'bob', germanica));
  change(2, (o) => answered(o, 'bob', vulgaris));
  expect(await look()).toEqual([2, 1]);
  expect(await look()).toEqual([2, 1]);
  await store.resultsSeen();
  expect(await store.unseenResults()).toBe(0);
  change(1, (o) => answered(o, 'cleo', germanica, 4));
  change(2, (o) => answered(o, 'cleo', maculifrons, 4));
  expect(await look()).toEqual([2]);
});

test('a record that became research grade after the name is news once, whoever named it first', async () => {
  const { store, api, change } = await sent(4);
  const finished = async () => {
    now += 2 * HOUR;
    await readResults(store, api, 'ann');
    return (await store.sentNames()).filter((n) => n.finished).map((n) => n.id).sort();
  };
  const named = (o: Observation, t: Taxon): Observation => ({ ...o, taxon: t, grade: 'research' });
  expect(await finished()).toEqual([]);
  change(1, (o) => named({ ...o, identifications: [identification('bob', germanica, { createdAt: '2026-12-01T00:00:00Z' }), ...o.identifications] }, germanica));
  change(2, (o) => named(answered(answered(o, 'bob', vulgaris), 'cleo', vulgaris, 4), vulgaris));
  change(3, (o) => named({ ...o, identifications: [] }, germanica));
  expect(await finished()).toEqual([1]);
  expect((await store.sentNames()).filter((n) => n.unseen).map((n) => [n.id, n.result?.kind])).toEqual([[2, 'disagreed'], [1, 'waiting'], [3, 'withdrawn']]);
  await store.resultsSeen();
  expect(await finished()).toEqual([1]);
  expect(await store.unseenResults()).toBe(0);
  change(1, (o) => ({ ...o, grade: 'needs_id' }));
  expect(await finished()).toEqual([]);
});

test('a record that was research grade before the name is not counted as finished by it', async () => {
  const store = createStore(await openDb(connection()));
  const before: Observation = { ...observation(1), grade: 'research', taxon: germanica };
  await store.addPack(pack, [before]);
  await store.decide(before, identify(germanica));
  const mine = identification('ann', germanica, { uuid: 'mine' });
  await store.markSent(before.uuid, mine, true);
  now += 2 * HOUR;
  const live = { ...before, identifications: [...before.identifications, mine] };
  await readResults(store, { observations: async () => new Map([[1, live]]) } as unknown as Api, 'ann');
  expect(await store.sentNames()).toMatchObject([{ id: 1, finished: false, unseen: false }]);
});

test('a record that is gone or cannot be read keeps its last result, and no decision changes', async () => {
  const { store, api, records, change, results, asked } = await sent(3);
  for (const id of [1, 2]) change(id, (o) => answered(o, 'bob', germanica));
  await readResults(store, api, 'ann');
  const before = await store.decisions();
  records.delete(1);
  records.set(2, 'unreadable');
  records.delete(3);
  now += 2 * HOUR;
  await readResults(store, api, 'ann');
  await readResults(store, api, 'ann');
  expect(asked).toHaveLength(2);
  expect(await results()).toEqual([[2, 'agreed'], [1, 'agreed'], [3, 'waiting']]);
  expect(await store.decisions()).toEqual(before);
});

test.each([new ApiError('offline', ''), new ApiError('busy', '', 429)])(
  'reading stops at once when iNaturalist cannot answer, keeps what it read, and goes on the next time: $kind', async (error) => {
    const { store, api, results, asked } = await sent(25);
    let fails = true;
    const shaky = { observations: async (ids: number[]) => {
      if (fails && asked.length === 1) throw error;
      return api.observations(ids);
    } } as Api;
    await expect(readResults(store, shaky, 'ann')).rejects.toBe(error);
    expect((await results()).filter(([, kind]) => kind === 'waiting')).toHaveLength(20);
    fails = false;
    await readResults(store, shaky, 'ann');
    expect(asked.map((ids) => ids.length)).toEqual([20, 5]);
  });

test('a name whose feed is removed keeps its photo and is still read', async () => {
  const { store, api, change, results } = await sent(1);
  await store.removePack(null);
  change(1, (o) => answered(o, 'bob', vulgaris));
  await readResults(store, api, 'ann');
  expect(await store.decisions()).toEqual([]);
  expect(await results()).toEqual([[1, 'disagreed']]);
  expect(await store.sentNames()).toMatchObject([{ record: null, taxon: germanica, photo: { id: 10 } }]);
});

test('a name is judged by the account that sent it', async () => {
  const { store, api, results } = await sent(1);
  await readResults(store, api, 'bob');
  expect(await results()).toEqual([[1, 'waiting']]);
});

test('only the latest sent names are kept, a pass is not one, and another name for the same record starts over', async () => {
  const { store, api, change } = await sent(SENT_SHOWN + 1);
  const last = observation(SENT_SHOWN + 1);
  change(last.id, (o) => answered(o, 'bob', vulgaris));
  await readResults(store, api, 'ann');
  expect((await store.sentNames()).map((n) => n.id)).not.toContain(1);
  expect(await store.sentNames()).toHaveLength(SENT_SHOWN);

  await store.decide(last, { kind: 'pass' });
  await store.markSent(last.uuid, null, false);
  expect((await store.sentNames())[0]).toMatchObject({ id: last.id, taxon: germanica, result: { kind: 'disagreed' }, unseen: true });
  await store.decide(last, identify(vulgaris));
  await store.markSent(last.uuid, identification('ann', vulgaris), true);
  expect((await store.sentNames())[0]).toMatchObject({ id: last.id, taxon: vulgaris, result: null, unseen: false });
});

test('a name changed and sent during the reading does not get the result of the one before', async () => {
  const { store, api } = await sent(1);
  const during = { observations: async (ids: number[]) => {
    now += 1;
    await store.decide(observation(1), identify(vulgaris));
    await store.markSent('obs-1', identification('ann', vulgaris), true);
    return api.observations(ids);
  } } as Api;
  await readResults(store, during, 'ann');
  expect(await store.sentNames()).toMatchObject([{ taxon: vulgaris, result: null }]);
});

test('a send notes the name and who gave it', async () => {
  const store = createStore(await openDb(connection()));
  await store.addPack(pack, [observation(1), observation(2)]);
  await store.decide(observation(1), identify(germanica));
  await store.decide(observation(2), { kind: 'pass' });
  const api = {
    observations: async (ids: number[]) => new Map(ids.map((id) => [id, observation(id)])),
    send: async () => null,
  } as unknown as Api;
  expect(await sync(store, api, 'ann')).toMatchObject({ sent: 2 });
  expect(await store.sentNames()).toMatchObject([{ id: 1, login: 'ann', taxon: germanica, result: null }]);
});

test.each(MIGRATIONS.slice(1).map((_, i) => i + 1))('names sent with version %i of the database are kept and can be read', async (version) => {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of MIGRATIONS.slice(0, version)) sqlite.exec(migration);
  const json = JSON.stringify;
  sqlite.exec(`
    PRAGMA user_version = ${version};
    INSERT INTO pack (id, label, filter, blind, created_at) VALUES ('q', 'Wasps', '${json(pack.filter)}', 0, 5);
    INSERT INTO observation VALUES ('obs-1', 1, '${json(observation(1))}', 5), ('obs-2', 2, '${json(observation(2))}', 5),
      ('obs-3', 3, '${json(observation(3))}', 5);
    INSERT INTO pack_item VALUES ('q', 'obs-1', 0), ('q', 'obs-2', 1), ('q', 'obs-3', 2);
    INSERT INTO decision (observation_uuid, json, seen, state, decided_at, sent_at) VALUES
      ('obs-1', '${json(identify(germanica))}', '{}', 'sent', 6, 7),
      ('obs-2', '{"kind":"pass"}', '{}', 'sent', 6, 8),
      ('obs-3', '${json(identify(germanica))}', '{}', 'pending', 6, NULL);
  `);
  // The table came with version 7.
  if (version >= 7) sqlite.exec(`INSERT INTO sent_name (observation_uuid, observation_id, taxon, photo, sent_at)
    VALUES ('obs-1', 1, '${json(germanica)}', '${json(observation(1).photos[0])}', 7)`);
  const store = createStore(await openDb(connection(sqlite)));
  expect(await store.sentNames()).toMatchObject([{ id: 1, taxon: germanica, photo: { id: 10 }, sentAt: 7, readAt: null, result: null, finished: false, unseen: false }]);
  expect(await store.decisionTally()).toEqual({ pending: 1, sent: 2 });
});

describe('right after a send', () => {
  const justSent = (store: Parameters<typeof readResults>[0], api: Api) => readResults(store, api, 'ann', true);
  const finished = async (store: Parameters<typeof readResults>[0]) =>
    (await store.sentNames()).filter((n) => n.finished).map((n) => n.id);

  test('the names are read again at once, and only those', async () => {
    const { store, api, asked, change } = await sent(3);
    await readResults(store, api, 'ann');
    asked.length = 0;
    await store.decide(observation(2), identify(germanica));
    await store.markSent('obs-2', identification('ann', germanica, { uuid: 'mine-2' }), true);
    change(2, (o) => ({ ...o, grade: 'research', taxon: germanica }));
    now += 1;
    await justSent(store, api);
    expect(asked).toEqual([[2]]);
    expect(await finished(store)).toEqual([2]);
    await justSent(store, api);
    expect(asked).toHaveLength(1);
  });

  test('an old answer proves nothing, so those names are left for the later read', async () => {
    const { store, api, asked, change, records } = await sent(5);
    change(1, (o) => ({ ...o, grade: 'research', taxon: germanica, identifications: [] }));
    change(2, (o) => ({ ...o, grade: 'research', taxon: germanica, identifications: [identification('ann', vulgaris)] }));
    records.delete(3);
    records.set(4, 'unreadable');
    await justSent(store, api);
    expect(await finished(store)).toEqual([]);
    expect((await store.sentNames()).filter((n) => n.result).map((n) => n.id)).toEqual([5]);
    await readResults(store, api, 'ann');
    expect(asked.at(-1)!.sort()).toEqual([1, 2, 3, 4]);
  });

  test('a read already under way does not swallow it', async () => {
    const { store, api, asked } = await sent(1);
    const usual = readResults(store, api, 'ann');
    await store.decide(observation(1), identify(germanica));
    now += 1;
    await store.markSent('obs-1', identification('ann', germanica, { uuid: 'mine-1' }), true);
    await Promise.all([usual, justSent(store, api)]);
    expect(asked).toEqual([[1], [1]]);
  });

  test('a feed counts what was sent, what became research grade and what is held', async () => {
    const { store, api, change } = await sent(4);
    change(1, (o) => ({ ...o, grade: 'research', taxon: germanica }));
    await justSent(store, api);
    await store.decide(observation(3), identify(vulgaris));
    await store.hold('obs-3', 'contradicted', null, true);
    await store.decide(observation(4), { kind: 'pass' });
    await store.markSent('obs-4', null, false);
    expect(await store.soFar(pack.id)).toEqual({ sent: 2, research: 1, held: 1 });
    expect(await store.soFar('other')).toEqual({ sent: 0, research: 0, held: 0 });
  });
});
