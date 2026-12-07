import { describe, expect, it } from 'vitest';
import { tickTask } from './operations';
import { toISODate } from './types';
import type { DailyTask, RegularTask, Subtask, SubtaskTick } from './types';

const d = toISODate;
const date = d('2026-12-07');
const stamp = '2026-12-07T08:00:00.000Z';
const at = '2026-12-07T12:00:00.000Z';

function parent(overrides: Partial<RegularTask> = {}): RegularTask {
  return {
    kind: 'regular',
    id: 'parent',
    userId: 'u1',
    title: 'Pay the bill',
    description: '',
    type: 'B',
    date,
    doneDate: null,
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
    ...overrides,
  };
}

function dailyParent(): DailyTask {
  return {
    kind: 'daily',
    id: 'parent',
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
  };
}

function child(id: string, overrides: Partial<Subtask> = {}): Subtask {
  return {
    id,
    taskId: 'parent',
    title: id,
    position: 0,
    doneDate: null,
    tickedByParent: false,
    updatedAt: stamp,
    deletedAt: null,
    ...overrides,
  };
}

function childTick(subtaskId: string, overrides: Partial<SubtaskTick> = {}): SubtaskTick {
  return {
    subtaskId,
    date,
    tickedByParent: false,
    updatedAt: stamp,
    deletedAt: null,
    ...overrides,
  };
}

describe('ticking a regular parent', () => {
  it('records the parent as done on that day', () => {
    const writes = tickTask({
      task: parent(),
      subtasks: [],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });

    expect(writes.tasks).toHaveLength(1);
    expect(writes.tasks[0]).toMatchObject({ doneDate: '2026-12-07', updatedAt: at });
  });

  it('ticks every open subtask and marks them as the parent’s doing (R6.5)', () => {
    const writes = tickTask({
      task: parent(),
      subtasks: [child('one'), child('two')],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });

    expect(writes.subtasks.map((subtask) => [subtask.id, subtask.doneDate, subtask.tickedByParent]))
      .toEqual([
        ['one', '2026-12-07', true],
        ['two', '2026-12-07', true],
      ]);
  });

  it('leaves an already-done subtask untouched, so it is not reattributed', () => {
    const writes = tickTask({
      task: parent(),
      subtasks: [child('hand', { doneDate: d('2026-12-05') }), child('open')],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });

    expect(writes.subtasks.map((subtask) => subtask.id)).toEqual(['open']);
  });

  it('writes only the parent when it has no subtasks', () => {
    const writes = tickTask({
      task: parent(),
      subtasks: [],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });

    expect(writes).toMatchObject({ subtasks: [], ticks: [], subtaskTicks: [] });
  });

  it('ignores subtasks belonging to another task', () => {
    const writes = tickTask({
      task: parent(),
      subtasks: [child('mine'), child('theirs', { taskId: 'somebody-else' })],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });

    expect(writes.subtasks.map((subtask) => subtask.id)).toEqual(['mine']);
  });

  it('ignores a soft-deleted subtask', () => {
    const writes = tickTask({
      task: parent(),
      subtasks: [child('gone', { deletedAt: stamp })],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });

    expect(writes.subtasks).toEqual([]);
  });
});

describe('unticking a regular parent (R6.9)', () => {
  it('restores exactly the subtasks the parent ticked', () => {
    const writes = tickTask({
      task: parent({ doneDate: date }),
      subtasks: [
        child('by-parent', { doneDate: date, tickedByParent: true }),
        child('by-hand', { doneDate: d('2026-12-05'), tickedByParent: false }),
      ],
      date,
      subtaskTicks: [],
      done: false,
      at,
    });

    expect(writes.subtasks.map((subtask) => [subtask.id, subtask.doneDate])).toEqual([
      ['by-parent', null],
    ]);
  });

  it('clears the flag when it undoes one, so a second tick re-decides', () => {
    const writes = tickTask({
      task: parent({ doneDate: date }),
      subtasks: [child('by-parent', { doneDate: date, tickedByParent: true })],
      subtaskTicks: [],
      date,
      done: false,
      at,
    });

    expect(writes.subtasks[0]?.tickedByParent).toBe(false);
  });

  it('clears the parent’s done date', () => {
    const writes = tickTask({
      task: parent({ doneDate: date }),
      subtasks: [],
      subtaskTicks: [],
      date,
      done: false,
      at,
    });

    expect(writes.tasks[0]).toMatchObject({ doneDate: null });
  });

  it('touches no subtask that was already open', () => {
    const writes = tickTask({
      task: parent({ doneDate: date }),
      subtasks: [child('open')],
      subtaskTicks: [],
      date,
      done: false,
      at,
    });

    expect(writes.subtasks).toEqual([]);
  });

  it('survives a full tick then untick with the hand-ticked one still done', () => {
    const hand = child('by-hand', { doneDate: d('2026-12-05') });
    const open = child('open');

    const ticked = tickTask({
      task: parent(),
      subtasks: [hand, open],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });
    const afterTick = [hand, ...ticked.subtasks];

    const unticked = tickTask({
      task: parent({ doneDate: date }),
      subtasks: afterTick,
      subtaskTicks: [],
      date,
      done: false,
      at,
    });
    const restored = new Map(unticked.subtasks.map((subtask) => [subtask.id, subtask.doneDate]));

    expect(restored.get('open')).toBeNull();
    expect(restored.has('by-hand')).toBe(false);
    expect(hand.doneDate).toBe('2026-12-05');
  });
});

