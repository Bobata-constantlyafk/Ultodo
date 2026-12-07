import { describe, expect, it } from 'vitest';
import { addDays } from './calendar';
import { resolveDay } from './day';
import type { TaskRecords } from './storage';
import { toISODate } from './types';
import type {
  CarryOnTask,
  DailyTask,
  ISODate,
  RegularTask,
  RepeatRule,
  Subtask,
  SubtaskTick,
  Tick,
  TaskType,
} from './types';

const d = toISODate;
const today = d('2026-12-07'); // a Monday
const stamp = '2026-12-07T08:00:00.000Z';

let counter = 0;
function nextId(): string {
  counter += 1;
  return `id${counter}`;
}

// Distinct and increasing, so "newest last" is testable without hand-written times.
function nextCreatedAt(): string {
  counter += 1;
  return `2026-12-07T08:00:${String(counter).padStart(2, '0')}.000Z`;
}

interface Extra {
  id?: string;
  title?: string;
  type?: TaskType;
  createdAt?: string;
  deletedAt?: string | null;
  doneDate?: string;
}

function regular(date: string, extra: Extra = {}): RegularTask {
  return {
    kind: 'regular',
    id: extra.id ?? nextId(),
    userId: 'u1',
    title: extra.title ?? 'regular',
    description: '',
    type: extra.type ?? 'B',
    date: d(date),
    doneDate: extra.doneDate === undefined ? null : d(extra.doneDate),
    createdAt: extra.createdAt ?? nextCreatedAt(),
    updatedAt: stamp,
    deletedAt: extra.deletedAt ?? null,
  };
}

function carryon(placedDate: string, extra: Extra = {}): CarryOnTask {
  return {
    kind: 'carryon',
    id: extra.id ?? nextId(),
    userId: 'u1',
    title: extra.title ?? 'carry-on',
    description: '',
    type: extra.type ?? 'B',
    placedDate: d(placedDate),
    doneDate: extra.doneDate === undefined ? null : d(extra.doneDate),
    createdAt: extra.createdAt ?? nextCreatedAt(),
    updatedAt: stamp,
    deletedAt: extra.deletedAt ?? null,
  };
}

function daily(
  startDate: string,
  repeat: RepeatRule = { kind: 'everyDay' },
  extra: Extra & { endDate?: string } = {},
): DailyTask {
  return {
    kind: 'daily',
    id: extra.id ?? nextId(),
    userId: 'u1',
    title: extra.title ?? 'daily',
    description: '',
    type: 'C',
    repeat,
    startDate: d(startDate),
    endDate: extra.endDate === undefined ? null : d(extra.endDate),
    createdAt: extra.createdAt ?? nextCreatedAt(),
    updatedAt: stamp,
    deletedAt: extra.deletedAt ?? null,
  };
}

function subtask(taskId: string, position: number, extra: Extra = {}): Subtask {
  return {
    id: extra.id ?? nextId(),
    taskId,
    title: extra.title ?? `step ${position}`,
    position,
    doneDate: extra.doneDate === undefined ? null : d(extra.doneDate),
    tickedByParent: false,
    updatedAt: stamp,
    deletedAt: extra.deletedAt ?? null,
  };
}

function tick(taskId: string, date: string, deletedAt: string | null = null): Tick {
  return { taskId, date: d(date), updatedAt: stamp, deletedAt };
}

function subtaskTick(subtaskId: string, date: string): SubtaskTick {
  return { subtaskId, date: d(date), tickedByParent: false, updatedAt: stamp, deletedAt: null };
}

function records(parts: Partial<TaskRecords>): TaskRecords {
  return { tasks: [], subtasks: [], ticks: [], subtaskTicks: [], ...parts };
}

function titlesOn(given: TaskRecords, date: ISODate, at: ISODate = today): string[] {
  return resolveDay(given, date, at, 'daily').map((resolved) => resolved.task.title);
}

// Every date a task shows up on, across three weeks either side of today.
function datesItAppearsOn(given: TaskRecords, at: ISODate = today): ISODate[] {
  const found: ISODate[] = [];
  for (let offset = -21; offset <= 21; offset += 1) {
    const date = addDays(at, offset);
    if (resolveDay(given, date, at, 'daily').length > 0) found.push(date);
  }
  return found;
}

