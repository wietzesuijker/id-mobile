import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Try } from 'expo-router/build/views/Try';
import { Text } from 'react-native';
import type { ReactNode } from 'react';
import { signOut } from '../../src/api/session';
import type { Store } from '../../src/db/store';
import { sendUnderWay, type SyncResult } from '../../src/sync/sync';
import { AppProvider, useApp, useLive } from '../../src/ui/app-state';
import { ScreenFailed } from '../../src/ui/Failed';

jest.mock('expo-network', () => ({ NetworkStateType: { WIFI: 'WIFI', ETHERNET: 'ETHERNET' }, useNetworkState: () => ({ isConnected: true }) }));
jest.mock('../../src/platform/photos', () => ({ photoFiles: {} }));
jest.mock('../../src/api/session', () => ({ signOut: jest.fn(async () => {}) }));
jest.mock('../../src/sync/sync');

const wrapper = ({ children }: { children: ReactNode }) =>
  <AppProvider store={{ subscribe: () => () => {}, packs: async () => [] } as unknown as Store} initialLogin="ann">{children}</AppProvider>;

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
