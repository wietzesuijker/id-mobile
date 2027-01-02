import * as SecureStore from 'expo-secure-store';

jest.mock('expo-secure-store');
jest.mock('expo-auth-session', () => ({
  makeRedirectUri: () => 'x://oauth',
  AuthRequest: class { codeVerifier = 'v'; promptAsync = async () => ({ type: 'success', params: { code: 'c' } }); },
}));
const store = jest.mocked(SecureStore);
let kept: string | null;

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
  kept = JSON.stringify({ login: 'ann', access: 'access-ann' });
  store.getItemAsync.mockImplementation(async () => kept);
  store.setItemAsync.mockImplementation(async (_, value) => void (kept = value));
  store.deleteItemAsync.mockImplementation(async () => void (kept = null));
});
afterEach(() => jest.useRealTimers());

test('a phone that cannot read its key store is signed out, not broken', async () => {
  store.getItemAsync.mockRejectedValue(new Error('Keys were reset'));
  expect(await session().signedInAs()).toBeNull();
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

/** iNaturalist for a sign-in as bo, where one address can answer differently. */
const answersBo = (over: Record<string, () => Promise<Response>> = {}) =>
  fetched.mockImplementation(async (url, init) => {
    const path = new URL(url).pathname;
    if (over[path]) return over[path]();
    if (path === '/oauth/token') return answer(200, { access_token: 'access-bo' });
    if (path === '/v2/users/me') return answer(200, { total_results: 1, results: [{ id: 2, login: 'bo' }] });
    return answer(200, { api_token: `jwt-for-${new Headers(init.headers).get('Authorization')!.slice(-3).replace('-', '')}` });
  });

test('signing in replaces the last account at once, name and token together', async () => {
  const { signIn, signedInAs, apiToken } = session();
  answersBo();
  expect(await apiToken()).toBe('jwt-for-ann');
  expect(await signIn()).toBe('bo');
  expect(await signedInAs()).toBe('bo');
  expect(await apiToken()).toBe('jwt-for-bo');
});

test.each(['/oauth/token', '/users/api_token', '/v2/users/me'])('a sign-in that stops at %s changes nothing', async (path) => {
  const { signIn, signedInAs } = session();
  answersBo({ [path]: async () => answer(500, {}) });
  await expect(signIn()).rejects.toMatchObject({ kind: 'busy' });
  expect(await signedInAs()).toBe('ann');
});

test('a sign-in that cannot be saved changes nothing', async () => {
  const { signIn, signedInAs, apiToken } = session();
  answersBo();
  store.setItemAsync.mockRejectedValue(new Error('Full'));
  await expect(signIn()).rejects.toThrow('Full');
  expect(await signedInAs()).toBe('ann');
  expect(await apiToken()).toBe('jwt-for-ann');
});

test('a token that arrives after its account signed out does not serve the next one', async () => {
  const { signIn, signOut, apiToken } = session();
  let arrive = () => {};
  answersBo({ '/users/api_token': () => new Promise((done) => (arrive = () => done(answer(200, { api_token: 'jwt-for-ann' })))) });
  const late = apiToken();
  await jest.advanceTimersByTimeAsync(0);
  await signOut();
  answersBo();
  await signIn();
  arrive();
  await late;
  expect(await apiToken()).toBe('jwt-for-bo');
});

test('the token of another account than the one signed in is refused', async () => {
  const { apiToken } = session();
  fetched.mockImplementation(async () => answer(200, { api_token: 'jwt' }));
  expect(await apiToken('ann')).toBe('jwt');
  await expect(apiToken('bo')).rejects.toMatchObject({ kind: 'auth' });
});
