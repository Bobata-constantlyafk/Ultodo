// The conformance suite for UltodoStore. Every adapter runs this same suite —
// IndexedDB now, the server adapter later. If an adapter passes it, the UI cannot
// tell which one it is talking to, which is the whole point of the interface.
//
// Behaviour only: nothing here reaches past the interface into an adapter's storage.

import { describe, expect, it } from 'vitest';
import { tickTask } from './operations';
import type { DateSpan, UltodoStore } from './storage';
import { toISODate } from './types';
import type { CarryOnTask, DailyTask, Note, RegularTask, Subtask, User } from './types';

const d = toISODate;
const stamp = '2026-12-07T08:00:00.000Z';
const later = '2026-12-07T09:00:00.000Z';

const december: DateSpan = { from: d('2026-12-01'), to: d('2026-12-31') };

function regularTask(overrides: Partial<RegularTask> = {}): RegularTask {
  return {
    kind: 'regular',
    id: 'task-regular',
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

function carryOnTask(overrides: Partial<CarryOnTask> = {}): CarryOnTask {
  return {
    kind: 'carryon',
    id: 'task-carryon',
    userId: 'u1',
    title: 'Call the bank',
    description: '',
    type: 'A',
    placedDate: d('2026-10-02'),
    doneDate: null,
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
    ...overrides,
  };
}

function dailyTask(overrides: Partial<DailyTask> = {}): DailyTask {
  return {
    kind: 'daily',
    id: 'task-daily',
    userId: 'u1',
    title: 'Stretch',
    description: '',
    type: 'C',
    repeat: { kind: 'everyDay' },
    startDate: d('2026-11-01'),
    endDate: null,
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
    ...overrides,
  };
}

function subtaskOf(taskId: string, overrides: Partial<Subtask> = {}): Subtask {
  return {
    id: 'subtask-1',
    taskId,
    title: 'Find the account number',
    position: 0,
    doneDate: null,
    tickedByParent: false,
    updatedAt: stamp,
    deletedAt: null,
    ...overrides,
  };
}

function noteRecord(overrides: Partial<Note> = {}): Note {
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

function userRecord(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    telegramId: '12345',
    displayName: 'Boyan',
    timezone: 'Europe/Sofia',
    theme: 'synthwave',
    colorMode: 'dark',
    createdAt: stamp,
    updatedAt: stamp,
    ...overrides,
  };
}

export function describeUltodoStore(label: string, makeStore: () => Promise<UltodoStore>): void {
  describe(`${label} conforms to UltodoStore`, () => {
    describe('tasks', () => {
      it('saves a task and reads it back', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());

        expect(await store.getTask('task-regular')).toEqual(regularTask());
      });

      it('returns null for a task that does not exist', async () => {
        const store = await makeStore();
        expect(await store.getTask('nope')).toBeNull();
      });

      it('overwrites a task saved twice', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.saveTask(regularTask({ title: 'Pay the other bill', updatedAt: later }));

        expect((await store.getTask('task-regular'))?.title).toBe('Pay the other bill');
      });

      it('soft-deletes rather than erasing, so the deletion can travel', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.deleteTask('task-regular');

        expect((await store.getTask('task-regular'))?.deletedAt).not.toBeNull();
      });

      it('leaves a deleted task out of a span', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.deleteTask('task-regular');

        expect((await store.loadSpan(december)).tasks).toEqual([]);
      });

      it('deleting a task that does not exist is not an error', async () => {
        const store = await makeStore();
        await expect(store.deleteTask('nope')).resolves.toBeUndefined();
      });
    });

    describe('loadSpan', () => {
      it('returns a regular task inside the span', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());

        expect((await store.loadSpan(december)).tasks.map((task) => task.id)).toEqual([
          'task-regular',
        ]);
      });

      it('leaves out a regular task outside the span', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask({ date: d('2027-04-04') }));

        expect((await store.loadSpan(december)).tasks).toEqual([]);
      });

      // It resolves onto today whatever its placed date, so the span cannot filter it out.
      it('returns an unfinished carry-on task placed long before the span', async () => {
        const store = await makeStore();
        await store.saveTask(carryOnTask());

        expect((await store.loadSpan(december)).tasks.map((task) => task.id)).toEqual([
          'task-carryon',
        ]);
      });

      it('returns a finished carry-on task when it settled inside the span', async () => {
        const store = await makeStore();
        await store.saveTask(carryOnTask({ doneDate: d('2026-12-05') }));

        expect((await store.loadSpan(december)).tasks).toHaveLength(1);
      });

      it('leaves out a finished carry-on task that settled outside the span', async () => {
        const store = await makeStore();
        await store.saveTask(carryOnTask({ doneDate: d('2026-10-05') }));

        expect((await store.loadSpan(december)).tasks).toEqual([]);
      });

      it('returns a daily task that was running during the span', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask());

        expect((await store.loadSpan(december)).tasks).toHaveLength(1);
      });

      it('leaves out a daily task stopped before the span', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask({ endDate: d('2026-11-20') }));

        expect((await store.loadSpan(december)).tasks).toEqual([]);
      });

      it('leaves out a daily task starting after the span', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask({ startDate: d('2027-02-01') }));

        expect((await store.loadSpan(december)).tasks).toEqual([]);
      });

      it('returns an empty record set for an empty store', async () => {
        const store = await makeStore();

        expect(await store.loadSpan(december)).toEqual({
          tasks: [],
          subtasks: [],
          ticks: [],
          subtaskTicks: [],
        });
      });
    });

    describe('setTaskDone', () => {
      it('records the day a regular task was completed', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.setTaskDone('task-regular', d('2026-12-07'), true);

        expect((await store.getTask('task-regular')) as RegularTask).toMatchObject({
          doneDate: '2026-12-07',
        });
      });

      it('clears the done date when unticked', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.setTaskDone('task-regular', d('2026-12-07'), true);
        await store.setTaskDone('task-regular', d('2026-12-07'), false);

        expect((await store.getTask('task-regular')) as RegularTask).toMatchObject({
          doneDate: null,
        });
      });

      it('settles a carry-on task on the day it was ticked', async () => {
        const store = await makeStore();
        await store.saveTask(carryOnTask());
        await store.setTaskDone('task-carryon', d('2026-12-07'), true);

        expect((await store.getTask('task-carryon')) as CarryOnTask).toMatchObject({
          doneDate: '2026-12-07',
        });
      });

      it('ticks one daily occurrence and leaves the task row alone', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask());
        await store.setTaskDone('task-daily', d('2026-12-07'), true);

        const { ticks } = await store.loadSpan(december);
        expect(ticks.map((tick) => [tick.taskId, tick.date])).toEqual([
          ['task-daily', '2026-12-07'],
        ]);
        expect((await store.getTask('task-daily')) as DailyTask).toMatchObject({ endDate: null });
      });

      it('ticks daily occurrences independently', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask());
        await store.setTaskDone('task-daily', d('2026-12-07'), true);
        await store.setTaskDone('task-daily', d('2026-12-09'), true);

        const { ticks } = await store.loadSpan(december);
        expect(ticks.filter((tick) => tick.deletedAt === null)).toHaveLength(2);
      });

      it('soft-deletes a daily tick when unticked', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask());
        await store.setTaskDone('task-daily', d('2026-12-07'), true);
        await store.setTaskDone('task-daily', d('2026-12-07'), false);

        const { ticks } = await store.loadSpan(december);
        expect(ticks.filter((tick) => tick.deletedAt === null)).toEqual([]);
      });

      it('re-ticking a soft-deleted occurrence brings it back', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask());
        await store.setTaskDone('task-daily', d('2026-12-07'), true);
        await store.setTaskDone('task-daily', d('2026-12-07'), false);
        await store.setTaskDone('task-daily', d('2026-12-07'), true);

        const { ticks } = await store.loadSpan(december);
        expect(ticks.filter((tick) => tick.deletedAt === null)).toHaveLength(1);
      });

      it('rejects a tick for a task that does not exist', async () => {
        const store = await makeStore();
        await expect(store.setTaskDone('nope', d('2026-12-07'), true)).rejects.toThrow();
      });
    });

    describe('subtasks', () => {
      it('saves a subtask and returns it with its parent span', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.saveSubtask(subtaskOf('task-regular'));

        expect((await store.loadSpan(december)).subtasks).toEqual([subtaskOf('task-regular')]);
      });

      it('leaves out a deleted subtask', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.saveSubtask(subtaskOf('task-regular'));
        await store.deleteSubtask('subtask-1');

        expect((await store.loadSpan(december)).subtasks).toEqual([]);
      });

      it('records a done date under a regular parent', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.saveSubtask(subtaskOf('task-regular'));
        await store.setSubtaskDone('subtask-1', d('2026-12-07'), true);

        expect((await store.loadSpan(december)).subtasks[0]?.doneDate).toBe('2026-12-07');
      });

      it('records a per-occurrence tick under a daily parent', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask());
        await store.saveSubtask(subtaskOf('task-daily'));
        await store.setSubtaskDone('subtask-1', d('2026-12-07'), true);

        const span = await store.loadSpan(december);
        expect(span.subtaskTicks.map((tick) => [tick.subtaskId, tick.date])).toEqual([
          ['subtask-1', '2026-12-07'],
        ]);
        expect(span.subtasks[0]?.doneDate).toBeNull();
      });

      it('rejects a subtask whose parent does not exist', async () => {
        const store = await makeStore();
        await expect(store.saveSubtask(subtaskOf('nope'))).rejects.toThrow();
      });
    });

    describe('applyWrites', () => {
      it('writes a bundle of records in one call', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        await store.saveSubtask(subtaskOf('task-regular'));

        const writes = tickTask({
          task: regularTask(),
          subtasks: [subtaskOf('task-regular')],
          subtaskTicks: [],
          date: d('2026-12-07'),
          done: true,
          at: later,
        });
        await store.applyWrites(writes);

        const span = await store.loadSpan(december);
        expect((span.tasks[0] as RegularTask).doneDate).toBe('2026-12-07');
        expect(span.subtasks[0]).toMatchObject({ doneDate: '2026-12-07', tickedByParent: true });
      });

      it('carries a parent tick and its occurrence ticks together', async () => {
        const store = await makeStore();
        await store.saveTask(dailyTask());
        await store.saveSubtask(subtaskOf('task-daily'));

        await store.applyWrites(
          tickTask({
            task: dailyTask(),
            subtasks: [subtaskOf('task-daily')],
            subtaskTicks: [],
            date: d('2026-12-07'),
            done: true,
            at: later,
          }),
        );

        const span = await store.loadSpan(december);
        expect(span.ticks).toHaveLength(1);
        expect(span.subtaskTicks[0]).toMatchObject({ tickedByParent: true });
      });

      it('accepts an empty bundle without complaint', async () => {
        const store = await makeStore();
        await expect(
          store.applyWrites({ tasks: [], subtasks: [], ticks: [], subtaskTicks: [] }),
        ).resolves.toBeUndefined();
      });

      it('undoes a parent tick and leaves a hand-ticked subtask done (R6.9)', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());
        const byHand = subtaskOf('task-regular', {
          id: 'by-hand',
          doneDate: d('2026-12-04'),
        });
        const open = subtaskOf('task-regular', { id: 'open' });
        await store.saveSubtask(byHand);
        await store.saveSubtask(open);

        await store.applyWrites(
          tickTask({
            task: regularTask(),
            subtasks: [byHand, open],
            subtaskTicks: [],
            date: d('2026-12-07'),
            done: true,
            at: later,
          }),
        );

        const ticked = await store.loadSpan(december);
        await store.applyWrites(
          tickTask({
            task: regularTask({ doneDate: d('2026-12-07') }),
            subtasks: ticked.subtasks,
            subtaskTicks: [],
            date: d('2026-12-07'),
            done: false,
            at: later,
          }),
        );

        const after = await store.loadSpan(december);
        const doneDates = new Map(
          after.subtasks.map((subtask) => [subtask.id, subtask.doneDate]),
        );
        expect(doneDates.get('open')).toBeNull();
        expect(doneDates.get('by-hand')).toBe('2026-12-04');
      });
    });

    describe('applyRemote', () => {
      it('writes every kind of arriving record in one go', async () => {
        const store = await makeStore();
        const task = regularTask();

        await store.applyRemote({
          tasks: [task],
          subtasks: [{
            id: 'sub-1',
            taskId: task.id,
            title: 'Find the number',
            position: 0,
            doneDate: null,
            tickedByParent: false,
            updatedAt: stamp,
            deletedAt: null,
          }],
          ticks: [{ taskId: task.id, date: d('2026-12-07'), updatedAt: stamp, deletedAt: null }],
          subtaskTicks: [{
            subtaskId: 'sub-1',
            date: d('2026-12-07'),
            tickedByParent: true,
            updatedAt: stamp,
            deletedAt: null,
          }],
          notes: [{ id: 'note-1', userId: 'u1', name: 'Shopping', body: 'milk', updatedAt: stamp, deletedAt: null }],
        });

        const span = await store.loadSpan(december);
        expect(span.tasks).toHaveLength(1);
        expect(span.subtasks).toHaveLength(1);
        expect(span.ticks).toHaveLength(1);
        expect(span.subtaskTicks).toHaveLength(1);
        expect(await store.getNote('note-1')).toMatchObject({ body: 'milk' });
      });

      it('replaces a record it already holds', async () => {
        const store = await makeStore();
        await store.saveTask(regularTask());

        await store.applyRemote({
          tasks: [regularTask({ title: 'Renamed elsewhere', updatedAt: later })],
          subtasks: [],
          ticks: [],
          subtaskTicks: [],
          notes: [],
        });

        expect(await store.getTask('task-regular')).toMatchObject({ title: 'Renamed elsewhere' });
      });

      it('accepts an empty delivery', async () => {
        const store = await makeStore();
        await store.applyRemote({ tasks: [], subtasks: [], ticks: [], subtaskTicks: [], notes: [] });

        expect((await store.loadSpan(december)).tasks).toEqual([]);
      });
    });

    describe('notes', () => {
      it('saves a note and reads it back', async () => {
        const store = await makeStore();
        await store.saveNote(noteRecord());

        expect(await store.getNote('note-1')).toEqual(noteRecord());
      });

      it('lists notes newest edit first', async () => {
        const store = await makeStore();
        await store.saveNote(noteRecord({ id: 'old', name: 'Old', updatedAt: stamp }));
        await store.saveNote(noteRecord({ id: 'new', name: 'New', updatedAt: later }));

        expect((await store.listNotes()).map((note) => note.id)).toEqual(['new', 'old']);
      });

      it('leaves a deleted note out of the list', async () => {
        const store = await makeStore();
        await store.saveNote(noteRecord());
        await store.deleteNote('note-1');

        expect(await store.listNotes()).toEqual([]);
      });

      it('returns an empty list when there are no notes', async () => {
        const store = await makeStore();
        expect(await store.listNotes()).toEqual([]);
      });
    });

    describe('account', () => {
      it('has no user before sign-in', async () => {
        const store = await makeStore();
        expect(await store.getUser()).toBeNull();
      });

      it('saves the user and reads them back', async () => {
        const store = await makeStore();
        await store.saveUser(userRecord());

        expect(await store.getUser()).toEqual(userRecord());
      });

      it('replaces the user rather than adding a second one', async () => {
        const store = await makeStore();
        await store.saveUser(userRecord());
        await store.saveUser(userRecord({ theme: 'chrome', updatedAt: later }));

        expect((await store.getUser())?.theme).toBe('chrome');
      });

      it('exports everything as parseable JSON', async () => {
        const store = await makeStore();
        await store.saveUser(userRecord());
        await store.saveTask(regularTask());
        await store.saveNote(noteRecord());

        const exported: unknown = JSON.parse(await store.exportAll());
        expect(exported).toMatchObject({
          user: { telegramId: '12345' },
          tasks: [{ id: 'task-regular' }],
          notes: [{ id: 'note-1' }],
        });
      });

      it('exports an empty store without failing', async () => {
        const store = await makeStore();
        expect(JSON.parse(await store.exportAll())).toMatchObject({ user: null, tasks: [] });
      });
    });
  });
}
