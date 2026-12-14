import 'fake-indexeddb/auto';
import { emptyChangeSet, type ChangeSet } from '@ultodo/shared/sync';
import { toISODate } from '@ultodo/shared/types';
import type { RegularTask } from '@ultodo/shared/types';
import { beforeEach, describe, expect, it } from 'vitest';
import { createIndexedDbStore, loadCursor, openUltodoDb, pendingWrites } from './idb';
import { syncOnce, type PostJson } from './sync';

const d = toISODate;
const stamp = '2026-12-07T08:00:00.000Z';
const later = '2026-12-07T09:00:00.000Z';

let databases = 0;
let db: IDBDatabase;
let store: ReturnType<typeof createIndexedDbStore>;

function task(overrides: Partial<RegularTask> = {}): RegularTask {
  return {
    kind: 'regular',
    id: 'task-1',
    userId: 'u1',
    title: 'Pay the bill',
    description: '',
    type: 'B',
    date: d('2026-12-07'),
    doneDate: null,
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
    ...overrides,
  };
}

interface ServerCall {
  path: string;
  body: { changes?: ChangeSet; since?: string | null };
}

// A server that records what it was asked and answers with whatever the test sets.
function fakeServer(options: { pull?: Partial<ChangeSet>; cursor?: string } = {}) {
  const calls: ServerCall[] = [];
  const post: PostJson = async (path, body) => {
    calls.push({ path, body: body as ServerCall['body'] });

    if (path === '/sync/push') {
      const pushed = (body as { changes: ChangeSet }).changes;
      const ids = [
        ...pushed.tasks.map((found) => found.id),
        ...pushed.subtasks.map((found) => found.id),
        ...pushed.notes.map((found) => found.id),
      ];
      return Response.json({ applied: ids, rejected: [] });
    }

    return Response.json({
      changes: { ...emptyChangeSet(), ...options.pull },
      cursor: options.cursor ?? '7',
    });
  };

  return { post, calls };
}

beforeEach(async () => {
  databases += 1;
  db = await openUltodoDb(`ultodo-sync-${databases}`);
  store = createIndexedDbStore(db);
});

describe('pushing what is queued', () => {
  it('sends a local edit and clears the queue', async () => {
    await store.saveTask(task());
    const server = fakeServer();

    const outcome = await syncOnce(db, store, server.post);

    expect(outcome).toMatchObject({ status: 'synced', pushed: 1 });
    expect(await pendingWrites(db)).toEqual([]);
  });

  it('sends nothing when there is nothing queued', async () => {
    const server = fakeServer();
    await syncOnce(db, store, server.post);

    expect(server.calls.map((call) => call.path)).toEqual(['/sync/pull']);
  });

  it('pushes before it pulls, so the server holds the newer copy', async () => {
    await store.saveTask(task());
    const server = fakeServer();

    await syncOnce(db, store, server.post);

    expect(server.calls.map((call) => call.path)).toEqual(['/sync/push', '/sync/pull']);
  });

  it('replays a queue of offline edits in the order they were made', async () => {
    await store.saveTask(task({ id: 'one' }));
    await store.saveTask(task({ id: 'two' }));
    await store.saveTask(task({ id: 'three' }));
    const server = fakeServer();

    await syncOnce(db, store, server.post);

    const pushed = server.calls[0]?.body.changes?.tasks.map((found) => found.id);
    expect(pushed).toEqual(['one', 'two', 'three']);
  });

  it('reports what the server refused without queueing it again', async () => {
    await store.saveTask(task());
    const post: PostJson = async (path) =>
      path === '/sync/push'
        ? Response.json({ applied: [], rejected: [{ id: 'task-1', reason: 'stale' }] })
        : Response.json({ changes: emptyChangeSet(), cursor: '1' });

    const outcome = await syncOnce(db, store, post);

    expect(outcome.rejected).toEqual([{ id: 'task-1', reason: 'stale' }]);
    expect(await pendingWrites(db)).toEqual([]);
  });
});

describe('taking what the server has', () => {
  it('writes arriving records into the local store', async () => {
    const server = fakeServer({ pull: { tasks: [task({ id: 'from-server' })] } });

    const outcome = await syncOnce(db, store, server.post);

    expect(outcome.pulled).toBe(1);
    expect(await store.getTask('from-server')).toMatchObject({ title: 'Pay the bill' });
  });

  it('does not queue what it just received', async () => {
    const server = fakeServer({ pull: { tasks: [task({ id: 'from-server' })] } });

    await syncOnce(db, store, server.post);

    expect(await pendingWrites(db)).toEqual([]);
  });

  it('remembers the cursor and sends it next time', async () => {
    const server = fakeServer({ cursor: '42' });

    await syncOnce(db, store, server.post);
    expect(await loadCursor(db)).toBe('42');

    await syncOnce(db, store, server.post);
    expect(server.calls.at(-1)?.body.since).toBe('42');
  });

  it('asks for everything on a first sync', async () => {
    const server = fakeServer();
    await syncOnce(db, store, server.post);

    expect(server.calls[0]?.body.since).toBeNull();
  });

  it('takes a deletion from the server', async () => {
    await store.saveTask(task());
    const server = fakeServer({ pull: { tasks: [task({ deletedAt: later, updatedAt: later })] } });

    await syncOnce(db, store, server.post);

    expect(await store.getTask('task-1')).toMatchObject({ deletedAt: later });
  });
});

describe('when the sync cannot finish', () => {
  const dead: PostJson = async () => {
    throw new TypeError('Failed to fetch');
  };

  it('keeps the queue when the network is gone', async () => {
    await store.saveTask(task());

    const outcome = await syncOnce(db, store, dead);

    expect(outcome.status).toBe('offline');
    expect(await pendingWrites(db)).toHaveLength(1);
  });

  it('keeps the cursor when the pull never lands', async () => {
    const post: PostJson = async (path) => {
      if (path === '/sync/pull') throw new TypeError('Failed to fetch');
      return Response.json({ applied: [], rejected: [] });
    };
    await store.saveTask(task());

    const outcome = await syncOnce(db, store, post);

    expect(outcome).toMatchObject({ status: 'offline', pushed: 0 });
    expect(await loadCursor(db)).toBeNull();
  });

  it('says so when the session has gone', async () => {
    await store.saveTask(task());
    const post: PostJson = async () => new Response('', { status: 401 });

    const outcome = await syncOnce(db, store, post);

    expect(outcome.status).toBe('signed-out');
    expect(await pendingWrites(db)).toHaveLength(1);
  });

  it('separates a broken server from a missing network', async () => {
    const post: PostJson = async () => new Response('', { status: 500 });

    expect((await syncOnce(db, store, post)).status).toBe('failed');
  });
});
