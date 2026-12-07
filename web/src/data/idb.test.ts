import 'fake-indexeddb/auto';
import { describeUltodoStore } from '@ultodo/shared/store-contract';
import { toISODate } from '@ultodo/shared/types';
import type { Note, RegularTask, Task } from '@ultodo/shared/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIndexedDbStore, drainWrites, openUltodoDb, pendingWrites } from './idb';
import { changeSetFrom } from './outbox';

const d = toISODate;
const stamp = '2026-12-07T08:00:00.000Z';

let databases = 0;

// A fresh database per store, so no test can see another's rows.
async function freshDb(): Promise<IDBDatabase> {
  databases += 1;
  return openUltodoDb(`ultodo-test-${databases}`);
}

async function freshStore() {
  return createIndexedDbStore(await freshDb());
}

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

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    userId: 'u1',
    name: 'Shopping',
    body: 'milk',
    updatedAt: stamp,
    deletedAt: null,
    ...overrides,
  };
}

// The proof the interface is real: the same suite the server adapter will run.
describeUltodoStore('IndexedDB', freshStore);

describe('the outbox', () => {
  it('is empty before anything is written', async () => {
    const db = await freshDb();
    expect(await pendingWrites(db)).toEqual([]);
  });

  it('gets an entry for a saved task', async () => {
    const db = await freshDb();
    await createIndexedDbStore(db).saveTask(task());

    const pending = await pendingWrites(db);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ kind: 'task', recordId: 'task-1', seq: 1 });
  });

  it('gets an entry for a soft delete, so the deletion travels', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);
    await store.saveTask(task());
    await store.deleteTask('task-1');

    const pending = await pendingWrites(db);
    expect(pending).toHaveLength(2);
    expect((pending[1]?.record as Task).deletedAt).not.toBeNull();
  });

  it('gets an entry for a daily tick, keyed by task and date', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);
    await store.saveTask({
      kind: 'daily',
      id: 'daily-1',
      userId: 'u1',
      title: 'Stretch',
      description: '',
      type: 'C',
      repeat: { kind: 'everyDay' },
      startDate: d('2026-12-01'),
      endDate: null,
      createdAt: stamp,
      updatedAt: stamp,
      deletedAt: null,
    });
    await store.setTaskDone('daily-1', d('2026-12-07'), true);

    expect((await pendingWrites(db))[1]).toMatchObject({
      kind: 'tick',
      recordId: 'daily-1|2026-12-07',
    });
  });

  it('writes the record and its outbox entry together', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);
    await store.saveTask(task());

    expect(await store.getTask('task-1')).not.toBeNull();
    expect(await pendingWrites(db)).toHaveLength(1);
  });

  it('keeps nothing when a write is rejected', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);

    await expect(store.setTaskDone('ghost', d('2026-12-07'), true)).rejects.toThrow();
    expect(await pendingWrites(db)).toEqual([]);
  });

  it('numbers entries in the order they were written', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);
    await store.saveTask(task());
    await store.saveNote(note());

    expect((await pendingWrites(db)).map((entry) => [entry.seq, entry.kind])).toEqual([
      [1, 'task'],
      [2, 'note'],
    ]);
  });

  it('drops entries the server has accepted', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);
    await store.saveTask(task());
    await store.saveNote(note());

    await drainWrites(db, 1);

    expect((await pendingWrites(db)).map((entry) => entry.kind)).toEqual(['note']);
  });

  it('leaves the records behind when the outbox is drained', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);
    await store.saveTask(task());
    await drainWrites(db, 1);

    expect(await store.getTask('task-1')).not.toBeNull();
  });
});

describe('changeSetFrom', () => {
  it('sends one copy of a record edited three times', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);
    await store.saveTask(task());
    await store.saveTask(task({ title: 'second' }));
    await store.saveTask(task({ title: 'third' }));

    const changes = changeSetFrom(await pendingWrites(db));
    expect(changes.tasks).toHaveLength(1);
    expect(changes.tasks[0]?.title).toBe('third');
  });

  it('buckets each kind into its own list', async () => {
    const db = await freshDb();
    const store = createIndexedDbStore(db);
    await store.saveTask(task());
    await store.saveNote(note());

    const changes = changeSetFrom(await pendingWrites(db));
    expect(changes.tasks).toHaveLength(1);
    expect(changes.notes).toHaveLength(1);
    expect(changes.subtasks).toEqual([]);
  });

  it('is an empty change set when nothing is pending', () => {
    expect(changeSetFrom([])).toEqual({
      tasks: [],
      subtasks: [],
      ticks: [],
      subtaskTicks: [],
      notes: [],
    });
  });
});

describe('reads never touch the network', () => {
  const fetchSpy = vi.fn();

  beforeEach(() => {
    fetchSpy.mockClear();
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('serves a whole span, a note list and the user without a single request', async () => {
    const store = await freshStore();
    await store.saveTask(task());
    await store.saveNote(note());

    await store.loadSpan({ from: d('2026-12-01'), to: d('2026-12-31') });
    await store.getTask('task-1');
    await store.listNotes();
    await store.getNote('note-1');
    await store.getUser();
    await store.exportAll();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does not reach the network on a write either', async () => {
    const store = await freshStore();
    await store.saveTask(task());

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