describe('regular tasks', () => {
  it('appears on its own date and nowhere else', () => {
    const given = records({ tasks: [regular('2026-12-09')] });
    expect(datesItAppearsOn(given)).toEqual([d('2026-12-09')]);
  });

  it('still appears on a past date, finished or not (R2.3, R3.1)', () => {
    const open = records({ tasks: [regular('2026-11-20', { title: 'open' })] });
    const done = records({
      tasks: [regular('2026-11-20', { title: 'done', doneDate: '2026-11-20' })],
    });
    expect(titlesOn(open, d('2026-11-20'))).toEqual(['open']);
    expect(titlesOn(done, d('2026-11-20'))).toEqual(['done']);
  });

  it('appears on a future date', () => {
    const given = records({ tasks: [regular('2027-03-01')] });
    expect(titlesOn(given, d('2027-03-01'))).toEqual(['regular']);
  });

  it('is done when it has a done date', () => {
    const given = records({ tasks: [regular('2026-12-07', { doneDate: '2026-12-07' })] });
    expect(resolveDay(given, today, today, 'daily')[0]?.done).toBe(true);
  });

  it('is missed when unfinished on a past day (R5.21)', () => {
    const given = records({ tasks: [regular('2026-12-01')] });
    const resolved = resolveDay(given, d('2026-12-01'), today, 'daily')[0];
    expect(resolved?.done).toBe(false);
    expect(resolved?.missed).toBe(true);
  });

  it('is not missed when unfinished today or in the future', () => {
    const given = records({ tasks: [regular('2026-12-07')] });
    expect(resolveDay(given, today, today, 'daily')[0]?.missed).toBe(false);

    const later = records({ tasks: [regular('2026-12-20')] });
    expect(resolveDay(later, d('2026-12-20'), today, 'daily')[0]?.missed).toBe(false);
  });

  it('is not missed when it was finished on a past day', () => {
    const given = records({ tasks: [regular('2026-12-01', { doneDate: '2026-12-01' })] });
    expect(resolveDay(given, d('2026-12-01'), today, 'daily')[0]?.missed).toBe(false);
  });
});

describe('carry-on tasks', () => {
  it('unfinished for five days, appears once — on today, and on no other date', () => {
    const given = records({ tasks: [carryon('2026-12-02')] });
    expect(datesItAppearsOn(given)).toEqual([today]);
  });

  it('is not left behind on the day it was placed', () => {
    const given = records({ tasks: [carryon('2026-12-02')] });
    expect(titlesOn(given, d('2026-12-02'))).toEqual([]);
  });

  it('is never shown in advance (R3.5)', () => {
    const given = records({ tasks: [carryon('2026-12-07')] });
    expect(titlesOn(given, d('2026-12-08'))).toEqual([]);
    expect(titlesOn(given, d('2026-12-09'))).toEqual([]);
  });

  it('is never shown in advance even as type A (R3.5, the whole point)', () => {
    const given = records({ tasks: [carryon('2026-12-07', { type: 'A' })] });
    expect(resolveDay(given, d('2026-12-08'), today, 'monthly')).toEqual([]);
    expect(resolveDay(given, today, today, 'monthly')).toHaveLength(1);
  });

  it('settles on its completion day forever once finished (R3.6)', () => {
    const given = records({ tasks: [carryon('2026-12-02', { doneDate: '2026-12-05' })] });
    expect(datesItAppearsOn(given)).toEqual([d('2026-12-05')]);
  });

  it('is gone from today once it has been completed on an earlier day', () => {
    const given = records({ tasks: [carryon('2026-12-02', { doneDate: '2026-12-05' })] });
    expect(titlesOn(given, today)).toEqual([]);
  });

  it('comes back to today when it is unticked (R3.7)', () => {
    const ticked = records({ tasks: [carryon('2026-12-02', { doneDate: '2026-12-05' })] });
    const unticked = records({ tasks: [carryon('2026-12-02')] });
    expect(datesItAppearsOn(ticked)).toEqual([d('2026-12-05')]);
    expect(datesItAppearsOn(unticked)).toEqual([today]);
  });

  it('follows today, so the same records give a different day tomorrow', () => {
    const given = records({ tasks: [carryon('2026-12-02')] });
    const tomorrow = d('2026-12-08');
    expect(datesItAppearsOn(given, tomorrow)).toEqual([tomorrow]);
  });

  it('is never missed while unfinished, because it is always on today', () => {
    const given = records({ tasks: [carryon('2026-12-02')] });
    expect(resolveDay(given, today, today, 'daily')[0]?.missed).toBe(false);
  });
});

