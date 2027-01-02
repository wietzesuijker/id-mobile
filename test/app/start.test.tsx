import { useFonts } from '@expo-google-fonts/familjen-grotesk/useFonts';
import { act, render, screen } from '@testing-library/react-native';
import { hideAsync } from 'expo-splash-screen';
import Layout from '../../src/app/_layout';
import { signedInAs } from '../../src/api/session';

jest.mock('@expo-google-fonts/familjen-grotesk/useFonts', () => ({ useFonts: jest.fn() }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
jest.mock('expo-router', () => {
  const Stack = () => jest.requireActual('react').createElement(jest.requireActual('react-native').Text, null, 'Home');
  Stack.Screen = function Screen() { return null; };
  return { Stack, router: {}, usePathname: () => '/', useRouter: () => ({}) };
});
jest.mock('../../src/api/session', () => ({ signedInAs: jest.fn() }));
jest.mock('../../src/db/open', () => ({ openAppDb: async () => ({}) }));
jest.mock('../../src/db/store', () => ({ createStore: () => ({ recover: async () => {} }) }));
jest.mock('../../src/ui/app-state', () => ({ AppProvider: ({ children }: { children: unknown }) => children }));

const log = jest.spyOn(console, 'error').mockImplementation(() => {});

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(hideAsync).mockClear();
  log.mockClear();
  jest.mocked(useFonts).mockReturnValue([true, null]);
  jest.mocked(signedInAs).mockResolvedValue(null);
});
afterEach(() => { jest.useRealTimers(); });

const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

test('a start that hangs says so after a while, and still opens when it gets there', async () => {
  let answer = (_: null) => {};
  jest.mocked(signedInAs).mockReturnValue(new Promise((done) => { answer = done; }));
  await render(<Layout />);
  await pass(19_000);
  expect(hideAsync).not.toHaveBeenCalled();

  await pass(1_000);
  expect(hideAsync).toHaveBeenCalled();
  expect(log).toHaveBeenCalledWith('The start is still waiting for the sign-in');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.getByText(/Nothing was deleted/)).toBeTruthy();

  await act(async () => answer(null));
  expect(screen.getByText('Home')).toBeTruthy();
});

test('a healthy start opens at once and says nothing later', async () => {
  await render(<Layout />);
  await pass(0);
  expect(screen.getByText('Home')).toBeTruthy();
  await pass(60_000);
  expect(log).not.toHaveBeenCalled();
});

test('fonts that never load hold the app up for 20 seconds only', async () => {
  jest.mocked(useFonts).mockReturnValue([false, null]);
  await render(<Layout />);
  await pass(19_000);
  expect(screen.queryByText('Home')).toBeNull();
  await pass(1_000);
  expect(log).toHaveBeenCalledWith('The start is still waiting for the fonts');
  expect(screen.getByText('Home')).toBeTruthy();
});
