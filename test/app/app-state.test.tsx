import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { signOut } from '../../src/api/session';
import type { Store } from '../../src/db/store';
import { sendUnderWay, type SyncResult } from '../../src/sync/sync';
import { AppProvider, useApp } from '../../src/ui/app-state';

jest.mock('expo-network', () => ({ NetworkStateType: { WIFI: 'WIFI', ETHERNET: 'ETHERNET' }, useNetworkState: () => ({ isConnected: true }) }));
jest.mock('../../src/platform/photos', () => ({ photoFiles: {} }));
jest.mock('../../src/api/session', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('../../src/sync/sync');

const wrapper = ({ children }: { children: ReactNode }) =>
  <AppProvider store={{} as Store} initialLogin="ann">{children}</AppProvider>;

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
