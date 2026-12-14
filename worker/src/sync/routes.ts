import { Hono } from 'hono';
import { emptyChangeSet } from '@ultodo/shared/sync';
import type { ChangeSet, RejectedChange } from '@ultodo/shared/sync';
import type { Note, Subtask, SubtaskTick, Task, Tick } from '@ultodo/shared/types';
import { readSessionCookie, userIdForSession } from '../auth/sessions';
import type { Env } from '../env';
import {
  noteFromRow,
  noteIsWellFormed,
  subtaskFromRow,
  subtaskIsWellFormed,
  subtaskTickFromRow,
  taskFromRow,
  taskIsWellFormed,
  tickFromRow,
  tickId,
  type NoteRow,
  type SubtaskRow,
  type SubtaskTickRow,
  type TaskRow,
  type TickRow,
} from './records';

type SyncApp = Hono<{ Bindings: Env; Variables: { userId: string } }>;

async function ownerOfTask(db: D1Database, taskId: string): Promise<string | null> {
  const row = await db
    .prepare('SELECT user_id FROM tasks WHERE id = ?')
    .bind(taskId)
    .first<{ user_id: string }>();
  return row?.user_id ?? null;
}

async function ownerOfSubtask(db: D1Database, subtaskId: string): Promise<string | null> {
  const row = await db
    .prepare(
      'SELECT t.user_id FROM subtasks s JOIN tasks t ON t.id = s.task_id WHERE s.id = ?',
    )
    .bind(subtaskId)
    .first<{ user_id: string }>();
  return row?.user_id ?? null;
}

// The cursor is the account's own write counter, not a clock. A device that was
// offline writes rows stamped in the past; a clock cursor would skip them forever.
async function sequenceOf(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare('SELECT sync_seq FROM users WHERE id = ?')
    .bind(userId)
    .first<{ sync_seq: number }>();
  return row?.sync_seq ?? 0;
}

async function nextSequence(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare('UPDATE users SET sync_seq = sync_seq + 1 WHERE id = ? RETURNING sync_seq')
    .bind(userId)
    .first<{ sync_seq: number }>();
  return row?.sync_seq ?? 0;
}

