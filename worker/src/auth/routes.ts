import { Hono } from 'hono';
import type { Env } from '../env';
import { hashToken, randomToken, timingSafeEqual, webhookSecretFor } from './crypto';
import {
  clearedSessionCookie,
  createSession,
  readSessionCookie,
  revokeSession,
  sessionCookie,
  userIdForSession,
} from './sessions';
import { botUsername, sendMessage, startPayload, type TelegramUpdate } from './telegram';

const nonceLifetimeMinutes = 10;

interface LoginTokenRow {
  telegram_id: string | null;
  consumed_at: string | null;
  expires_at: string;
}

interface UserRow {
  id: string;
  telegram_id: string;
  display_name: string;
  timezone: string;
  theme: string;
  color_mode: string;
  created_at: string;
  updated_at: string;
}

function isKnownTimezone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || zone === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function authRoutes() {
  const auth = new Hono<{ Bindings: Env }>();

  // Hands back a one-time deep link. The nonce is stored hashed and expires.
  auth.post('/auth/start', async (context) => {
    const nonce = randomToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + nonceLifetimeMinutes * 60 * 1000);

    await context.env.DB.prepare(
      'INSERT INTO login_tokens (id, created_at, expires_at) VALUES (?, ?, ?)',
    )
      .bind(await hashToken(nonce), now.toISOString(), expiresAt.toISOString())
      .run();

    const username = await botUsername(context.env.TELEGRAM_BOT_TOKEN);
    return context.json({
      nonce,
      url: `https://t.me/${username}?start=${nonce}`,
      expiresAt: expiresAt.toISOString(),
    });
  });

  // Telegram calls this. The header proves it is Telegram and not anyone else.
  auth.post('/telegram/webhook', async (context) => {
    const expected = await webhookSecretFor(context.env.SESSION_SECRET);
    const offered = context.req.header('x-telegram-bot-api-secret-token') ?? '';
    if (!timingSafeEqual(offered, expected)) return context.json({ error: 'not found' }, 404);

    const update = await context.req.json<TelegramUpdate>();
    const message = update.message;
    const sender = message?.from;
    if (!message || !sender) return context.json({ ok: true });

    const nonce = startPayload(message.text);
    if (!nonce) {
      await sendMessage(
        context.env.TELEGRAM_BOT_TOKEN,
        message.chat.id,
        'Open ULTODO and tap Sign in with Telegram.',
      );
      return context.json({ ok: true });
    }

    const now = new Date().toISOString();
    const telegramId = String(sender.id);

    // The account is created here, where Telegram's own details are in hand.
    await context.env.DB.prepare(
      `INSERT INTO users (id, telegram_id, display_name, timezone, created_at, updated_at)
       VALUES (?, ?, ?, 'UTC', ?, ?)
       ON CONFLICT (telegram_id) DO UPDATE SET display_name = excluded.display_name,
                                               updated_at = excluded.updated_at`,
    )
      .bind(crypto.randomUUID(), telegramId, sender.first_name ?? 'You', now, now)
      .run();

    const matched = await context.env.DB.prepare(
      `UPDATE login_tokens SET telegram_id = ?
       WHERE id = ? AND consumed_at IS NULL AND telegram_id IS NULL AND expires_at > ?`,
    )
      .bind(telegramId, await hashToken(nonce), now)
      .run();

    const claimed = matched.meta.changes === 1;
    await sendMessage(
      context.env.TELEGRAM_BOT_TOKEN,
      message.chat.id,
      claimed ? 'Signed in. Go back to ULTODO.' : 'That sign-in link has expired. Try again.',
    );
    return context.json({ ok: true });
  });

  // The app polls this until the user has tapped through Telegram.
  auth.post('/auth/claim', async (context) => {
    const body = await context.req.json<{ nonce?: unknown; timezone?: unknown }>();
    if (typeof body.nonce !== 'string') return context.json({ error: 'nonce required' }, 400);

    const hashed = await hashToken(body.nonce);
    const now = new Date();
    const token = await context.env.DB.prepare(
      'SELECT telegram_id, consumed_at, expires_at FROM login_tokens WHERE id = ?',
    )
      .bind(hashed)
      .first<LoginTokenRow>();

    if (!token || token.consumed_at !== null) return context.json({ error: 'invalid' }, 409);
    if (token.expires_at <= now.toISOString()) return context.json({ error: 'expired' }, 410);
    if (token.telegram_id === null) return context.json({ status: 'pending' }, 202);

    // Consuming is the replay guard: whoever flips this row first wins, once.
    const consumed = await context.env.DB.prepare(
      'UPDATE login_tokens SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL',
    )
      .bind(now.toISOString(), hashed)
      .run();
    if (consumed.meta.changes !== 1) return context.json({ error: 'invalid' }, 409);

    if (isKnownTimezone(body.timezone)) {
      await context.env.DB.prepare(
        'UPDATE users SET timezone = ?, updated_at = ? WHERE telegram_id = ?',
      )
        .bind(body.timezone, now.toISOString(), token.telegram_id)
        .run();
    }

    const user = await context.env.DB.prepare('SELECT * FROM users WHERE telegram_id = ?')
      .bind(token.telegram_id)
      .first<UserRow>();
    if (!user) return context.json({ error: 'invalid' }, 409);

    const session = await createSession(context.env.DB, user.id, now);
    context.header('set-cookie', sessionCookie(session));
    return context.json({ user: toClientUser(user) });
  });

  auth.get('/auth/me', async (context) => {
    const token = readSessionCookie(context.req.header('cookie') ?? null);
    if (!token) return context.json({ error: 'signed out' }, 401);

    const userId = await userIdForSession(context.env.DB, token, new Date());
    if (!userId) return context.json({ error: 'signed out' }, 401);

    const user = await context.env.DB.prepare('SELECT * FROM users WHERE id = ?')
      .bind(userId)
      .first<UserRow>();
    if (!user) return context.json({ error: 'signed out' }, 401);

    return context.json({ user: toClientUser(user) });
  });

  auth.post('/auth/signout', async (context) => {
    const token = readSessionCookie(context.req.header('cookie') ?? null);
    if (token) await revokeSession(context.env.DB, token);

    context.header('set-cookie', clearedSessionCookie());
    return context.json({ ok: true });
  });

  return auth;
}

function toClientUser(row: UserRow) {
  return {
    id: row.id,
    telegramId: row.telegram_id,
    displayName: row.display_name,
    timezone: row.timezone,
    theme: row.theme,
    colorMode: row.color_mode,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
