// UltodoStore against IndexedDB. A local edit lands here and appends to the outbox
// in the same transaction; applyRemote does not queue. Reads never touch the network.

import type {
  DateSpan,
  ExportedData,
  RemoteRecords,
  TaskRecords,
  UltodoStore,
} from '@ultodo/shared/storage';
import type {
  CarryOnTask,
  ISODate,
  Note,
  RegularTask,
  Subtask,
  SubtaskTick,
  Task,
  Tick,
  User,
} from '@ultodo/shared/types';
import { enqueue, outboxStoreName, type OutboxEntry, type PendingWrite } from './outbox';

const stores = {
  tasks: 'tasks',
  subtasks: 'subtasks',
  ticks: 'ticks',
  subtaskTicks: 'subtaskTicks',
  notes: 'notes',
  account: 'account',
} as const;

const accountKey = 'me';

function request<T>(pending: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    pending.onsuccess = () => resolve(pending.result);
    pending.onerror = () => reject(pending.error ?? new Error('IndexedDB request failed'));
  });
}

function settled(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Write failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Write aborted'));
  });
}

export function openUltodoDb(name = 'ultodo'): Promise<IDBDatabase> {
  const opening = indexedDB.open(name, 1);

  opening.onupgradeneeded = () => {
    const db = opening.result;
    db.createObjectStore(stores.tasks, { keyPath: 'id' });
    db.createObjectStore(stores.subtasks, { keyPath: 'id' }).createIndex('by-task', 'taskId');
    db.createObjectStore(stores.ticks, { keyPath: ['taskId', 'date'] }).createIndex(
      'by-date',
      'date',
    );
    db.createObjectStore(stores.subtaskTicks, { keyPath: ['subtaskId', 'date'] }).createIndex(
      'by-date',
      'date',
    );
    db.createObjectStore(stores.notes, { keyPath: 'id' });
    db.createObjectStore(stores.account);
    db.createObjectStore(outboxStoreName, { keyPath: 'seq', autoIncrement: true });
  };

  return request(opening);
}

// Which tasks could possibly land inside the span. An unfinished carry-on always
// can, because it resolves onto today whatever day it was placed on.
function touchesSpan(task: Task, span: DateSpan): boolean {
  switch (task.kind) {
    case 'regular':
      return task.date >= span.from && task.date <= span.to;
    case 'carryon':
      return (
        task.doneDate === null || (task.doneDate >= span.from && task.doneDate <= span.to)
      );
    case 'daily':
      return task.startDate <= span.to && (task.endDate === null || task.endDate >= span.from);
  }
}

