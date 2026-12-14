-- ULTODO initial schema. D1 / SQLite.
-- Dates are YYYY-MM-DD text (R2.7); timestamps are ISO-8601 UTC text.
-- Shape is validated at the edge by toISODate, not by CHECK constraints here.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id           TEXT PRIMARY KEY,
  telegram_id  TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  timezone     TEXT NOT NULL,
  theme        TEXT NOT NULL DEFAULT 'synthwave' CHECK (theme IN ('synthwave', 'chrome')),
  color_mode   TEXT NOT NULL DEFAULT 'system' CHECK (color_mode IN ('light', 'dark', 'system')),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  sync_seq     INTEGER NOT NULL DEFAULT 0
);

-- One row per task, whatever its kind. A daily task is one row plus a rule,
-- never a row per day; a carry-on task stores where it was placed and the day it
-- was completed, never a "current" date.
CREATE TABLE tasks (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('regular', 'carryon', 'daily')),
  type        TEXT NOT NULL CHECK (type IN ('A', 'B', 'C')),
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  date        TEXT,
  placed_date TEXT,
  done_date   TEXT,
  repeat_rule TEXT,
  start_date  TEXT,
  end_date    TEXT,
  created_at  TEXT NOT NULL,
  server_seq  INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL,
  deleted_at  TEXT,

  CHECK (kind <> 'daily' OR type = 'C'),
  CHECK (kind <> 'regular' OR (date IS NOT NULL AND placed_date IS NULL AND repeat_rule IS NULL)),
  CHECK (kind <> 'carryon' OR (placed_date IS NOT NULL AND date IS NULL AND repeat_rule IS NULL)),
  CHECK (kind <> 'daily' OR (repeat_rule IS NOT NULL AND start_date IS NOT NULL
         AND date IS NULL AND placed_date IS NULL AND done_date IS NULL))
);

CREATE INDEX tasks_by_user_date ON tasks (user_id, date);
CREATE INDEX tasks_by_user_kind ON tasks (user_id, kind);
CREATE INDEX tasks_by_user_seq ON tasks (user_id, server_seq);

CREATE TABLE subtasks (
  id               TEXT PRIMARY KEY,
  task_id          TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  position         INTEGER NOT NULL,
  done_date        TEXT,
  ticked_by_parent INTEGER NOT NULL DEFAULT 0 CHECK (ticked_by_parent IN (0, 1)),
  server_seq       INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL,
  deleted_at       TEXT
);

CREATE INDEX subtasks_by_task ON subtasks (task_id, position);
CREATE INDEX subtasks_by_seq ON subtasks (server_seq);

-- One row per daily occurrence that was ticked. Absence means not done;
-- unticking soft-deletes so the change reaches other devices.
CREATE TABLE task_ticks (
  task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  server_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  PRIMARY KEY (task_id, date)
);

CREATE TABLE subtask_ticks (
  subtask_id       TEXT NOT NULL REFERENCES subtasks(id) ON DELETE CASCADE,
  date             TEXT NOT NULL,
  ticked_by_parent INTEGER NOT NULL DEFAULT 0 CHECK (ticked_by_parent IN (0, 1)),
  server_seq       INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL,
  deleted_at       TEXT,
  PRIMARY KEY (subtask_id, date)
);

CREATE TABLE notes (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  server_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE INDEX notes_by_user_seq ON notes (user_id, server_seq);

-- Auth rows are the server's own, not synced, so they carry expiry instead of
-- updated_at and deleted_at.
CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX sessions_by_user ON sessions (user_id);

-- The nonce in the bot's deep link. telegram_id is filled when the bot confirms
-- who tapped it (R10.4, R13.6).
CREATE TABLE login_tokens (
  id          TEXT PRIMARY KEY,
  telegram_id TEXT,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  consumed_at TEXT
);
