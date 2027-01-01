import { AuthRequest, makeRedirectUri } from 'expo-auth-session';
import { Platform } from 'react-native';
import { z } from 'zod';
import { ApiError, request } from './client';
import { secrets } from '../platform/secrets';

export const CLIENT_ID = process.env.EXPO_PUBLIC_INAT_CLIENT_ID ?? '';
const SITE = 'https://www.inaturalist.org';
/** API tokens last 24 hours. Renewing early keeps a long send from outliving one. */
const RENEW_AFTER_MS = 20 * 3_600_000;

let cached: { jwt: string; at: number } | null = null;

export const redirectUri = () =>
  makeRedirectUri({
    scheme: 'io.github.wietzesuijker.idmobile',
    // Expo leaves the folder the site is served from out of web addresses.
    path: Platform.OS === 'web' ? `${process.env.EXPO_BASE_URL ?? ''}/oauth` : 'oauth',
  });

async function ask<T extends z.ZodType>(schema: T, path: string, init: RequestInit): Promise<z.output<T>> {
  const parsed = schema.safeParse(await request(SITE + path, init));
  if (!parsed.success) throw new ApiError('unreadable', parsed.error.message);
  return parsed.data;
}

/** Opens iNaturalist's own sign-in page. Returns false if the person backs out. */
export async function signIn(): Promise<boolean> {
  const page = new AuthRequest({
    clientId: CLIENT_ID, redirectUri: redirectUri(), usePKCE: true, scopes: ['write', 'login'],
  });
  const result = await page.promptAsync({ authorizationEndpoint: `${SITE}/oauth/authorize` });
  if (result.type !== 'success') {
    if (result.type === 'error') throw new ApiError('auth', result.error?.message ?? 'Sign-in failed');
    return false;
  }
  const { access_token } = await ask(z.object({ access_token: z.string() }), '/oauth/token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: CLIENT_ID, redirect_uri: redirectUri(),
      code: result.params.code ?? '', code_verifier: page.codeVerifier ?? '',
    }).toString(),
  });
  await secrets.set('access-token', access_token);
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
  try {
    const { api_token } = await ask(z.object({ api_token: z.string() }), '/users/api_token', {
      headers: { Authorization: `Bearer ${access}`, Accept: 'application/json' },
    });
    cached = { jwt: api_token, at: Date.now() };
    return api_token;
  } catch (e) {
    // A refusal here is about the sign-in, not about the name being sent.
    if (e instanceof ApiError && e.kind === 'rejected') throw new ApiError('busy', e.message, e.status);
    throw e;
  }
}