describe('ticking a daily parent', () => {
  it('writes a tick for that occurrence, not a done date on the task', () => {
    const writes = tickTask({
      task: dailyParent(),
      subtasks: [],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });

    expect(writes.tasks).toEqual([]);
    expect(writes.ticks).toEqual([
      { taskId: 'parent', date: '2026-12-07', updatedAt: at, deletedAt: null },
    ]);
  });

  it('ticks its subtasks for that date only', () => {
    const writes = tickTask({
      task: dailyParent(),
      subtasks: [child('one')],
      subtaskTicks: [],
      date,
      done: true,
      at,
    });

    expect(writes.subtaskTicks).toEqual([
      {
        subtaskId: 'one',
        date: '2026-12-07',
        tickedByParent: true,
        updatedAt: at,
        deletedAt: null,
      },
    ]);
    expect(writes.subtasks).toEqual([]);
  });

  it('leaves a subtask ticked by hand on this occurrence alone', () => {
    const writes = tickTask({
      task: dailyParent(),
      subtasks: [child('one')],
      subtaskTicks: [childTick('one')],
      date,
      done: true,
      at,
    });

    expect(writes.subtaskTicks).toEqual([]);
  });

  it('re-ticks an occurrence whose tick was soft-deleted', () => {
    const writes = tickTask({
      task: dailyParent(),
      subtasks: [child('one')],
      subtaskTicks: [childTick('one', { deletedAt: stamp })],
      date,
      done: true,
      at,
    });

    expect(writes.subtaskTicks[0]).toMatchObject({ deletedAt: null, tickedByParent: true });
  });

  it('is unaffected by a tick on a different date', () => {
    const writes = tickTask({
      task: dailyParent(),
      subtasks: [child('one')],
      subtaskTicks: [childTick('one', { date: d('2026-12-06') })],
      date,
      done: true,
      at,
    });

    expect(writes.subtaskTicks).toHaveLength(1);
    expect(writes.subtaskTicks[0]?.date).toBe('2026-12-07');
  });
});

describe('unticking a daily parent', () => {
  it('soft-deletes the occurrence tick', () => {
    const writes = tickTask({
      task: dailyParent(),
      subtasks: [],
      subtaskTicks: [],
      date,
      done: false,
      at,
    });

    expect(writes.ticks[0]?.deletedAt).toBe(at);
  });

  it('undoes only the subtask ticks it made on that date', () => {
    const writes = tickTask({
      task: dailyParent(),
      subtasks: [child('by-parent'), child('by-hand')],
      subtaskTicks: [
        childTick('by-parent', { tickedByParent: true }),
        childTick('by-hand', { tickedByParent: false }),
      ],
      date,
      done: false,
      at,
    });

    expect(writes.subtaskTicks.map((tick) => tick.subtaskId)).toEqual(['by-parent']);
    expect(writes.subtaskTicks[0]?.deletedAt).toBe(at);
  });

  it('leaves another date’s parent-made tick in place', () => {
    const writes = tickTask({
      task: dailyParent(),
      subtasks: [child('one')],
      subtaskTicks: [childTick('one', { date: d('2026-12-06'), tickedByParent: true })],
      date,
      done: false,
      at,
    });

    expect(writes.subtaskTicks).toEqual([]);
  });
});
