const api = 'https://api.telegram.org';

export interface TelegramUpdate {
  message?: {
    chat: { id: number };
    from?: { id: number; first_name?: string; username?: string };
    text?: string;
  };
}

interface BotProfile {
  username: string;
}

async function call<T>(token: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(`${api}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });

  const payload = (await response.json()) as { ok: boolean; result?: T; description?: string };
  if (!response.ok || !payload.ok || payload.result === undefined) {
    throw new Error(`Telegram ${method} failed: ${payload.description ?? response.status}`);
  }
  return payload.result;
}

// Cached per isolate: the username cannot change without the token changing.
let cachedUsername: string | null = null;

export async function botUsername(token: string): Promise<string> {
  if (cachedUsername) return cachedUsername;

  const profile = await call<BotProfile>(token, 'getMe');
  cachedUsername = profile.username;
  return cachedUsername;
}

export function forgetBotUsername(): void {
  cachedUsername = null;
}

export async function sendMessage(token: string, chatId: number, text: string): Promise<void> {
  await call(token, 'sendMessage', { chat_id: chatId, text });
}

export function startPayload(text: string | undefined): string | null {
  const match = /^\/start(?:@\w+)?\s+(\S+)$/.exec(text?.trim() ?? '');
  return match?.[1] ?? null;
}
