import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Try } from 'expo-router/build/views/Try';
import { Text } from 'react-native';
import type { ReactNode } from 'react';
import { signOut } from '../../src/api/session';
import { OtherTab } from '../../src/db/db';
import type { Pack, Store } from '../../src/db/store';
import { fillPack } from '../../src/sync/download';
import { readResults } from '../../src/sync/results';
import { sendUnderWay, sync, type SyncResult } from '../../src/sync/sync';
import { AppProvider, useApp, useLive } from '../../src/ui/app-state';
import { ScreenFailed } from '../../src/ui/Failed';
import { germanica, identify, observation } from '../core/helpers';

const mockNetwork = { isConnected: true, type: 'WIFI' };
jest.mock('expo-network', () => ({ NetworkStateType: { CELLULAR: 'CELLULAR' }, useNetworkState: () => ({ ...mockNetwork }) }));
jest.mock('../../src/platform/photos', () => ({ photoFiles: {} }));
jest.mock('../../src/api/session', () => ({ apiToken: async () => 'jwt', signedInAs: async () => 'ann', signOut: jest.fn(async () => {}) }));
jest.mock('../../src/sync/sync');
jest.mock('../../src/sync/results', () => ({ readResults: jest.fn(async () => {}) }));
jest.mock('../../src/sync/download', () => ({ ...jest.requireActual<object>('../../src/sync/download'), fillPack: jest.fn() }));

const wrapper = ({ children }: { children: ReactNode }) =>
  <AppProvider store={{ subscribe: () => () => {}, packs: async () => [], setting: async () => null } as unknown as Store} initialLogin="ann">{children}</AppProvider>;

/** The app's screens as Android rebuilds them while a send is running. */
const rebuilt = async () => {
  let finish!: (result: SyncResult) => void;
  jest.mocked(sendUnderWay).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { result } = await renderHook(useApp, { wrapper });
  return { app: result, finish: (r: SyncResult) => act(async () => finish(r)) };
};

test('screens rebuilt during a send show it, and then how it ended', async () => {
  const { app, finish } = await rebuilt();
  expect(app.current).toMatchObject({ sending: true, lastSend: null });
  const outcome = { sent: 2, held: 1, unsure: 0, stopped: null };
  await finish(outcome);
  expect(app.current).toMatchObject({ sending: false, lastSend: outcome, login: 'ann' });
});

test('screens rebuilt during a send that the server refuses sign the person out', async () => {
  const { app, finish } = await rebuilt();
  await finish({ sent: 0, held: 0, unsure: 0, stopped: 'auth' });
  expect(app.current).toMatchObject({ sending: false, login: null });
  expect(signOut).toHaveBeenCalledTimes(1);
});

test('nothing is being sent when the app opens', async () => {
  jest.mocked(sendUnderWay).mockReturnValue(null);
  const { result } = await renderHook(useApp, { wrapper });
  expect(result.current).toMatchObject({ sending: false, lastSend: null });
});

test('a screen whose data cannot be read says so, and can try again', async () => {
  jest.mocked(sendUnderWay).mockReturnValue(null);
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  const read = jest.fn().mockRejectedValueOnce(new Error('disk I/O error')).mockResolvedValue('4 records');
  const Screen = () => <Text>{useLive(read) as string}</Text>;
  await render(<Try catch={ScreenFailed}><Screen /></Try>, { wrapper });
  expect(screen.getByText('This screen stopped working')).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('reload'));
  expect(await screen.findByText('4 records')).toBeOnTheScreen();
  quiet.mockRestore();
});

