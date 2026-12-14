import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../env';
import app from '../index';
import { freshDatabase, type TestDatabase } from '../test-support/d1';
import { hashToken, webhookSecretFor } from './crypto';
import { forgetBotUsername } from './telegram';

const botToken = 'test-bot-token';
const sessionSecret = 'test-session-secret';

let database: TestDatabase;
let sent: string[];

function env(): Env {
  return { DB: database.d1, TELEGRAM_BOT_TOKEN: botToken, SESSION_SECRET: sessionSecret };
}

function telegramStub() {
  return vi.fn(async (url: string | URL, init?: RequestInit) => {
    const target = String(url);
    if (target.endsWith('/getMe')) {
      return Response.json({ ok: true, result: { username: 'ultodo_bot' } });
    }
    if (target.endsWith('/sendMessage')) {
      sent.push(JSON.parse(String(init?.body)).text);
      return Response.json({ ok: true, result: {} });
    }
    throw new Error(`unexpected call to ${target}`);
  });
}

beforeEach(() => {
  database = freshDatabase();
  sent = [];
  forgetBotUsername();
  vi.stubGlobal('fetch', telegramStub());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function startSignIn(): Promise<string> {
  const response = await app.request('/auth/start', { method: 'POST' }, env());
  const body = (await response.json()) as { nonce: string };
  return body.nonce;
}

async function tapInTelegram(nonce: string, telegramId = 4242): Promise<Response> {
  return app.request(
    '/telegram/webhook',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-telegram-bot-api-secret-token': await webhookSecretFor(sessionSecret),
      },
      body: JSON.stringify({
        message: {
          chat: { id: telegramId },
          from: { id: telegramId, first_name: 'Boyan' },
          text: `/start ${nonce}`,
        },
      }),
    },
    env(),
  );
}

async function claim(nonce: string, timezone?: string): Promise<Response> {
  return app.request(
    '/auth/claim',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nonce, timezone }),
    },
    env(),
  );
}

function cookieFrom(response: Response): string {
  const header = response.headers.get('set-cookie') ?? '';
  return header.split(';')[0] ?? '';
}

describe('starting a sign-in', () => {
  it('returns a deep link carrying the nonce', async () => {
    const response = await app.request('/auth/start', { method: 'POST' }, env());
    const body = (await response.json()) as { nonce: string; url: string };

    expect(response.status).toBe(200);
    expect(body.url).toBe(`https://t.me/ultodo_bot?start=${body.nonce}`);
  });

  it('stores the nonce hashed, never in the clear', async () => {
    const nonce = await startSignIn();
    const stored = database.sqlite.prepare('SELECT id FROM login_tokens').get() as { id: string };

    expect(stored.id).not.toBe(nonce);
    expect(stored.id).toBe(await hashToken(nonce));
  });

  it('asks Telegram for the bot name once, then remembers it', async () => {
    await startSignIn();
    await startSignIn();

    const calls = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/getMe'));
    expect(calls).toHaveLength(1);
  });
});

describe('the Telegram webhook', () => {
  it('ignores a caller with no secret header', async () => {
    const nonce = await startSignIn();
    const response = await app.request(
      '/telegram/webhook',
      { method: 'POST', body: JSON.stringify({ message: { text: `/start ${nonce}` } }) },
      env(),
    );

    expect(response.status).toBe(404);
  });

  it('ignores a caller with the wrong secret', async () => {
    const response = await app.request(
      '/telegram/webhook',
      {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'guessed' },
        body: JSON.stringify({ message: { text: '/start abc' } }),
      },
      env(),
    );

    expect(response.status).toBe(404);
  });

  it('creates the account from the Telegram profile', async () => {
    await tapInTelegram(await startSignIn());
    const user = database.sqlite
      .prepare('SELECT telegram_id, display_name FROM users')
      .get() as { telegram_id: string; display_name: string };

    expect(user).toEqual({ telegram_id: '4242', display_name: 'Boyan' });
  });

  it('confirms in the chat', async () => {
    await tapInTelegram(await startSignIn());

    expect(sent).toEqual(['Signed in. Go back to ULTODO.']);
  });

  it('points a bare /start back at the app', async () => {
    await app.request(
      '/telegram/webhook',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-telegram-bot-api-secret-token': await webhookSecretFor(sessionSecret),
        },
        body: JSON.stringify({
          message: { chat: { id: 1 }, from: { id: 1, first_name: 'Boyan' }, text: '/start' },
        }),
      },
      env(),
    );

    expect(sent).toEqual(['Open ULTODO and tap Sign in with Telegram.']);
  });

  it('says so when the link is already used', async () => {
    const nonce = await startSignIn();
    await tapInTelegram(nonce);
    sent = [];
    await tapInTelegram(nonce);

    expect(sent).toEqual(['That sign-in link has expired. Try again.']);
  });

  it('signs the same person in again without a second account', async () => {
    await tapInTelegram(await startSignIn());
    await tapInTelegram(await startSignIn());

    const count = database.sqlite.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
    expect(count.n).toBe(1);
  });
});

