import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';

const migration = readFileSync(join(import.meta.dirname, '../migrations/0001_init.sql'), 'utf8');

const now = '2026-12-07T09:00:00.000Z';
let db: DatabaseSync;

function run(sql: string, ...params: Array<string | number | null>): void {
  db.prepare(sql).run(...params);
}

function seedUser(): void {
  run(
    `INSERT INTO users (id, telegram_id, display_name, timezone, theme, color_mode, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    'u1',
    '12345',
    'Boyan',
    'Europe/Sofia',
    'synthwave',
    'dark',
    now,
    now,
  );
}

function seedRegularTask(): void {
  run(
    `INSERT INTO tasks (id, user_id, kind, type, title, date, created_at, updated_at)
     VALUES (?, ?, 'regular', 'B', ?, ?, ?, ?)`,
    't1',
    'u1',
    'Pay the bill',
    '2026-12-07',
    now,
    now,
  );
}

beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec(migration);
});

describe('0001_init', () => {
  it('creates every table the sync protocol needs', () => {
    const names = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)
      .all()
      .map((row) => row.name);

    expect(names).toEqual([
      'login_tokens',
      'notes',
      'sessions',
      'subtask_ticks',
      'subtasks',
      'task_ticks',
      'tasks',
      'users',
    ]);
  });

  it('writes and reads back one row of every table', () => {
    seedUser();
    seedRegularTask();
    run(
      `INSERT INTO tasks (id, user_id, kind, type, title, placed_date, created_at, updated_at)
       VALUES ('t2', 'u1', 'carryon', 'A', 'Call the bank', '2026-12-07', ?, ?)`,
      now,
      now,
    );
    run(
      `INSERT INTO tasks (id, user_id, kind, type, title, repeat_rule, start_date, created_at, updated_at)
       VALUES ('t3', 'u1', 'daily', 'C', 'Stretch', ?, '2026-12-07', ?, ?)`,
      '{"kind":"everyDay"}',
      now,
      now,
    );
    run(
      `INSERT INTO subtasks (id, task_id, title, position, updated_at)
       VALUES ('s1', 't1', 'Find the account number', 0, ?)`,
      now,
    );
    run(`INSERT INTO task_ticks (task_id, date, updated_at) VALUES ('t3', '2026-12-07', ?)`, now);
    run(
      `INSERT INTO subtask_ticks (subtask_id, date, updated_at) VALUES ('s1', '2026-12-07', ?)`,
      now,
    );
    run(
      `INSERT INTO notes (id, user_id, name, body, updated_at) VALUES ('n1', 'u1', 'Shopping', 'milk', ?)`,
      now,
    );
    run(
      `INSERT INTO sessions (id, user_id, created_at, expires_at)
       VALUES ('sess1', 'u1', ?, '2027-01-07T09:00:00.000Z')`,
      now,
    );
    run(
      `INSERT INTO login_tokens (id, created_at, expires_at)
       VALUES ('nonce1', ?, '2026-12-07T09:10:00.000Z')`,
      now,
    );

    const counts = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM users)         AS users,
           (SELECT COUNT(*) FROM tasks)         AS tasks,
           (SELECT COUNT(*) FROM subtasks)      AS subtasks,
           (SELECT COUNT(*) FROM task_ticks)    AS task_ticks,
           (SELECT COUNT(*) FROM subtask_ticks) AS subtask_ticks,
           (SELECT COUNT(*) FROM notes)         AS notes,
           (SELECT COUNT(*) FROM sessions)      AS sessions,
           (SELECT COUNT(*) FROM login_tokens)  AS login_tokens`,
      )
      .get();

    expect(counts).toEqual({
      users: 1,
      tasks: 3,
      subtasks: 1,
      task_ticks: 1,
      subtask_ticks: 1,
      notes: 1,
      sessions: 1,
      login_tokens: 1,
    });
  });

  it('refuses a daily task that is not type C (R3.19)', () => {
    seedUser();
    expect(() =>
      run(
        `INSERT INTO tasks (id, user_id, kind, type, title, repeat_rule, start_date, created_at, updated_at)
         VALUES ('t9', 'u1', 'daily', 'A', 'Stretch', '{"kind":"everyDay"}', '2026-12-07', ?, ?)`,
        now,
        now,
      ),
    ).toThrow();
  });

  it('refuses a carry-on task with a fixed date (R3.14)', () => {
    seedUser();
    expect(() =>
      run(
        `INSERT INTO tasks (id, user_id, kind, type, title, date, placed_date, created_at, updated_at)
         VALUES ('t9', 'u1', 'carryon', 'B', 'Call the bank', '2026-12-07', '2026-12-07', ?, ?)`,
        now,
        now,
      ),
    ).toThrow();
  });

  it('refuses a daily task carrying a single done date', () => {
    seedUser();
    expect(() =>
      run(
        `INSERT INTO tasks (id, user_id, kind, type, title, repeat_rule, start_date, done_date, created_at, updated_at)
         VALUES ('t9', 'u1', 'daily', 'C', 'Stretch', '{"kind":"everyDay"}', '2026-12-07', '2026-12-07', ?, ?)`,
        now,
        now,
      ),
    ).toThrow();
  });

  it('removes the subtasks and ticks of a deleted task', () => {
    seedUser();
    seedRegularTask();
    run(
      `INSERT INTO subtasks (id, task_id, title, position, updated_at)
       VALUES ('s1', 't1', 'Find the account number', 0, ?)`,
      now,
    );
    run(`INSERT INTO task_ticks (task_id, date, updated_at) VALUES ('t1', '2026-12-07', ?)`, now);

    run(`DELETE FROM tasks WHERE id = 't1'`);

    expect(db.prepare(`SELECT COUNT(*) AS n FROM subtasks`).get()).toEqual({ n: 0 });
    expect(db.prepare(`SELECT COUNT(*) AS n FROM task_ticks`).get()).toEqual({ n: 0 });
  });
});