// Opaque to the client: it round-trips the string and never does arithmetic on it.
function readCursor(since: unknown): number {
  const parsed = Number(since);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function syncRoutes(): SyncApp {
  const sync: SyncApp = new Hono<{ Bindings: Env; Variables: { userId: string } }>();

  sync.use('/sync/*', async (context, next) => {
    const token = readSessionCookie(context.req.header('cookie') ?? null);
    const userId = token ? await userIdForSession(context.env.DB, token, new Date()) : null;
    if (!userId) return context.json({ error: 'signed out' }, 401);

    context.set('userId', userId);
    await next();
    return undefined;
  });

  // Everything changed since the client's cursor, and never another account's row.
  sync.post('/sync/pull', async (context) => {
    const body = await context.req.json<{ since?: unknown }>();
    const userId = context.get('userId');
    const db = context.env.DB;
    const cursor = await sequenceOf(db, userId);
    const window = [userId, readCursor(body.since), cursor];

    const [tasks, subtasks, ticks, subtaskTicks, notes] = await Promise.all([
      db
        .prepare(
          'SELECT * FROM tasks WHERE user_id = ? AND server_seq > ? AND server_seq <= ? ORDER BY server_seq',
        )
        .bind(...window)
        .all<TaskRow>(),
      db
        .prepare(
          `SELECT s.* FROM subtasks s JOIN tasks t ON t.id = s.task_id
           WHERE t.user_id = ? AND s.server_seq > ? AND s.server_seq <= ? ORDER BY s.server_seq`,
        )
        .bind(...window)
        .all<SubtaskRow>(),
      db
        .prepare(
          `SELECT k.* FROM task_ticks k JOIN tasks t ON t.id = k.task_id
           WHERE t.user_id = ? AND k.server_seq > ? AND k.server_seq <= ? ORDER BY k.server_seq`,
        )
        .bind(...window)
        .all<TickRow>(),
      db
        .prepare(
          `SELECT k.* FROM subtask_ticks k
           JOIN subtasks s ON s.id = k.subtask_id JOIN tasks t ON t.id = s.task_id
           WHERE t.user_id = ? AND k.server_seq > ? AND k.server_seq <= ? ORDER BY k.server_seq`,
        )
        .bind(...window)
        .all<SubtaskTickRow>(),
      db
        .prepare(
          'SELECT * FROM notes WHERE user_id = ? AND server_seq > ? AND server_seq <= ? ORDER BY server_seq',
        )
        .bind(...window)
        .all<NoteRow>(),
    ]);

    const changes: ChangeSet = {
      tasks: tasks.results.map(taskFromRow),
      subtasks: subtasks.results.map(subtaskFromRow),
      ticks: ticks.results.map(tickFromRow),
      subtaskTicks: subtaskTicks.results.map(subtaskTickFromRow),
      notes: notes.results.map(noteFromRow),
    };

    return context.json({ changes, cursor: String(cursor) });
  });

  sync.post('/sync/push', async (context) => {
    const body = await context.req.json<{ changes?: Partial<ChangeSet> }>();
    const changes = { ...emptyChangeSet(), ...body.changes };
    const userId = context.get('userId');
    const db = context.env.DB;
    const seq = await nextSequence(db, userId);

    const applied: string[] = [];
    const rejected: RejectedChange[] = [];

    const record = (id: string, reason: RejectedChange['reason'] | null) => {
      if (reason) rejected.push({ id, reason });
      else applied.push(id);
    };

    for (const task of changes.tasks) record(task.id, await pushTask(db, userId, task, seq));
    for (const subtask of changes.subtasks) {
      record(subtask.id, await pushSubtask(db, userId, subtask, seq));
    }
    for (const tick of changes.ticks) {
      record(tickId(tick.taskId, tick.date), await pushTick(db, userId, tick, seq));
    }
    for (const tick of changes.subtaskTicks) {
      record(tickId(tick.subtaskId, tick.date), await pushSubtaskTick(db, userId, tick, seq));
    }
    for (const note of changes.notes) record(note.id, await pushNote(db, userId, note, seq));

    return context.json({ applied, rejected });
  });

  return sync;
}

type Rejection = RejectedChange['reason'] | null;

// changes === 0 means the stored row is newer, so the write loses by design.
function outcome(changed: number): Rejection {
  return changed === 1 ? null : 'stale';
}

async function pushTask(
  db: D1Database,
  userId: string,
  task: Task,
  seq: number,
): Promise<Rejection> {
  if (!taskIsWellFormed(task)) return 'invalid';

  const owner = await ownerOfTask(db, task.id);
  if (owner !== null && owner !== userId) return 'forbidden';

  const daily = task.kind === 'daily';
  const carryOn = task.kind === 'carryon';

  try {
    // user_id is the session's, never the payload's, so a push cannot change hands.
    const result = await db
      .prepare(
        `INSERT INTO tasks (id, user_id, kind, type, title, description, date, placed_date,
                            done_date, repeat_rule, start_date, end_date, created_at,
                            updated_at, deleted_at, server_seq)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT (id) DO UPDATE SET
           kind = excluded.kind, type = excluded.type, title = excluded.title,
           description = excluded.description, date = excluded.date,
           placed_date = excluded.placed_date, done_date = excluded.done_date,
           repeat_rule = excluded.repeat_rule, start_date = excluded.start_date,
           end_date = excluded.end_date, updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at, server_seq = excluded.server_seq
         WHERE excluded.updated_at > tasks.updated_at AND tasks.user_id = ?`,
      )
      .bind(
        task.id,
        userId,
        task.kind,
        task.type,
        task.title,
        task.description,
        task.kind === 'regular' ? task.date : null,
        carryOn ? task.placedDate : null,
        daily ? null : task.doneDate,
        daily ? JSON.stringify(task.repeat) : null,
        daily ? task.startDate : null,
        daily ? task.endDate : null,
        task.createdAt,
        task.updatedAt,
        task.deletedAt,
        seq,
        userId,
      )
      .run();

    return outcome(result.meta.changes);
  } catch {
    return 'invalid';
  }
}

async function pushSubtask(
  db: D1Database,
  userId: string,
  subtask: Subtask,
  seq: number,
): Promise<Rejection> {
  if (!subtaskIsWellFormed(subtask)) return 'invalid';

  const parentOwner = await ownerOfTask(db, subtask.taskId);
  if (parentOwner === null) return 'invalid';
  if (parentOwner !== userId) return 'forbidden';

  const existingOwner = await ownerOfSubtask(db, subtask.id);
  if (existingOwner !== null && existingOwner !== userId) return 'forbidden';

  try {
    const result = await db
      .prepare(
        `INSERT INTO subtasks (id, task_id, title, position, done_date, ticked_by_parent,
                               updated_at, deleted_at, server_seq)
         VALUES (?,?,?,?,?,?,?,?,?)
         ON CONFLICT (id) DO UPDATE SET
           task_id = excluded.task_id, title = excluded.title, position = excluded.position,
           done_date = excluded.done_date, ticked_by_parent = excluded.ticked_by_parent,
           updated_at = excluded.updated_at, deleted_at = excluded.deleted_at,
           server_seq = excluded.server_seq
         WHERE excluded.updated_at > subtasks.updated_at`,
      )
      .bind(
        subtask.id,
        subtask.taskId,
        subtask.title,
        subtask.position,
        subtask.doneDate,
        subtask.tickedByParent ? 1 : 0,
        subtask.updatedAt,
        subtask.deletedAt,
        seq,
      )
      .run();

    return outcome(result.meta.changes);
  } catch {
    return 'invalid';
  }
}

async function pushTick(
  db: D1Database,
  userId: string,
  tick: Tick,
  seq: number,
): Promise<Rejection> {
  const owner = await ownerOfTask(db, tick.taskId);
  if (owner === null) return 'invalid';
  if (owner !== userId) return 'forbidden';

  try {
    const result = await db
      .prepare(
        `INSERT INTO task_ticks (task_id, date, updated_at, deleted_at, server_seq)
         VALUES (?,?,?,?,?)
         ON CONFLICT (task_id, date) DO UPDATE SET
           updated_at = excluded.updated_at, deleted_at = excluded.deleted_at,
           server_seq = excluded.server_seq
         WHERE excluded.updated_at > task_ticks.updated_at`,
      )
      .bind(tick.taskId, tick.date, tick.updatedAt, tick.deletedAt, seq)
      .run();

    return outcome(result.meta.changes);
  } catch {
    return 'invalid';
  }
}

async function pushSubtaskTick(
  db: D1Database,
  userId: string,
  tick: SubtaskTick,
  seq: number,
): Promise<Rejection> {
  const owner = await ownerOfSubtask(db, tick.subtaskId);
  if (owner === null) return 'invalid';
  if (owner !== userId) return 'forbidden';

  try {
    const result = await db
      .prepare(
        `INSERT INTO subtask_ticks (subtask_id, date, ticked_by_parent, updated_at,
                                    deleted_at, server_seq)
         VALUES (?,?,?,?,?,?)
         ON CONFLICT (subtask_id, date) DO UPDATE SET
           ticked_by_parent = excluded.ticked_by_parent, updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at, server_seq = excluded.server_seq
         WHERE excluded.updated_at > subtask_ticks.updated_at`,
      )
      .bind(
        tick.subtaskId,
        tick.date,
        tick.tickedByParent ? 1 : 0,
        tick.updatedAt,
        tick.deletedAt,
        seq,
      )
      .run();

    return outcome(result.meta.changes);
  } catch {
    return 'invalid';
  }
}

async function pushNote(
  db: D1Database,
  userId: string,
  note: Note,
  seq: number,
): Promise<Rejection> {
  if (!noteIsWellFormed(note)) return 'invalid';

  const existing = await db
    .prepare('SELECT user_id FROM notes WHERE id = ?')
    .bind(note.id)
    .first<{ user_id: string }>();
  if (existing && existing.user_id !== userId) return 'forbidden';

  try {
    const result = await db
      .prepare(
        `INSERT INTO notes (id, user_id, name, body, updated_at, deleted_at, server_seq)
         VALUES (?,?,?,?,?,?,?)
         ON CONFLICT (id) DO UPDATE SET
           name = excluded.name, body = excluded.body, updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at, server_seq = excluded.server_seq
         WHERE excluded.updated_at > notes.updated_at AND notes.user_id = ?`,
      )
      .bind(note.id, userId, note.name, note.body, note.updatedAt, note.deletedAt, seq, userId)
      .run();

    return outcome(result.meta.changes);
  } catch {
    return 'invalid';
  }
}
