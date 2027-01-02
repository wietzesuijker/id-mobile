import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useEffect, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { ApiError, type Api } from '../../src/api/client';
import type { Store } from '../../src/db/store';
import { fillPack } from '../../src/sync/download';
import { FRESH_MS } from '../../src/sync/fresh';
import { readResults } from '../../src/sync/results';
import { AppProvider, useApp } from '../../src/ui/app-state';
import { RETRY_MS } from '../../src/ui/sending';
import { fakeServer } from '../core/fake-server';
import { germanica, identification, identify, memoryStore, observation, pack, vulgaris } from '../core/helpers';

const mockNetwork = { isConnected: true, type: 'WIFI' };
let mockApi: Api;
jest.mock('expo-network', () => ({ NetworkStateType: { CELLULAR: 'CELLULAR' }, useNetworkState: () => ({ ...mockNetwork }) }));
jest.mock('../../src/platform/photos', () => ({ photoFiles: {} }));
let mockSession: string | null = 'me';
jest.mock('../../src/api/session', () => ({
  signedInAs: async () => mockSession, signOut: jest.fn(async () => { mockSession = null; }), signIn: async () => (mockSession = 'bob'),
}));
jest.mock('../../src/api/client', () => ({ ...jest.requireActual<object>('../../src/api/client'), createApi: () => mockApi }));
jest.mock('../../src/sync/results', () => ({ readResults: jest.fn(async () => {}) }));
jest.mock('../../src/sync/download', () => ({ ...jest.requireActual<object>('../../src/sync/download'), fillPack: jest.fn(async () => 0) }));

const records = [1, 2, 3, 4].map((id) => observation(id));
let store: Store;
let server: ReturnType<typeof fakeServer>;

beforeEach(async () => {
  mockSession = 'me';
  store = await memoryStore();
  await store.addPack(pack, records);
  server = fakeServer(records);
  mockApi = server.api;
});
afterEach(() => { mockNetwork.isConnected = true; });

/** The app with a screen open that has Undo. */
const useNaming = () => {
  const app = useApp();
  const { naming } = app;
  useEffect(() => naming('pack'), [naming]);
  return app;
};
const open = async (login: string | null = 'me', screen = useNaming) => {
  const view = await renderHook(screen, {
    wrapper: ({ children }: { children: ReactNode }) => <AppProvider store={store} initialLogin={login}>{children}</AppProvider>,
  });
  return {
    ...view, app: () => view.result.current,
    name: (id: number, taxon = germanica) => act(() => view.result.current.decide(records[id - 1]!, identify(taxon))),
  };
};
const states = async () => Object.fromEntries((await store.decisions()).map((d) => [d.observation.id, d.state]));
const expectStates = (expected: Record<number, string>) => waitFor(async () => expect(await states()).toEqual(expected));
/** Lets every step that is ready to run finish, so that what did not happen is not just late. */
const settle = () => act(async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); });

test('a name goes once the next one is given, and the last one when they leave', async () => {
  const { app, name } = await open();
  await name(1);
  await settle();
  expect(server.mine()).toBe(0);
  await name(2);
  await expectStates({ 1: 'sent', 2: 'pending' });
  await act(async () => app().release());
  await expectStates({ 1: 'sent', 2: 'sent' });
  expect(server.mine()).toBe(2);
});

test('a name saved with no screen left to undo it goes at once', async () => {
  const { name } = await open('me', useApp);
  await name(1);
  await expectStates({ 1: 'sent' });
});

test('a name that is undone is never sent, and one that was put back is', async () => {
  const { app, name } = await open();
  await name(1);
  await act(() => app().undo());
  await act(async () => app().release());
  await settle();
  expect(server.mine()).toBe(0);
  await name(2);
  await name(2, vulgaris);
  await act(() => app().undo());
  await act(async () => app().release());
  await expectStates({ 2: 'sent' });
  expect(server.records.get('obs-2')!.identifications.filter((i) => i.login === 'me').map((i) => i.taxon.id)).toEqual([germanica.id]);
});

test('names given without a connection go when it is back', async () => {
  mockNetwork.isConnected = false;
  const { app, name, rerender } = await open();
  await name(1);
  await name(2);
  await act(async () => app().release());
  await settle();
  expect(server.mine()).toBe(0);
  mockNetwork.isConnected = true;
  await rerender(undefined);
  await expectStates({ 1: 'sent', 2: 'sent' });
});

