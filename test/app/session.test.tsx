import * as SecureStore from 'expo-secure-store';

jest.mock('expo-secure-store');
const store = jest.mocked(SecureStore);

const answer = (status: number, body: unknown) =>
  ({ ok: status === 200, status, text: async () => JSON.stringify(body) }) as Response;
const fetched = jest.fn<Promise<Response>, [string, RequestInit]>();

/** A fresh copy each time, because the session remembers its token. */
const session = () => {
  jest.resetModules();
  jest.doMock('expo-secure-store', () => store);
  const loaded = require('../../src/api/session') as typeof import('../../src/api/session');
  // Loading Expo installs its own fetch, so the fake one goes in after it.
  globalThis.fetch = fetched as unknown as typeof fetch;
  return loaded;
};

beforeEach(() => {
  jest.useFakeTimers({ now: 0 });
  fetched.mockReset();
  store.getItemAsync.mockResolvedValue('access');
});
afterEach(() => jest.useRealTimers());

test('a phone that cannot read its key store is signed out, not broken', async () => {
  store.getItemAsync.mockRejectedValue(new Error('Keys were reset'));
  expect(await session().isSignedIn()).toBe(false);
  expect(await session().apiToken()).toBeNull();
  expect(fetched).not.toHaveBeenCalled();
});

test('one token serves for 20 hours, then a new one is fetched', async () => {
  const { apiToken } = session();
  fetched.mockImplementation(async () => answer(200, { api_token: `jwt-${fetched.mock.calls.length}` }));
  expect(await apiToken()).toBe('jwt-1');
  jest.setSystemTime(19 * 3_600_000);
  expect(await apiToken()).toBe('jwt-1');
  jest.setSystemTime(20 * 3_600_000);
  expect(await apiToken()).toBe('jwt-2');
});

test.each([[401, 'auth'], [403, 'busy'], [429, 'busy'], [500, 'busy']])('a token answer of %i counts as %s', async (status, kind) => {
  fetched.mockImplementation(async () => answer(status, {}));
  await expect(session().apiToken()).rejects.toMatchObject({ kind });
});