export function createIndexedDbStore(db: IDBDatabase): UltodoStore {
  function now(): string {
    return new Date().toISOString();
  }

  // One transaction for the record and its outbox entry: both land, or neither does.
  async function write(storeName: string, write: PendingWrite): Promise<void> {
    const transaction = db.transaction([storeName, outboxStoreName], 'readwrite');
    transaction.objectStore(storeName).put(write.record);
    enqueue(transaction, write);
    await settled(transaction);
  }

  async function readOne<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
    const transaction = db.transaction(storeName, 'readonly');
    const found = await request<T | undefined>(transaction.objectStore(storeName).get(key));
    return found ?? null;
  }

  async function readAll<T>(storeName: string): Promise<T[]> {
    const transaction = db.transaction(storeName, 'readonly');
    return request<T[]>(transaction.objectStore(storeName).getAll());
  }

  async function requireTask(taskId: string): Promise<Task> {
    const task = await readOne<Task>(stores.tasks, taskId);
    if (!task) throw new Error(`No task ${taskId}`);
    return task;
  }

  async function saveTask(task: Task): Promise<void> {
    await write(stores.tasks, { kind: 'task', recordId: task.id, record: task });
  }

  async function saveSubtask(subtask: Subtask): Promise<void> {
    await requireTask(subtask.taskId);
    await write(stores.subtasks, { kind: 'subtask', recordId: subtask.id, record: subtask });
  }

  async function putTick(tick: Tick): Promise<void> {
    await write(stores.ticks, {
      kind: 'tick',
      recordId: `${tick.taskId}|${tick.date}`,
      record: tick,
    });
  }

  async function putSubtaskTick(tick: SubtaskTick): Promise<void> {
    await write(stores.subtaskTicks, {
      kind: 'subtaskTick',
      recordId: `${tick.subtaskId}|${tick.date}`,
      record: tick,
    });
  }

  function withDoneDate(task: RegularTask | CarryOnTask, doneDate: ISODate | null): Task {
    return { ...task, doneDate, updatedAt: now() };
  }

  return {
    async loadSpan(span: DateSpan): Promise<TaskRecords> {
      const transaction = db.transaction(
        [stores.tasks, stores.subtasks, stores.ticks, stores.subtaskTicks],
        'readonly',
      );
      const dates = IDBKeyRange.bound(span.from, span.to);

      // All four requests are issued before the first await: a transaction closes
      // as soon as it has no pending work.
      const [allTasks, allSubtasks, ticks, subtaskTicks] = await Promise.all([
        request<Task[]>(transaction.objectStore(stores.tasks).getAll()),
        request<Subtask[]>(transaction.objectStore(stores.subtasks).getAll()),
        request<Tick[]>(transaction.objectStore(stores.ticks).index('by-date').getAll(dates)),
        request<SubtaskTick[]>(
          transaction.objectStore(stores.subtaskTicks).index('by-date').getAll(dates),
        ),
      ]);

      const tasks = allTasks.filter((task) => task.deletedAt === null && touchesSpan(task, span));
      const taskIds = new Set(tasks.map((task) => task.id));

      return {
        tasks,
        subtasks: allSubtasks.filter(
          (subtask) => subtask.deletedAt === null && taskIds.has(subtask.taskId),
        ),
        ticks,
        subtaskTicks,
      };
    },

    // One transaction for the whole bundle, outbox entries included: a parent tick
    // that half-applied would leave subtasks ticked under an open parent.
    async applyRemote(records: RemoteRecords): Promise<void> {
      const transaction = db.transaction(
        [stores.tasks, stores.subtasks, stores.ticks, stores.subtaskTicks, stores.notes],
        'readwrite',
      );

      for (const task of records.tasks) transaction.objectStore(stores.tasks).put(task);
      for (const subtask of records.subtasks) {
        transaction.objectStore(stores.subtasks).put(subtask);
      }
      for (const tick of records.ticks) transaction.objectStore(stores.ticks).put(tick);
      for (const tick of records.subtaskTicks) {
        transaction.objectStore(stores.subtaskTicks).put(tick);
      }
      for (const note of records.notes) transaction.objectStore(stores.notes).put(note);

      await settled(transaction);
    },

    async applyWrites(writes: TaskRecords): Promise<void> {
      const transaction = db.transaction(
        [stores.tasks, stores.subtasks, stores.ticks, stores.subtaskTicks, outboxStoreName],
        'readwrite',
      );

      for (const task of writes.tasks) {
        transaction.objectStore(stores.tasks).put(task);
        enqueue(transaction, { kind: 'task', recordId: task.id, record: task });
      }
      for (const subtask of writes.subtasks) {
        transaction.objectStore(stores.subtasks).put(subtask);
        enqueue(transaction, { kind: 'subtask', recordId: subtask.id, record: subtask });
      }
      for (const tick of writes.ticks) {
        transaction.objectStore(stores.ticks).put(tick);
        enqueue(transaction, {
          kind: 'tick',
          recordId: `${tick.taskId}|${tick.date}`,
          record: tick,
        });
      }
      for (const tick of writes.subtaskTicks) {
        transaction.objectStore(stores.subtaskTicks).put(tick);
        enqueue(transaction, {
          kind: 'subtaskTick',
          recordId: `${tick.subtaskId}|${tick.date}`,
          record: tick,
        });
      }

      await settled(transaction);
    },

    getTask(taskId: string): Promise<Task | null> {
      return readOne<Task>(stores.tasks, taskId);
    },

    saveTask,

    async deleteTask(taskId: string): Promise<void> {
      const task = await readOne<Task>(stores.tasks, taskId);
      if (!task) return;
      await saveTask({ ...task, deletedAt: now(), updatedAt: now() });
    },

    async setTaskDone(taskId: string, date: ISODate, done: boolean): Promise<void> {
      const task = await requireTask(taskId);

      // A daily task has no single done flag: each occurrence is its own tick row,
      // soft-deleted on untick so the change reaches other devices.
      if (task.kind === 'daily') {
        await putTick({ taskId, date, updatedAt: now(), deletedAt: done ? null : now() });
        return;
      }

      await saveTask(withDoneDate(task, done ? date : null));
    },

    saveSubtask,

    async deleteSubtask(subtaskId: string): Promise<void> {
      const subtask = await readOne<Subtask>(stores.subtasks, subtaskId);
      if (!subtask) return;
      await write(stores.subtasks, {
        kind: 'subtask',
        recordId: subtaskId,
        record: { ...subtask, deletedAt: now(), updatedAt: now() },
      });
    },

    async setSubtaskDone(subtaskId: string, date: ISODate, done: boolean): Promise<void> {
      const subtask = await readOne<Subtask>(stores.subtasks, subtaskId);
      if (!subtask) throw new Error(`No subtask ${subtaskId}`);
      const parent = await requireTask(subtask.taskId);

      // R6.8 — under a daily parent the tick belongs to that occurrence, not the subtask.
      if (parent.kind === 'daily') {
        await putSubtaskTick({
          subtaskId,
          date,
          tickedByParent: false,
          updatedAt: now(),
          deletedAt: done ? null : now(),
        });
        return;
      }

      await write(stores.subtasks, {
        kind: 'subtask',
        recordId: subtaskId,
        record: { ...subtask, doneDate: done ? date : null, updatedAt: now() },
      });
    },

    async listNotes(): Promise<Note[]> {
      const notes = await readAll<Note>(stores.notes);
      return notes
        .filter((note) => note.deletedAt === null)
        .sort((left, right) => (left.updatedAt < right.updatedAt ? 1 : -1));
    },

    getNote(noteId: string): Promise<Note | null> {
      return readOne<Note>(stores.notes, noteId);
    },

    async saveNote(note: Note): Promise<void> {
      await write(stores.notes, { kind: 'note', recordId: note.id, record: note });
    },

    async deleteNote(noteId: string): Promise<void> {
      const note = await readOne<Note>(stores.notes, noteId);
      if (!note) return;
      await write(stores.notes, {
        kind: 'note',
        recordId: noteId,
        record: { ...note, deletedAt: now(), updatedAt: now() },
      });
    },

    getUser(): Promise<User | null> {
      return readOne<User>(stores.account, accountKey);
    },

    // No outbox entry: the sync protocol has no user channel, because the server
    // creates the row at Telegram sign-in and the client only caches it.
    async saveUser(user: User): Promise<void> {
      const transaction = db.transaction(stores.account, 'readwrite');
      transaction.objectStore(stores.account).put(user, accountKey);
      await settled(transaction);
    },

    async exportAll(): Promise<string> {
      const [user, tasks, subtasks, ticks, subtaskTicks, notes] = await Promise.all([
        readOne<User>(stores.account, accountKey),
        readAll<Task>(stores.tasks),
        readAll<Subtask>(stores.subtasks),
        readAll<Tick>(stores.ticks),
        readAll<SubtaskTick>(stores.subtaskTicks),
        readAll<Note>(stores.notes),
      ]);

      const data: ExportedData = { user, tasks, subtasks, ticks, subtaskTicks, notes };
      return JSON.stringify(data, null, 2);
    },
  };
}

const cursorKey = 'syncCursor';

export async function loadCursor(db: IDBDatabase): Promise<string | null> {
  const transaction = db.transaction([stores.account], 'readonly');
  const stored = await request<string | undefined>(
    transaction.objectStore(stores.account).get(cursorKey),
  );
  return stored ?? null;
}

export async function saveCursor(db: IDBDatabase, cursor: string): Promise<void> {
  const transaction = db.transaction([stores.account], 'readwrite');
  transaction.objectStore(stores.account).put(cursor, cursorKey);
  await settled(transaction);
}

export async function pendingWrites(db: IDBDatabase): Promise<OutboxEntry[]> {
  const transaction = db.transaction(outboxStoreName, 'readonly');
  return request<OutboxEntry[]>(transaction.objectStore(outboxStoreName).getAll());
}

// Called once the server has accepted everything up to and including throughSeq.
export async function drainWrites(db: IDBDatabase, throughSeq: number): Promise<void> {
  const transaction = db.transaction(outboxStoreName, 'readwrite');
  transaction.objectStore(outboxStoreName).delete(IDBKeyRange.upperBound(throughSeq));
  await settled(transaction);
}