test('a name waits while they are back at its Undo, also when the connection returns', async () => {
  mockNetwork.isConnected = false;
  const { app, name, rerender } = await open('me', useApp);
  const leave = app().naming('pack');
  await name(1);
  await act(async () => leave());
  const leaveAgain = app().naming('pack');
  mockNetwork.isConnected = true;
  await rerender(undefined);
  await settle();
  expect(server.mine()).toBe(0);
  await act(async () => leaveAgain());
  await expectStates({ 1: 'sent' });
});

test('a name from another feed does not wait for the feed that is open now', async () => {
  mockNetwork.isConnected = false;
  const { app, name, rerender } = await open('me', useApp);
  const leave = app().naming('pack');
  await name(1);
  await act(async () => { leave(); app().naming('other'); });
  mockNetwork.isConnected = true;
  await rerender(undefined);
  await expectStates({ 1: 'sent' });
});

test('a change that came too late does not keep the name back after a failed send', async () => {
  const { app, name } = await open('me', useApp);
  await store.decide(records[0]!, identify(germanica), 'me');
  const claimed = (await store.decisionFor('obs-1'))!;
  await store.claim(claimed, 'me');
  await name(1, vulgaris);
  expect(app().refused).toMatchObject({ uuid: 'obs-1' });
  await store.markPending('obs-1', false);
  await act(async () => jest.mocked(AppState.addEventListener).mock.calls.at(-1)![1]('active'));
  await expectStates({ 1: 'sent' });
});

test('names left when the app was closed go when it opens, also the one that could be undone', async () => {
  for (const o of records.slice(0, 2)) await store.decide(o, identify(germanica), 'me');
  await store.claim((await store.decisionFor('obs-1'))!, 'me');
  await server.api.send('obs-1', identify(germanica));
  await store.recover();
  await open();
  await expectStates({ 1: 'sent', 2: 'sent' });
  expect(server.mine()).toBe(2);
});

test('names go when the app comes back to the front', async () => {
  await open();
  await store.decide(records[0]!, identify(germanica), 'me');
  await act(async () => jest.mocked(AppState.addEventListener).mock.calls.at(-1)![1]('active'));
  await expectStates({ 1: 'sent' });
});

test('names from before signing in, or by another account, wait for a press', async () => {
  const { name, unmount } = await open(null);
  await name(1);
  await store.decide(records[1]!, identify(germanica), 'bob');
  await unmount();
  const { app } = await open();
  await settle();
  expect(await states()).toEqual({ 1: 'pending', 2: 'pending' });
  await act(() => app().send());
  expect(await states()).toEqual({ 1: 'sent', 2: 'sent' });
});

test('nothing goes by itself when they chose to press send', async () => {
  const { app, name } = await open();
  await name(1);
  await store.saveSetting('sending', 'asked');
  await name(2);
  await act(async () => app().release());
  await settle();
  expect(server.mine()).toBe(0);
  await store.saveSetting('sending', 'auto');
  await name(3);
  await expectStates({ 1: 'sent', 2: 'pending', 3: 'pending' });
});

test('a name that no longer fits is held, and the others go', async () => {
  const { app, name } = await open();
  server.records.set('obs-1', { ...records[0]!, identifications: [identification('ann', vulgaris)] });
  await name(1);
  await name(2);
  await act(async () => app().release());
  await expectStates({ 1: 'held', 2: 'sent' });
});

test('names released during a run go in one more run, and a press sends the rest', async () => {
  let finish = () => {};
  const reads = jest.spyOn(mockApi, 'observations');
  reads.mockImplementationOnce(async (ids) => {
    await new Promise<void>((done) => { finish = done; });
    return new Map(records.filter((o) => ids.includes(o.id)).map((o) => [o.id, o]));
  });
  await store.decide(records[3]!, identify(germanica));
  const { app, name } = await open();
  await name(1);
  await name(2);
  await name(3);
  await act(async () => app().release());
  await waitFor(() => expect(app()).toMatchObject({ sending: true, pressed: false }));
  let pressed!: Promise<void>;
  await act(async () => { pressed = app().send(); });
  expect(app().pressed).toBe(true);
  await act(async () => { finish(); await pressed; });
  await expectStates({ 1: 'sent', 2: 'sent', 3: 'sent', 4: 'sent' });
  expect(reads).toHaveBeenCalledTimes(2);
  expect(server.mine()).toBe(4);
});

test('after a failure the next name does not try again, the wait does', async () => {
  const timers = jest.spyOn(global, 'setTimeout');
  const reads = jest.spyOn(mockApi, 'observations').mockRejectedValue(new ApiError('busy', '', 503));
  const { name } = await open();
  await name(1);
  await name(2);
  await waitFor(() => expect(timers.mock.calls.map(([, ms]) => ms)).toContain(RETRY_MS));
  await name(3);
  await settle();
  expect(reads).toHaveBeenCalledTimes(1);
  reads.mockRestore();
  const again = timers.mock.calls.find(([, ms]) => ms === RETRY_MS)![0];
  timers.mockRestore();
  await act(async () => again());
  await expectStates({ 1: 'sent', 2: 'sent', 3: 'pending' });
});

