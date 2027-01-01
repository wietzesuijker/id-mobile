import { AuthRequest, exchangeCodeAsync, makeRedirectUri } from 'expo-auth-session';
import { z } from 'zod';
import { ApiError } from './client';
import { secrets } from '../platform/secrets';

export const CLIENT_ID = process.env.EXPO_PUBLIC_INAT_CLIENT_ID ?? '';
const SITE = 'https://www.inaturalist.org';
const ENDPOINTS = { authorizationEndpoint: `${SITE}/oauth/authorize`, tokenEndpoint: `${SITE}/oauth/token` };
/** API tokens last 24 hours. Renewing early keeps a long send from outliving one. */
const RENEW_AFTER_MS = 20 * 3_600_000;

let cached: { jwt: string; at: number } | null = null;

export const redirectUri = () =>
  makeRedirectUri({ scheme: 'io.github.wietzesuijker.idmobile', path: 'oauth' });

/** Opens iNaturalist's own sign-in page. Returns false if the person backs out. */
export async function signIn(): Promise<boolean> {
  const request = new AuthRequest({
    clientId: CLIENT_ID, redirectUri: redirectUri(), usePKCE: true, scopes: ['write', 'login'],
  });
  const result = await request.promptAsync(ENDPOINTS);
  if (result.type !== 'success') {
    if (result.type === 'error') throw new ApiError('auth', result.error?.message ?? 'Sign-in failed');
    return false;
  }
  const { accessToken } = await exchangeCodeAsync(
    {
      clientId: CLIENT_ID, redirectUri: redirectUri(), code: result.params.code ?? '',
      extraParams: { code_verifier: request.codeVerifier ?? '' },
    },
    ENDPOINTS,
  );
  await secrets.set('access-token', accessToken);
  cached = null;
  return true;
}

export const isSignedIn = async () => (await secrets.get('access-token')) !== null;

export async function signOut() {
  cached = null;
  await secrets.remove('access-token');
}

/** The API token for writes, or null when signed out. */
export async function apiToken(): Promise<string | null> {
  if (cached && Date.now() - cached.at < RENEW_AFTER_MS) return cached.jwt;
  const access = await secrets.get('access-token');
  if (!access) return null;
  let response: Response;
  try {
    response = await fetch(`${SITE}/users/api_token`, {
      headers: { Authorization: `Bearer ${access}`, Accept: 'application/json' },
    });
  } catch (e) {
    throw new ApiError('offline', String(e));
  }
  if (!response.ok)
    throw new ApiError(response.status >= 500 ? 'busy' : 'auth', 'Could not renew the sign-in', response.status);
  const parsed = z.object({ api_token: z.string() }).safeParse(await response.json());
  if (!parsed.success) throw new ApiError('unreadable', parsed.error.message);
  cached = { jwt: parsed.data.api_token, at: Date.now() };
  return cached.jwt;
}
