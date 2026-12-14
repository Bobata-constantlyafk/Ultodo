import { emptyChangeSet } from '@ultodo/shared/sync';
import type { ChangeSet } from '@ultodo/shared/sync';
import { toISODate } from '@ultodo/shared/types';
import type { Note, RegularTask, Subtask, SubtaskTick, Tick } from '@ultodo/shared/types';
import { beforeEach, describe, expect, it } from 'vitest';
import { createSession, sessionCookieName } from '../auth/sessions';
import type { Env } from '../env';
import app from '../index';
import { freshDatabase, type TestDatabase } from '../test-support/d1';

const d = toISODate;
const early = '2026-12-07T08:00:00.000Z';
const late = '2026-12-07T09:00:00.000Z';

let database: TestDatabase;

function env(): Env {
  return { DB: database.d1, TELEGRAM_BOT_TOKEN: 'token', SESSION_SECRET: 'secret' };
}

async function signedInUser(id: string, telegramId: string): Promise<string> {
  database.sqlite
    .prepare(
      `INSERT INTO users (id, telegram_id, display_name, timezone, created_at, updated_at)
       VALUES (?, ?, ?, 'Europe/Sofia', ?, ?)`,
    )
    .run(id, telegramId, id, early, early);

  const token = await createSession(database.d1, id, new Date());
  return `${sessionCookieName}=${token}`;
}

function task(overrides: Partial<RegularTask> = {}): RegularTask {
  return {
    kind: 'regular',
    id: 'task-1',
    userId: 'alice',
    title: 'Pay the bill',
    description: '',
    type: 'B',
    date: d('2026-12-07'),
    doneDate: null,
    createdAt: early,
    updatedAt: early,
    deletedAt: null,
    ...overrides,
  };
}

function push(cookie: string, changes: Partial<ChangeSet>) {
  return app.request(
    '/sync/push',
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ changes: { ...emptyChangeSet(), ...changes } }),
    },
    env(),
  );
}

function pull(cookie: string, since: string | null = null) {
  return app.request(
    '/sync/pull',
    {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ since }),
    },
    env(),
  );
}

async function pulled(cookie: string, since: string | null = null) {
  return (await (await pull(cookie, since)).json()) as { changes: ChangeSet; cursor: string };
}

async function pushResult(cookie: string, changes: Partial<ChangeSet>) {
  return (await (await push(cookie, changes)).json()) as {
    applied: string[];
    rejected: Array<{ id: string; reason: string }>;
  };
}

beforeEach(() => {
  database = freshDatabase();
});

describe('without a session', () => {
  it('refuses a pull', async () => {
    expect((await pull('')).status).toBe(401);
  });

  it('refuses a push', async () => {
    expect((await push('', { tasks: [task()] })).status).toBe(401);
  });

  it('refuses a made-up cookie', async () => {
    expect((await pull(`${sessionCookieName}=invented`)).status).toBe(401);
  });
});

describe('pull', () => {
  it('is empty for a new account', async () => {
    const cookie = await signedInUser('alice', '1');
    const { changes } = await pulled(cookie);

    expect(changes).toEqual(emptyChangeSet());
  });

  it('returns what was pushed', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task()] });

    const { changes } = await pulled(cookie);
    expect(changes.tasks).toHaveLength(1);
    expect(changes.tasks[0]).toMatchObject({ id: 'task-1', kind: 'regular', date: '2026-12-07' });
  });

  it('hands back a cursor that excludes what was already seen', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task()] });

    const first = await pulled(cookie);
    const second = await pulled(cookie, first.cursor);

    expect(second.changes.tasks).toEqual([]);
  });

  it('returns a later edit after the cursor', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task()] });
    const first = await pulled(cookie);

    await push(cookie, { tasks: [task({ title: 'Pay it twice', updatedAt: late })] });
    const second = await pulled(cookie, first.cursor);

    expect(second.changes.tasks[0]?.title).toBe('Pay it twice');
  });

  it('carries a daily task back with its repeat rule intact', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, {
      tasks: [
        {
          kind: 'daily',
          id: 'daily-1',
          userId: 'alice',
          title: 'Stretch',
          description: '',
          type: 'C',
          repeat: { kind: 'weekdays', days: [1, 4] },
          startDate: d('2026-12-01'),
          endDate: null,
          createdAt: early,
          updatedAt: early,
          deletedAt: null,
        },
      ],
    });

    const { changes } = await pulled(cookie);
    expect(changes.tasks[0]).toMatchObject({
      kind: 'daily',
      repeat: { kind: 'weekdays', days: [1, 4] },
    });
  });

  it('carries a soft delete, so the deletion reaches the other device', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task()] });
    await push(cookie, { tasks: [task({ deletedAt: late, updatedAt: late })] });

    const { changes } = await pulled(cookie);
    expect(changes.tasks[0]?.deletedAt).toBe(late);
  });
});