describe('daily tasks', () => {
  it('appears on every day from its start date (R3.9)', () => {
    const given = records({ tasks: [daily('2026-12-05')] });
    const dates = datesItAppearsOn(given);
    expect(dates[0]).toBe('2026-12-05');
    expect(dates).toContain(today);
    expect(dates).toContain(d('2026-12-28'));
  });

  it('never appears before its start date (R3.9)', () => {
    const given = records({ tasks: [daily('2026-12-05')] });
    expect(titlesOn(given, d('2026-12-04'))).toEqual([]);
  });

  it('honours a chosen-weekdays rule', () => {
    // Mondays and Thursdays only.
    const given = records({ tasks: [daily('2026-12-01', { kind: 'weekdays', days: [1, 4] })] });
    expect(titlesOn(given, d('2026-12-07'))).toEqual(['daily']); // Monday
    expect(titlesOn(given, d('2026-12-10'))).toEqual(['daily']); // Thursday
    expect(titlesOn(given, d('2026-12-08'))).toEqual([]); // Tuesday
    expect(titlesOn(given, d('2026-12-13'))).toEqual([]); // Sunday
  });

  it('honours an every-N-days rule, counted from the start date', () => {
    const given = records({ tasks: [daily('2026-12-03', { kind: 'everyNDays', n: 7 })] });
    expect(titlesOn(given, d('2026-12-03'))).toEqual(['daily']);
    expect(titlesOn(given, d('2026-12-10'))).toEqual(['daily']);
    expect(titlesOn(given, d('2026-12-17'))).toEqual(['daily']);
    expect(titlesOn(given, d('2026-12-09'))).toEqual([]);
    expect(titlesOn(given, d('2026-12-11'))).toEqual([]);
  });

  it('keeps an every-N-days rule aligned across a month and a year boundary', () => {
    const given = records({ tasks: [daily('2026-12-27', { kind: 'everyNDays', n: 3 })] });
    expect(titlesOn(given, d('2026-12-30'))).toEqual(['daily']);
    expect(titlesOn(given, d('2027-01-02'))).toEqual(['daily']);
    expect(titlesOn(given, d('2027-01-01'))).toEqual([]);
  });

  it('stops on upcoming days but keeps today and the past (R3.12)', () => {
    const given = records({ tasks: [daily('2026-12-01', { kind: 'everyDay' }, { endDate: today })] });
    expect(titlesOn(given, d('2026-12-03'))).toEqual(['daily']);
    expect(titlesOn(given, today)).toEqual(['daily']);
    expect(titlesOn(given, d('2026-12-08'))).toEqual([]);
  });

  it('ticks one occurrence without touching the others (R3.10, R3.11)', () => {
    const task = daily('2026-12-05');
    const given = records({ tasks: [task], ticks: [tick(task.id, '2026-12-06')] });

    expect(resolveDay(given, d('2026-12-06'), today, 'daily')[0]?.done).toBe(true);
    expect(resolveDay(given, d('2026-12-05'), today, 'daily')[0]?.done).toBe(false);
    expect(resolveDay(given, today, today, 'daily')[0]?.done).toBe(false);
  });

  it('counts a soft-deleted tick as not done, so an untick travels', () => {
    const task = daily('2026-12-05');
    const given = records({
      tasks: [task],
      ticks: [tick(task.id, '2026-12-06', '2026-12-06T10:00:00.000Z')],
    });
    expect(resolveDay(given, d('2026-12-06'), today, 'daily')[0]?.done).toBe(false);
  });

  it('is missed on a past day it was not ticked', () => {
    const given = records({ tasks: [daily('2026-12-01')] });
    expect(resolveDay(given, d('2026-12-03'), today, 'daily')[0]?.missed).toBe(true);
  });

  it('never reaches the weekly or monthly view, because it is type C (R3.17)', () => {
    const given = records({ tasks: [daily('2026-12-01')] });
    expect(resolveDay(given, today, today, 'daily')).toHaveLength(1);
    expect(resolveDay(given, today, today, 'weekly')).toEqual([]);
    expect(resolveDay(given, today, today, 'monthly')).toEqual([]);
  });

  it('ignores a nonsense every-N-days rule rather than matching every day', () => {
    const given = records({ tasks: [daily('2026-12-01', { kind: 'everyNDays', n: 0 })] });
    expect(titlesOn(given, today)).toEqual([]);
  });
});