describe('a feed that runs low', () => {
  const low = { id: 'q', filter: {}, exhausted: false, total: 20, decided: 11, photosMissing: 0, referencesMissing: 0, nearbyMissing: 0, namesReady: true };
  const store = {
    subscribe: () => () => {}, packs: async () => [low as Pack], decisionFor: async () => null, decide: async () => true,
    setting: async () => null,
  } as unknown as Store;
  const open = () => renderHook(useApp, {
    wrapper: ({ children }: { children: ReactNode }) => <AppProvider store={store} initialLogin="ann">{children}</AppProvider>,
  });
  const fills = jest.mocked(fillPack);

  beforeEach(() => {
    jest.mocked(sendUnderWay).mockReturnValue(null);
    fills.mockReset();
  });
  afterEach(() => { mockNetwork.type = 'WIFI'; });

  test('gets more after a decision, also when the network changed while a retry was waiting', async () => {
    fills.mockRejectedValueOnce(new Error('busy')).mockResolvedValue(0);
    const { result, rerender } = await open();
    expect(fills).toHaveBeenCalledTimes(1);
    mockNetwork.type = 'CELLULAR';
    await rerender(undefined);
    expect(fills).toHaveBeenCalledTimes(2);
    await act(() => result.current.decide(observation(1), identify(germanica)));
    expect(fills).toHaveBeenCalledTimes(3);
  });

  test('is looked at once more when a decision came during its fill, and then left alone', async () => {
    let finish!: () => void;
    fills.mockReturnValueOnce(new Promise((done) => { finish = () => done(0); })).mockResolvedValue(0);
    const { result } = await open();
    for (const id of [1, 2, 3]) await act(() => result.current.decide(observation(id), identify(germanica)));
    expect(fills).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(fills).toHaveBeenCalledTimes(2);
    expect(result.current.filling.size).toBe(0);
  });

  test('waits for the retry when its fill fails, whatever was decided meanwhile', async () => {
    let fail!: () => void;
    fills.mockReturnValueOnce(new Promise((_, no) => { fail = () => no(new Error('busy')); }));
    const { result } = await open();
    await act(() => result.current.decide(observation(1), identify(germanica)));
    await act(async () => fail());
    await act(() => result.current.decide(observation(2), identify(germanica)));
    expect(fills).toHaveBeenCalledTimes(1);
  });
});

describe('what became of the sent names', () => {
  const reads = jest.mocked(readResults);
  const store = { subscribe: () => () => {}, packs: async () => [], setting: async () => 'asked' } as unknown as Store;
  const open = (login: string | null) => renderHook(useApp, {
    wrapper: ({ children }: { children: ReactNode }) => <AppProvider store={store} initialLogin={login}>{children}</AppProvider>,
  });
  beforeEach(() => {
    jest.mocked(sendUnderWay).mockReturnValue(null);
    reads.mockReset().mockResolvedValue();
  });
  afterEach(() => { mockNetwork.isConnected = true; });

  test('is read once when the app opens, and once after a send', async () => {
    jest.mocked(sync).mockResolvedValue({ sent: 1, held: 0, unsure: 0, stopped: null });
    const { result } = await open('ann');
    expect(reads.mock.calls.map(([, , me]) => me)).toEqual(['ann']);
    await act(() => result.current.send());
    expect(reads).toHaveBeenCalledTimes(2);
  });

  test('is read once there is a connection, and a reading that fails is left for later', async () => {
    mockNetwork.isConnected = false;
    reads.mockRejectedValue(new Error('busy'));
    const { rerender } = await open('ann');
    expect(reads).not.toHaveBeenCalled();
    mockNetwork.isConnected = true;
    await rerender(undefined);
    expect(reads).toHaveBeenCalledTimes(1);
  });

  test('is not read by someone who is signed out', async () => {
    const { result } = await open(null);
    await act(() => result.current.readResults());
    expect(reads).not.toHaveBeenCalled();
  });
});

test('a tab that lost the data to a newer one sends nothing more', async () => {
  const fetched = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network'));
  const lost = { subscribe: () => () => {}, packs: async () => [], setting: async () => { throw new OtherTab(); } } as unknown as Store;
  const { result } = await renderHook(useApp, {
    wrapper: ({ children }: { children: ReactNode }) => <AppProvider store={lost} initialLogin={null}>{children}</AppProvider>,
  });
  fetched.mockClear();
  await expect(result.current.api.send('u', { kind: 'pass' })).rejects.toThrow(OtherTab);
  expect(fetched).not.toHaveBeenCalled();
});