describe('push', () => {
  it('reports what it applied', async () => {
    const cookie = await signedInUser('alice', '1');

    expect(await pushResult(cookie, { tasks: [task()] })).toEqual({
      applied: ['task-1'],
      rejected: [],
    });
  });

  it('keeps the newer of two writes', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task({ title: 'newer', updatedAt: late })] });

    const result = await pushResult(cookie, { tasks: [task({ title: 'older', updatedAt: early })] });

    expect(result.rejected).toEqual([{ id: 'task-1', reason: 'stale' }]);
    const { changes } = await pulled(cookie);
    expect(changes.tasks[0]?.title).toBe('newer');
  });

  it('rejects a task with no title', async () => {
    const cookie = await signedInUser('alice', '1');

    const result = await pushResult(cookie, { tasks: [task({ title: '   ' })] });
    expect(result.rejected).toEqual([{ id: 'task-1', reason: 'invalid' }]);
  });

  it('rejects a date that is not a real day', async () => {
    const cookie = await signedInUser('alice', '1');

    const result = await pushResult(cookie, {
      tasks: [task({ date: '2026-02-31' as RegularTask['date'] })],
    });
    expect(result.rejected).toEqual([{ id: 'task-1', reason: 'invalid' }]);
  });

  it('lets the database refuse a daily task that is not type C', async () => {
    const cookie = await signedInUser('alice', '1');

    const result = await pushResult(cookie, {
      tasks: [
        {
          kind: 'daily',
          id: 'daily-1',
          userId: 'alice',
          title: 'Stretch',
          description: '',
          type: 'A',
          repeat: { kind: 'everyDay' },
          startDate: d('2026-12-01'),
          endDate: null,
          createdAt: early,
          updatedAt: early,
          deletedAt: null,
        } as never,
      ],
    });

    expect(result.rejected).toEqual([{ id: 'daily-1', reason: 'invalid' }]);
  });

  it('stores a subtask under its parent', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task()] });

    const subtask: Subtask = {
      id: 'sub-1',
      taskId: 'task-1',
      title: 'Find the number',
      position: 0,
      doneDate: null,
      tickedByParent: true,
      updatedAt: early,
      deletedAt: null,
    };
    await push(cookie, { subtasks: [subtask] });

    const { changes } = await pulled(cookie);
    expect(changes.subtasks[0]).toMatchObject({ id: 'sub-1', tickedByParent: true });
  });

  it('rejects a subtask with no parent', async () => {
    const cookie = await signedInUser('alice', '1');
    const orphan: Subtask = {
      id: 'sub-1',
      taskId: 'ghost',
      title: 'Nowhere',
      position: 0,
      doneDate: null,
      tickedByParent: false,
      updatedAt: early,
      deletedAt: null,
    };

    expect((await pushResult(cookie, { subtasks: [orphan] })).rejected).toEqual([
      { id: 'sub-1', reason: 'invalid' },
    ]);
  });

  it('stores a daily tick keyed by task and date', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task()] });

    const tick: Tick = { taskId: 'task-1', date: d('2026-12-07'), updatedAt: early, deletedAt: null };
    const result = await pushResult(cookie, { ticks: [tick] });

    expect(result.applied).toEqual(['task-1|2026-12-07']);
    expect((await pulled(cookie)).changes.ticks).toHaveLength(1);
  });

  it('rejects a tick for a task that does not exist', async () => {
    const cookie = await signedInUser('alice', '1');
    const tick: Tick = { taskId: 'ghost', date: d('2026-12-07'), updatedAt: early, deletedAt: null };

    expect((await pushResult(cookie, { ticks: [tick] })).rejected).toEqual([
      { id: 'ghost|2026-12-07', reason: 'invalid' },
    ]);
  });

  it('keeps a subtask tick with its parent flag', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task()] });
    await push(cookie, {
      subtasks: [
        {
          id: 'sub-1',
          taskId: 'task-1',
          title: 'Step',
          position: 0,
          doneDate: null,
          tickedByParent: false,
          updatedAt: early,
          deletedAt: null,
        },
      ],
    });

    const tick: SubtaskTick = {
      subtaskId: 'sub-1',
      date: d('2026-12-07'),
      tickedByParent: true,
      updatedAt: early,
      deletedAt: null,
    };
    await push(cookie, { subtaskTicks: [tick] });

    expect((await pulled(cookie)).changes.subtaskTicks[0]).toMatchObject({
      subtaskId: 'sub-1',
      tickedByParent: true,
    });
  });

  it('stores a note', async () => {
    const cookie = await signedInUser('alice', '1');
    const note: Note = {
      id: 'note-1',
      userId: 'alice',
      name: 'Shopping',
      body: 'milk',
      updatedAt: early,
      deletedAt: null,
    };

    await push(cookie, { notes: [note] });
    expect((await pulled(cookie)).changes.notes[0]).toMatchObject({ id: 'note-1', body: 'milk' });
  });

  it('applies and rejects within the same push', async () => {
    const cookie = await signedInUser('alice', '1');

    const result = await pushResult(cookie, {
      tasks: [task(), task({ id: 'task-2', title: '' })],
    });

    expect(result.applied).toEqual(['task-1']);
    expect(result.rejected).toEqual([{ id: 'task-2', reason: 'invalid' }]);
  });
});

