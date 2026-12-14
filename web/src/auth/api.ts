// The worker is same-origin, so these are plain relative calls and the session
// cookie rides along without any CORS or credentials dance.

import type { User } from '@ultodo/shared/types';

export interface SignInStart {
  nonce: string;
  url: string;
  expiresAt: string;
}

export type ClaimResult =
  | { state: 'waiting' }
  | { state: 'signed-in'; user: User }
  | { state: 'expired' };

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function startSignIn(): Promise<SignInStart> {
  const response = await postJson('/auth/start', {});
  if (!response.ok) throw new Error('Could not start sign-in');
  return (await response.json()) as SignInStart;
}

export async function claimSignIn(nonce: string): Promise<ClaimResult> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const response = await postJson('/auth/claim', { nonce, timezone });

  if (response.status === 202) return { state: 'waiting' };
  if (!response.ok) return { state: 'expired' };

  const { user } = (await response.json()) as { user: User };
  return { state: 'signed-in', user };
}

export async function currentUser(): Promise<User | null> {
  const response = await fetch('/auth/me');
  if (!response.ok) return null;

  const { user } = (await response.json()) as { user: User };
  return user;
}

export async function signOut(): Promise<void> {
  await postJson('/auth/signout', {});
}