test('a sign-in that ended signs them out, and keeps the names', async () => {
  const { app, name } = await open();
  server.failWith(() => { throw new ApiError('auth', '', 401); });
  await name(1);
  await name(2);
  await waitFor(() => expect(app().login).toBeNull());
  expect(app().lastSend?.stopped).toBe('auth');
  expect(await states()).toEqual({ 1: 'pending', 2: 'pending' });
});

test('what a run sent is read again once, and an empty run reads nothing', async () => {
  const reads = jest.mocked(readResults);
  const { app, name } = await open();
  reads.mockClear();
  await name(1);
  await settle();
  expect(reads).not.toHaveBeenCalled();
  await name(2);
  await expectStates({ 1: 'sent', 2: 'pending' });
  await settle();
  expect(reads.mock.calls.map(([, , me, justSent]) => [me, justSent])).toEqual([['me', true]]);
  await act(async () => app().release());
  await expectStates({ 1: 'sent', 2: 'sent' });
  await settle();
  expect(reads).toHaveBeenCalledTimes(2);
});

test('a feed left open is read again and then topped up, and only with a connection', async () => {
  const fills = jest.mocked(fillPack);
  jest.spyOn(Date, 'now').mockReturnValue(FRESH_MS * 2);
  server.records.set('obs-2', { ...records[1]!, grade: 'research' });
  mockNetwork.isConnected = false;
  const { app, rerender } = await open();
  await act(() => app().freshen(pack.id, () => 'obs-1'));
  expect(await store.observations(pack.id)).toHaveLength(4);
  mockNetwork.isConnected = true;
  await rerender(undefined);
  fills.mockClear();
  await act(() => app().freshen(pack.id, () => 'obs-1'));
  expect((await store.observations(pack.id)).map((o) => o.id)).toEqual([1, 3, 4]);
  await waitFor(() => expect(fills).toHaveBeenCalledTimes(1));
  jest.mocked(Date.now).mockRestore();
});

/** Makes the next call wait until the returned function is called. */
const delay = <K extends 'send' | 'observations'>(key: K) => {
  const real = mockApi[key] as (...args: unknown[]) => unknown;
  let go = () => {};
  const gate = new Promise<void>((done) => { go = done; });
  mockApi = { ...mockApi, [key]: async (...args: unknown[]) => { await gate; return real(...args); } };
  return () => act(async () => go());
};

test('names on their way do not go out under an account that signed in meanwhile, and that one stays signed in', async () => {
  for (const o of records.slice(0, 2)) await store.decide(o, identify(germanica), 'me');
  const { send } = server.api;
  mockApi = {
    ...server.api,
    send: async (uuid, decision, onPost, as) => {
      if (mockSession !== as) throw new ApiError('auth', 'Another account');
      return send(uuid, decision, onPost, as);
    },
  };
  const answer = delay('observations');
  const { app } = await open();
  await waitFor(() => expect(app().sending).toBe(true));
  await act(() => app().signOut());
  await act(() => app().signIn());
  await answer();
  await settle();
  expect(server.mine()).toBe(0);
  expect(await states()).toEqual({ 1: 'pending', 2: 'pending' });
  expect(app().login).toBe('bob');
  expect(app().lastSend).toBeNull();
});

test('choosing to press send also stops the names that are on their way by themselves', async () => {
  for (const o of records) await store.decide(o, identify(germanica), 'me');
  const landed = delay('send');
  await open();
  await waitFor(async () => expect((await states())[1]).toBe('sending'));
  await store.saveSetting('sending', 'asked');
  await landed();
  await settle();
  expect(await states()).toEqual({ 1: 'sent', 2: 'pending', 3: 'pending', 4: 'pending' });
});

test('a name given while others are about to go can still be undone', async () => {
  const { app, name } = await open();
  await name(1);
  const { recover } = store;
  let go = () => {};
  store.recover = () => new Promise<void>((done) => { go = done; }).then(recover);
  await act(async () => app().release());
  await settle();
  await name(2);
  store.recover = recover;
  await act(async () => go());
  await expectStates({ 1: 'sent', 2: 'pending' });
});

test('an account that iNaturalist no longer accepts is signed out, also when nothing is sent', async () => {
  jest.mocked(readResults).mockRejectedValueOnce(new ApiError('auth', '', 401));
  const { app } = await open();
  await waitFor(() => expect(app().login).toBeNull());
});
