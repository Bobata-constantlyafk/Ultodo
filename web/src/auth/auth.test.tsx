// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { User } from '@ultodo/shared/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIndexedDbStore, openUltodoDb } from '../data/idb';
import { Shell } from '../Shell';
import { SignIn } from './SignIn';

const boyan: User = {
  id: 'u1',
  telegramId: '4242',
  displayName: 'Boyan',
  timezone: 'Europe/Sofia',
  theme: 'synthwave',
  colorMode: 'system',
  createdAt: '2026-12-07T08:00:00.000Z',
  updatedAt: '2026-12-07T08:00:00.000Z',
};

let databases = 0;
let store: ReturnType<typeof createIndexedDbStore>;

async function freshStore() {
  databases += 1;
  return createIndexedDbStore(await openUltodoDb(`ultodo-auth-${databases}`));
}

function renderShell() {
  render(
    <Shell store={store} theme="synthwave" mode="dark" onTheme={() => {}} onMode={() => {}} />,
  );
}

// Answers each endpoint from a table, so a test only states what it cares about.
function server(routes: Record<string, () => Response | Promise<Response>>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input);
    const route = routes[path];
    if (!route) throw new Error(`no stub for ${path}`);
    return route();
  });
}

beforeEach(async () => {
  store = await freshStore();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the session gate', () => {
  it('shows the sign-in screen when nobody is signed in', async () => {
    vi.stubGlobal(
      'fetch',
      server({
        '/auth/me': () => new Response('', { status: 401 }),
        '/auth/start': () =>
          Response.json({ nonce: 'n1', url: 'https://t.me/bot?start=n1', expiresAt: '' }),
      }),
    );

    renderShell();

    expect(await screen.findByRole('link', { name: /sign in with telegram/i })).toBeTruthy();
  });

  it('shows the app when the server confirms the session', async () => {
    vi.stubGlobal('fetch', server({ '/auth/me': () => Response.json({ user: boyan }) }));

    renderShell();

    expect(await screen.findByText(/Boyan/)).toBeTruthy();
  });

  it('keeps the cached user when the server cannot be reached', async () => {
    await store.saveUser(boyan);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );

    renderShell();

    expect(await screen.findByText(/Boyan/)).toBeTruthy();
  });

  it('signs out only because the server said so, not because the network died', async () => {
    await store.saveUser(boyan);
    vi.stubGlobal(
      'fetch',
      server({
        '/auth/me': () => new Response('', { status: 401 }),
        '/auth/start': () =>
          Response.json({ nonce: 'n1', url: 'https://t.me/bot?start=n1', expiresAt: '' }),
      }),
    );

    renderShell();

    expect(await screen.findByRole('link', { name: /sign in with telegram/i })).toBeTruthy();
  });

  it('returns to the sign-in screen after signing out', async () => {
    vi.stubGlobal(
      'fetch',
      server({
        '/auth/me': () => Response.json({ user: boyan }),
        '/auth/signout': () => Response.json({ ok: true }),
        '/auth/start': () =>
          Response.json({ nonce: 'n1', url: 'https://t.me/bot?start=n1', expiresAt: '' }),
      }),
    );
    renderShell();
    await screen.findByText(/Boyan/);

    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));

    expect(await screen.findByRole('link', { name: /sign in with telegram/i })).toBeTruthy();
  });
});

describe('the sign-in screen', () => {
  it('offers the deep link as a real link, tappable in one go', async () => {
    vi.stubGlobal(
      'fetch',
      server({
        '/auth/start': () =>
          Response.json({ nonce: 'n1', url: 'https://t.me/ultodo_bot?start=n1', expiresAt: '' }),
      }),
    );

    render(<SignIn onSignedIn={() => {}} />);

    const link = await screen.findByRole('link', { name: /sign in with telegram/i });
    expect(link.getAttribute('href')).toBe('https://t.me/ultodo_bot?start=n1');
  });

  it('waits for Telegram after the link is tapped', async () => {
    vi.stubGlobal(
      'fetch',
      server({
        '/auth/start': () =>
          Response.json({ nonce: 'n1', url: 'https://t.me/bot?start=n1', expiresAt: '' }),
        '/auth/claim': () => new Response('', { status: 202 }),
      }),
    );
    render(<SignIn onSignedIn={() => {}} />);

    fireEvent.click(await screen.findByRole('link', { name: /sign in/i }));

    expect(screen.getByText(/waiting for telegram/i)).toBeTruthy();
  });

  it('hands the user over once Telegram has answered', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const arrived = vi.fn();
    vi.stubGlobal(
      'fetch',
      server({
        '/auth/start': () =>
          Response.json({ nonce: 'n1', url: 'https://t.me/bot?start=n1', expiresAt: '' }),
        '/auth/claim': () => Response.json({ user: boyan }),
      }),
    );

    render(<SignIn onSignedIn={arrived} />);
    const link = await screen.findByRole('link', { name: /sign in/i });
    fireEvent.click(link);
    await vi.advanceTimersByTimeAsync(2500);

    await waitFor(() => expect(arrived).toHaveBeenCalledWith(boyan));
    vi.useRealTimers();
  });

  it('says so when the server is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );

    render(<SignIn onSignedIn={() => {}} />);

    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
