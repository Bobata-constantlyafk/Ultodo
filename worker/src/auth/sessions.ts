import { hashToken, randomToken } from './crypto';

export const sessionCookieName = 'ultodo_session';

const sessionLifetimeDays = 60;
const sessionLifetimeSeconds = sessionLifetimeDays * 24 * 60 * 60;

export async function createSession(db: D1Database, userId: string, now: Date): Promise<string> {
  const token = randomToken();
  const expiresAt = new Date(now.getTime() + sessionLifetimeSeconds * 1000);

  await db
    .prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await hashToken(token), userId, now.toISOString(), expiresAt.toISOString())
    .run();

  return token;
}

export async function userIdForSession(
  db: D1Database,
  token: string,
  now: Date,
): Promise<string | null> {
  const row = await db
    .prepare('SELECT user_id FROM sessions WHERE id = ? AND expires_at > ?')
    .bind(await hashToken(token), now.toISOString())
    .first<{ user_id: string }>();

  return row?.user_id ?? null;
}

export async function revokeSession(db: D1Database, token: string): Promise<void> {
  await db.prepare('DELETE FROM sessions WHERE id = ?').bind(await hashToken(token)).run();
}

export function sessionCookie(token: string): string {
  return [
    `${sessionCookieName}=${token}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${sessionLifetimeSeconds}`,
  ].join('; ');
}

export function clearedSessionCookie(): string {
  return `${sessionCookieName}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function readSessionCookie(header: string | null): string | null {
  for (const part of header?.split(';') ?? []) {
    const [name, ...value] = part.trim().split('=');
    if (name === sessionCookieName) return value.join('=') || null;
  }
  return null;
}
