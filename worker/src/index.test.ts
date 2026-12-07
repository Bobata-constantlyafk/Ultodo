import { describe, expect, it, vi } from 'vitest';
import { ConfigurationError, requireEnv } from './env';
import type { Env } from './env';
import app from './index';

// Just enough D1 for the health route. The real binding arrives from wrangler.
function stubDb(onQuery: () => unknown = () => ({ 1: 1 })): D1Database {
  return {
    prepare: () => ({ first: async () => onQuery() }),
  } as unknown as D1Database;
}

function env(overrides: Partial<Env> = {}): Env {
  return {
    DB: stubDb(),
    TELEGRAM_BOT_TOKEN: 'test-token',
    SESSION_SECRET: 'test-secret',
    ...overrides,
  };
}

describe('requireEnv', () => {
  it('returns the environment when everything is present', () => {
    expect(() => requireEnv(env())).not.toThrow();
  });

  it('throws when the bot token is missing', () => {
    expect(() => requireEnv({ DB: stubDb(), SESSION_SECRET: 'x' })).toThrow(ConfigurationError);
  });

  it('throws when the database binding is missing', () => {
    expect(() =>
      requireEnv({ TELEGRAM_BOT_TOKEN: 'x', SESSION_SECRET: 'y' }),
    ).toThrow(ConfigurationError);
  });

  it('treats a blank secret as missing, never as a value', () => {
    expect(() => requireEnv(env({ TELEGRAM_BOT_TOKEN: '   ' }))).toThrow(ConfigurationError);
  });

  it('names every missing piece at once', () => {
    expect(() => requireEnv({})).toThrow(/DB.*TELEGRAM_BOT_TOKEN.*SESSION_SECRET/);
  });

  it('throws on an undefined environment rather than inventing one', () => {
    expect(() => requireEnv(undefined)).toThrow(ConfigurationError);
  });
});

describe('the health route', () => {
  it('reports ok when D1 answers', async () => {
    const response = await app.request('/health', {}, env());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('fails with a generic body when D1 does not answer', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = env({
      DB: stubDb(() => {
        throw new Error('D1_ERROR: no such table: secret_internals');
      }),
    });

    const response = await app.request('/health', {}, broken);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal error' });
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});

describe('a missing secret', () => {
  it('fails every request with 503, before any route runs', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await app.request('/health', {}, { DB: stubDb() });

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'server misconfigured' });
    logged.mockRestore();
  });

  it('never names the missing secret to the client', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await app.request('/health', {}, { DB: stubDb() });
    const body = await response.text();

    expect(body).not.toContain('TELEGRAM_BOT_TOKEN');
    expect(body).not.toContain('SESSION_SECRET');
    logged.mockRestore();
  });

  it('still logs the real reason on the server', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await app.request('/health', {}, { DB: stubDb() });

    expect(String(logged.mock.calls[0]?.[0])).toContain('TELEGRAM_BOT_TOKEN');
    logged.mockRestore();
  });
});

describe('an unknown route', () => {
  it('is a plain 404', async () => {
    const response = await app.request('/nope', {}, env());

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not found' });
  });
});

describe('a thrown error', () => {
  it('never leaks its message or stack', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = env({
      DB: stubDb(() => {
        throw new Error('postgres://user:hunter2@internal-host/db');
      }),
    });

    const body = await (await app.request('/health', {}, broken)).text();

    expect(body).not.toContain('hunter2');
    expect(body).not.toContain('internal-host');
    expect(body).toBe('{"error":"internal error"}');
    logged.mockRestore();
  });
});