describe('claiming the sign-in', () => {
  it('waits while the user has not tapped yet', async () => {
    const response = await claim(await startSignIn());

    expect(response.status).toBe(202);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('returns a session cookie once they have', async () => {
    const nonce = await startSignIn();
    await tapInTelegram(nonce);

    const response = await claim(nonce);

    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('ultodo_session=');
  });

  it('marks the cookie HttpOnly, Secure and SameSite', async () => {
    const nonce = await startSignIn();
    await tapInTelegram(nonce);
    const header = (await claim(nonce)).headers.get('set-cookie') ?? '';

    expect(header).toContain('HttpOnly');
    expect(header).toContain('Secure');
    expect(header).toContain('SameSite=Lax');
  });

  it('stores the session hashed, so the table is not a pile of keys', async () => {
    const nonce = await startSignIn();
    await tapInTelegram(nonce);
    const token = cookieFrom(await claim(nonce)).split('=')[1] ?? '';

    const stored = database.sqlite.prepare('SELECT id FROM sessions').get() as { id: string };
    expect(stored.id).toBe(await hashToken(token));
    expect(stored.id).not.toBe(token);
  });

  it('rejects a replayed nonce', async () => {
    const nonce = await startSignIn();
    await tapInTelegram(nonce);
    await claim(nonce);

    const replay = await claim(nonce);

    expect(replay.status).toBe(409);
    expect(replay.headers.get('set-cookie')).toBeNull();
  });

  it('rejects a nonce nobody issued', async () => {
    expect((await claim('made-up')).status).toBe(409);
  });

  it('rejects an expired nonce', async () => {
    const nonce = await startSignIn();
    await tapInTelegram(nonce);
    database.sqlite
      .prepare('UPDATE login_tokens SET expires_at = ?')
      .run('2020-01-01T00:00:00.000Z');

    expect((await claim(nonce)).status).toBe(410);
  });

  it('rejects a request with no nonce at all', async () => {
    const response = await app.request(
      '/auth/claim',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
      env(),
    );

    expect(response.status).toBe(400);
  });

  it('records the timezone the browser reports', async () => {
    const nonce = await startSignIn();
    await tapInTelegram(nonce);
    await claim(nonce, 'Europe/Sofia');

    const user = database.sqlite.prepare('SELECT timezone FROM users').get() as {
      timezone: string;
    };
    expect(user.timezone).toBe('Europe/Sofia');
  });

  it('ignores a timezone it does not recognise', async () => {
    const nonce = await startSignIn();
    await tapInTelegram(nonce);
    await claim(nonce, 'Mars/Olympus_Mons');

    const user = database.sqlite.prepare('SELECT timezone FROM users').get() as {
      timezone: string;
    };
    expect(user.timezone).toBe('UTC');
  });
});

describe('an established session', () => {
  async function signIn(telegramId = 4242): Promise<string> {
    const nonce = await startSignIn();
    await tapInTelegram(nonce, telegramId);
    return cookieFrom(await claim(nonce));
  }

  it('identifies the user', async () => {
    const cookie = await signIn();
    const response = await app.request('/auth/me', { headers: { cookie } }, env());

    expect(response.status).toBe(200);
    expect((await response.json()) as { user: { displayName: string } }).toMatchObject({
      user: { displayName: 'Boyan', telegramId: '4242' },
    });
  });

  it('refuses a request with no cookie', async () => {
    expect((await app.request('/auth/me', {}, env())).status).toBe(401);
  });

  it('refuses a made-up cookie', async () => {
    const response = await app.request(
      '/auth/me',
      { headers: { cookie: 'ultodo_session=not-a-real-token' } },
      env(),
    );

    expect(response.status).toBe(401);
  });

  it('refuses an expired session', async () => {
    const cookie = await signIn();
    database.sqlite.prepare('UPDATE sessions SET expires_at = ?').run('2020-01-01T00:00:00.000Z');

    expect((await app.request('/auth/me', { headers: { cookie } }, env())).status).toBe(401);
  });

  // One account, two devices (R10.5 is one person, not one device).
  it('lives alongside a second sign-in on another device', async () => {
    const phone = await signIn();
    const laptop = await signIn();

    expect(phone).not.toBe(laptop);
    for (const cookie of [phone, laptop]) {
      expect((await app.request('/auth/me', { headers: { cookie } }, env())).status).toBe(200);
    }

    const users = database.sqlite.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
    expect(users.n).toBe(1);
  });

  it('ends on sign-out, leaving the other device alone', async () => {
    const phone = await signIn();
    const laptop = await signIn();

    await app.request('/auth/signout', { method: 'POST', headers: { cookie: phone } }, env());

    expect((await app.request('/auth/me', { headers: { cookie: phone } }, env())).status).toBe(401);
    expect((await app.request('/auth/me', { headers: { cookie: laptop } }, env())).status).toBe(
      200,
    );
  });

  it('clears the cookie on sign-out', async () => {
    const cookie = await signIn();
    const response = await app.request(
      '/auth/signout',
      { method: 'POST', headers: { cookie } },
      env(),
    );

    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});
