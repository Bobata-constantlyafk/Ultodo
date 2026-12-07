// Bindings and secrets. Nothing here has a default: a missing secret must stop the
// request loudly, not let the worker run in a half-configured state. The bot token
// verifies every sign-in, so a fallback value would be a security hole, not a
// convenience (DECISIONS #17).

export interface Env {
  DB: D1Database;
  TELEGRAM_BOT_TOKEN: string;
  SESSION_SECRET: string;
}

const requiredSecrets = ['TELEGRAM_BOT_TOKEN', 'SESSION_SECRET'] as const;
const requiredBindings = ['DB'] as const;

export class ConfigurationError extends Error {
  constructor(missing: string[]) {
    super(`Missing configuration: ${missing.join(', ')}`);
    this.name = 'ConfigurationError';
  }
}

// Workers hand the environment to the fetch handler, not to module scope, so the
// earliest honest check is the first request. It runs before any routing, and the
// message never reaches the client.
export function requireEnv(env: Partial<Env> | undefined): Env {
  const missing: string[] = [];

  for (const binding of requiredBindings) {
    if (!env?.[binding]) missing.push(binding);
  }
  for (const secret of requiredSecrets) {
    const value = env?.[secret];
    if (typeof value !== 'string' || value.trim() === '') missing.push(secret);
  }

  if (missing.length > 0) throw new ConfigurationError(missing);
  return env as Env;
}
