// A D1Database backed by node:sqlite, so tests run the real schema with real
// constraints instead of a hand-written stub that agrees with whatever we wrote.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

type Value = string | number | null;

const migration = readFileSync(join(import.meta.dirname, '../../migrations/0001_init.sql'), 'utf8');

function statement(sqlite: DatabaseSync, sql: string, bound: Value[]) {
  return {
    bind: (...values: Value[]) => statement(sqlite, sql, values),

    first: async <T>(): Promise<T | null> =>
      (sqlite.prepare(sql).get(...bound) as T | undefined) ?? null,

    all: async <T>() => ({ results: sqlite.prepare(sql).all(...bound) as T[], success: true }),

    run: async () => {
      const result = sqlite.prepare(sql).run(...bound);
      return { success: true, meta: { changes: Number(result.changes) } };
    },
  };
}

export interface TestDatabase {
  d1: D1Database;
  sqlite: DatabaseSync;
}

export function freshDatabase(): TestDatabase {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(migration);

  const d1 = {
    prepare: (sql: string) => statement(sqlite, sql, []),
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 0, duration: 0 };
    },
  };

  // Only the surface the worker uses; the rest of D1 would be dead code here.
  return { d1: d1 as unknown as D1Database, sqlite };
}