describe('view filters (R5.2-R5.4)', () => {
  const given = records({
    tasks: [
      regular('2026-12-07', { title: 'a', type: 'A' }),
      regular('2026-12-07', { title: 'b', type: 'B' }),
      regular('2026-12-07', { title: 'c', type: 'C' }),
    ],
  });

  it('daily shows A, B and C', () => {
    expect(resolveDay(given, today, today, 'daily').map((r) => r.task.title)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('weekly shows A and B', () => {
    expect(resolveDay(given, today, today, 'weekly').map((r) => r.task.title)).toEqual(['a', 'b']);
  });

  it('monthly shows A only', () => {
    expect(resolveDay(given, today, today, 'monthly').map((r) => r.task.title)).toEqual(['a']);
  });
});

describe('order (R4.6)', () => {
  it('runs A then B then C, ignoring kind', () => {
    const given = records({
      tasks: [
        regular('2026-12-07', { title: 'regular C', type: 'C' }),
        carryon('2026-12-07', { title: 'carry-on A', type: 'A' }),
        regular('2026-12-07', { title: 'regular B', type: 'B' }),
        carryon('2026-12-07', { title: 'carry-on C', type: 'C' }),
        regular('2026-12-07', { title: 'regular A', type: 'A' }),
      ],
    });

    expect(titlesOn(given, today)).toEqual([
      'carry-on A',
      'regular A',
      'regular B',
      'regular C',
      'carry-on C',
    ]);
  });

  it('puts the newest last within a type', () => {
    const given = records({
      tasks: [
        regular('2026-12-07', { title: 'second', createdAt: '2026-12-07T09:00:00.000Z' }),
        regular('2026-12-07', { title: 'first', createdAt: '2026-12-07T08:00:00.000Z' }),
        regular('2026-12-07', { title: 'third', createdAt: '2026-12-07T10:00:00.000Z' }),
      ],
    });
    expect(titlesOn(given, today)).toEqual(['first', 'second', 'third']);
  });

  it('pins daily below everything, even below a regular C', () => {
    const given = records({
      tasks: [
        daily('2026-12-01', { kind: 'everyDay' }, { title: 'the daily one' }),
        regular('2026-12-07', { title: 'regular C', type: 'C' }),
      ],
    });
    expect(titlesOn(given, today)).toEqual(['regular C', 'the daily one']);
  });

  it('breaks a createdAt tie the same way every time', () => {
    const tie = '2026-12-07T08:00:00.000Z';
    const given = records({
      tasks: [
        regular('2026-12-07', { id: 'zzz', title: 'z', createdAt: tie }),
        regular('2026-12-07', { id: 'aaa', title: 'a', createdAt: tie }),
      ],
    });
    expect(titlesOn(given, today)).toEqual(['a', 'z']);
    expect(titlesOn(given, today)).toEqual(titlesOn(given, today));
  });
});

describe('subtasks', () => {
  it('attaches them in position order', () => {
    const task = regular('2026-12-07');
    const given = records({
      tasks: [task],
      subtasks: [
        subtask(task.id, 2, { title: 'third' }),
        subtask(task.id, 0, { title: 'first' }),
        subtask(task.id, 1, { title: 'second' }),
      ],
    });
    expect(resolveDay(given, today, today, 'daily')[0]?.subtasks.map((s) => s.subtask.title)).toEqual(
      ['first', 'second', 'third'],
    );
  });

  it('leaves out a soft-deleted subtask', () => {
    const task = regular('2026-12-07');
    const given = records({
      tasks: [task],
      subtasks: [subtask(task.id, 0, { deletedAt: '2026-12-07T09:00:00.000Z' })],
    });
    expect(resolveDay(given, today, today, 'daily')[0]?.subtasks).toEqual([]);
  });

  it('never attaches another task’s subtasks', () => {
    const mine = regular('2026-12-07', { title: 'mine' });
    const theirs = regular('2026-12-07', { title: 'theirs' });
    const given = records({
      tasks: [mine, theirs],
      subtasks: [subtask(theirs.id, 0, { title: 'not mine' })],
    });
    const resolved = resolveDay(given, today, today, 'daily');
    expect(resolved.find((r) => r.task.title === 'mine')?.subtasks).toEqual([]);
    expect(resolved.find((r) => r.task.title === 'theirs')?.subtasks).toHaveLength(1);
  });

  it('reads a done date under a regular parent', () => {
    const task = regular('2026-12-07');
    const given = records({
      tasks: [task],
      subtasks: [subtask(task.id, 0, { doneDate: '2026-12-07' })],
    });
    expect(resolveDay(given, today, today, 'daily')[0]?.subtasks[0]?.done).toBe(true);
  });

  it('resets with each daily occurrence (R6.8)', () => {
    const task = daily('2026-12-05');
    const step = subtask(task.id, 0);
    const given = records({
      tasks: [task],
      subtasks: [step],
      subtaskTicks: [subtaskTick(step.id, '2026-12-06')],
    });

    expect(resolveDay(given, d('2026-12-06'), today, 'daily')[0]?.subtasks[0]?.done).toBe(true);
    expect(resolveDay(given, today, today, 'daily')[0]?.subtasks[0]?.done).toBe(false);
  });
});

describe('soft deletes', () => {
  it('leaves out a deleted task on every date', () => {
    const given = records({
      tasks: [
        regular('2026-12-07', { deletedAt: '2026-12-07T09:00:00.000Z' }),
        daily('2026-12-01', { kind: 'everyDay' }, { deletedAt: '2026-12-07T09:00:00.000Z' }),
        carryon('2026-12-02', { deletedAt: '2026-12-07T09:00:00.000Z' }),
      ],
    });
    expect(datesItAppearsOn(given)).toEqual([]);
  });
});

describe('an empty day', () => {
  it('is an empty list, not an error', () => {
    expect(resolveDay(records({}), today, today, 'daily')).toEqual([]);
  });
});
