import { AuthRequest, makeRedirectUri } from 'expo-auth-session';
import { Platform } from 'react-native';
import { z } from 'zod';
import { ApiError, createApi, request } from './client';
import { secrets } from '../platform/secrets';

export const CLIENT_ID = process.env.EXPO_PUBLIC_INAT_CLIENT_ID ?? '';
const SITE = 'https://www.inaturalist.org';
/** API tokens last 24 hours. Renewing early keeps a long send from outliving one. */
const RENEW_AFTER_MS = 20 * 3_600_000;

/** One secret, so a name can never go out under one account while another is shown. */
type Session = { login: string; access: string };
const session = async (): Promise<Session | null> => JSON.parse((await secrets.get('session')) ?? 'null');

let cached: { access: string; jwt: string; at: number } | null = null;

export const redirectUri = () =>
  makeRedirectUri({
    scheme: 'io.github.wietzesuijker.namelywild',
    // Expo leaves the folder the site is served from out of web addresses.
    path: Platform.OS === 'web' ? `${process.env.EXPO_BASE_URL ?? ''}/oauth` : 'oauth',
  });

async function ask<T extends z.ZodType>(schema: T, path: string, init: RequestInit): Promise<z.output<T>> {
  const parsed = schema.safeParse(await request(SITE + path, init));
  if (!parsed.success) throw new ApiError('unreadable', parsed.error.message);
  return parsed.data;
}

const tokenFor = async (access: string) =>
  (await ask(z.object({ api_token: z.string() }), '/users/api_token', {
    headers: { Authorization: `Bearer ${access}`, Accept: 'application/json' },
  })).api_token;

/** Opens iNaturalist's own sign-in page. Returns who signed in, or null if they back out. Until then nothing changes. */
export async function signIn(): Promise<string | null> {
  const page = new AuthRequest({
    clientId: CLIENT_ID, redirectUri: redirectUri(), usePKCE: true, scopes: ['write', 'login'],
  });
  const result = await page.promptAsync({ authorizationEndpoint: `${SITE}/oauth/authorize` });
  if (result.type !== 'success') {
    if (result.type === 'error') throw new ApiError('auth', result.error?.message ?? 'Sign-in failed');
    return null;
  }
  const { access_token: access } = await ask(z.object({ access_token: z.string() }), '/oauth/token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: CLIENT_ID, redirect_uri: redirectUri(),
      code: result.params.code ?? '', code_verifier: page.codeVerifier ?? '',
    }).toString(),
  });
  const jwt = await tokenFor(access);
  const { login } = await createApi({ token: async () => jwt }).me();
  await secrets.set('session', JSON.stringify({ login, access } satisfies Session));
  return login;
}

export const signedInAs = async () => (await session())?.login ?? null;

export async function signOut() {
  await secrets.remove('session');
}

/**
 * The API token for writes, or null when signed out. With `as`, only that account's:
 * another one can sign in while names are on their way, and they must not go out under it.
 */
export async function apiToken(as?: string): Promise<string | null> {
  const now = await session();
  if (as !== undefined && now?.login !== as) throw new ApiError('auth', `${as} is not signed in any more`);
  const access = now?.access;
  if (!access) return null;
  if (cached?.access === access && Date.now() - cached.at < RENEW_AFTER_MS) return cached.jwt;
  try {
    const jwt = await tokenFor(access);
    cached = { access, jwt, at: Date.now() };
    return jwt;
  } catch (e) {
    // A refusal here is about the sign-in, not about the name being sent.
    if (e instanceof ApiError && e.kind === 'rejected') throw new ApiError('busy', e.message, e.status);
    throw e;
  }
}