describe('one account can never touch another', () => {
  it('never pulls a stranger’s rows', async () => {
    const alice = await signedInUser('alice', '1');
    const bob = await signedInUser('bob', '2');
    await push(alice, { tasks: [task()] });

    expect((await pulled(bob)).changes).toEqual(emptyChangeSet());
  });

  it('refuses to overwrite a task belonging to someone else', async () => {
    const alice = await signedInUser('alice', '1');
    const bob = await signedInUser('bob', '2');
    await push(alice, { tasks: [task()] });

    const result = await pushResult(bob, {
      tasks: [task({ title: 'stolen', updatedAt: late })],
    });

    expect(result.rejected).toEqual([{ id: 'task-1', reason: 'forbidden' }]);
    expect((await pulled(alice)).changes.tasks[0]?.title).toBe('Pay the bill');
  });

  it('ignores a payload that claims another owner', async () => {
    const alice = await signedInUser('alice', '1');
    await signedInUser('bob', '2');

    await push(alice, { tasks: [task({ userId: 'bob' })] });

    const stored = database.sqlite
      .prepare('SELECT user_id FROM tasks WHERE id = ?')
      .get('task-1') as { user_id: string };
    expect(stored.user_id).toBe('alice');
  });

  it('refuses a subtask hung off a stranger’s task', async () => {
    const alice = await signedInUser('alice', '1');
    const bob = await signedInUser('bob', '2');
    await push(alice, { tasks: [task()] });

    const result = await pushResult(bob, {
      subtasks: [
        {
          id: 'sub-1',
          taskId: 'task-1',
          title: 'Intruder',
          position: 0,
          doneDate: null,
          tickedByParent: false,
          updatedAt: early,
          deletedAt: null,
        },
      ],
    });

    expect(result.rejected).toEqual([{ id: 'sub-1', reason: 'forbidden' }]);
  });

  it('refuses a tick on a stranger’s task', async () => {
    const alice = await signedInUser('alice', '1');
    const bob = await signedInUser('bob', '2');
    await push(alice, { tasks: [task()] });

    const tick: Tick = { taskId: 'task-1', date: d('2026-12-07'), updatedAt: early, deletedAt: null };
    expect((await pushResult(bob, { ticks: [tick] })).rejected).toEqual([
      { id: 'task-1|2026-12-07', reason: 'forbidden' },
    ]);
  });

  it('refuses a note belonging to someone else', async () => {
    const alice = await signedInUser('alice', '1');
    const bob = await signedInUser('bob', '2');
    const note: Note = {
      id: 'note-1',
      userId: 'alice',
      name: 'Shopping',
      body: 'milk',
      updatedAt: early,
      deletedAt: null,
    };
    await push(alice, { notes: [note] });

    const result = await pushResult(bob, { notes: [{ ...note, body: 'stolen', updatedAt: late }] });

    expect(result.rejected).toEqual([{ id: 'note-1', reason: 'forbidden' }]);
    expect((await pulled(alice)).changes.notes[0]?.body).toBe('milk');
  });
});

describe('the cursor', () => {
  // The bug this guards: a clock-based cursor hides rows a device wrote while offline.
  it('still carries a row stamped before the last pull', async () => {
    const cookie = await signedInUser('alice', '1');
    const seen = await pulled(cookie);

    const ancient = '2019-01-01T00:00:00.000Z';
    await push(cookie, { tasks: [task({ id: 'from-the-plane', updatedAt: ancient })] });

    const after = await pulled(cookie, seen.cursor);
    expect(after.changes.tasks.map((found) => found.id)).toEqual(['from-the-plane']);
  });

  it('only moves forward', async () => {
    const cookie = await signedInUser('alice', '1');
    const first = (await pulled(cookie)).cursor;
    await push(cookie, { tasks: [task()] });
    const second = (await pulled(cookie)).cursor;

    expect(Number(second)).toBeGreaterThan(Number(first));
  });

  it('treats nonsense as a first sync rather than failing', async () => {
    const cookie = await signedInUser('alice', '1');
    await push(cookie, { tasks: [task()] });

    const response = await pull(cookie, 'not-a-cursor');
    expect(response.status).toBe(200);
    expect(((await response.json()) as { changes: ChangeSet }).changes.tasks).toHaveLength(1);
  });

  it('does not move for an account that wrote nothing', async () => {
    const alice = await signedInUser('alice', '1');
    const bob = await signedInUser('bob', '2');
    const before = (await pulled(bob)).cursor;

    await push(alice, { tasks: [task()] });

    expect((await pulled(bob)).cursor).toBe(before);
  });

  it('replays a queue of offline writes in the order they were pushed', async () => {
    const cookie = await signedInUser('alice', '1');
    const start = (await pulled(cookie)).cursor;

    for (const id of ['one', 'two', 'three']) {
      await push(cookie, { tasks: [task({ id, updatedAt: '2020-05-05T05:05:05.000Z' })] });
    }

    const { changes } = await pulled(cookie, start);
    expect(changes.tasks.map((found) => found.id)).toEqual(['one', 'two', 'three']);
  });
});
