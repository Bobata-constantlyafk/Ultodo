import { describe, expect, it } from 'vitest';
import { streakFor } from './streaks';
import { toISODate } from './types';
import type { DailyTask, RepeatRule, Tick } from './types';

const d = toISODate;
const today = d('2026-12-07'); // a Monday
const stamp = '2026-12-07T08:00:00.000Z';

function daily(startDate: string, repeat: RepeatRule = { kind: 'everyDay' }, endDate?: string): DailyTask {
  return {
    kind: 'daily',
    id: 'task',
    userId: 'u1',
    title: 'stretch',
    description: '',
    type: 'C',
    repeat,
    startDate: d(startDate),
    endDate: endDate === undefined ? null : d(endDate),
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
  };
}

function ticks(dates: string[], taskId = 'task'): Tick[] {
  return dates.map((date) => ({ taskId, date: d(date), updatedAt: stamp, deletedAt: null }));
}

describe('every day', () => {
  const task = daily('2026-12-01');

  it('counts an unbroken run ending today', () => {
    const done = ticks(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']);
    expect(streakFor(task, done, today)).toBe(5);
  });

  it('keeps the run alive when today is not ticked yet', () => {
    const done = ticks(['2026-12-04', '2026-12-05', '2026-12-06']);
    expect(streakFor(task, done, today)).toBe(3);
  });

  it('is 1 for a single tick today', () => {
    expect(streakFor(task, ticks(['2026-12-07']), today)).toBe(1);
  });

  it('is 0 with no ticks at all', () => {
    expect(streakFor(task, [], today)).toBe(0);
  });

  it('returns 0 silently when the run is broken', () => {
    // Ticked up to the 4th, then nothing. Yesterday is a real miss.
    const done = ticks(['2026-12-02', '2026-12-03', '2026-12-04']);
    expect(streakFor(task, done, today)).toBe(0);
  });

  it('counts only back to the gap, not through it', () => {
    const done = ticks(['2026-12-02', '2026-12-03', '2026-12-06', '2026-12-07']);
    expect(streakFor(task, done, today)).toBe(2);
  });

  it('stops at the start date rather than walking forever', () => {
    const started = daily('2026-12-05');
    const done = ticks(['2026-12-05', '2026-12-06', '2026-12-07']);
    expect(streakFor(started, done, today)).toBe(3);
  });

  it('counts across a month boundary', () => {
    const task2 = daily('2026-11-25');
    const done = ticks(['2026-11-29', '2026-11-30', '2026-12-01']);
    expect(streakFor(task2, done, d('2026-12-01'))).toBe(3);
  });
});

describe('chosen weekdays', () => {
  const mondays = daily('2026-11-01', { kind: 'weekdays', days: [1] });

  it('a missed Tuesday does not break a Monday-only streak', () => {
    const done = ticks(['2026-11-23', '2026-11-30', '2026-12-07']);
    expect(streakFor(mondays, done, today)).toBe(3);
  });

  it('stays alive mid-week after a ticked Monday', () => {
    const done = ticks(['2026-11-30', '2026-12-07']);
    expect(streakFor(mondays, done, d('2026-12-10'))).toBe(2); // a Thursday
  });

  it('breaks when a Monday itself is skipped', () => {
    const done = ticks(['2026-11-16', '2026-11-23', '2026-12-07']);
    expect(streakFor(mondays, done, today)).toBe(1); // the 30th was missed
  });

  it('counts two chosen days as separate occurrences', () => {
    const monThu = daily('2026-12-01', { kind: 'weekdays', days: [1, 4] });
    const done = ticks(['2026-12-03', '2026-12-07']); // Thursday, then Monday
    expect(streakFor(monThu, done, today)).toBe(2);
  });

  it('is 0 when a chosen day in between was missed', () => {
    const monThu = daily('2026-12-01', { kind: 'weekdays', days: [1, 4] });
    const done = ticks(['2026-12-03']); // Thursday only, Monday the 7th open
    expect(streakFor(monThu, done, d('2026-12-10'))).toBe(0);
  });
});

describe('every N days', () => {
  const everyThree = daily('2026-11-28', { kind: 'everyNDays', n: 3 });

  it('counts occurrences, not days', () => {
    const done = ticks(['2026-12-01', '2026-12-04', '2026-12-07']);
    expect(streakFor(everyThree, done, today)).toBe(3);
  });

  it('ignores ticks on dates the rule does not match', () => {
    const done = ticks(['2026-12-05', '2026-12-06', '2026-12-07']);
    expect(streakFor(everyThree, done, today)).toBe(1);
  });

  it('breaks on a missed occurrence', () => {
    const done = ticks(['2026-12-01', '2026-12-07']);
    expect(streakFor(everyThree, done, today)).toBe(1); // the 4th was missed
  });
});

describe('edges', () => {
  it('ignores a soft-deleted tick', () => {
    const task = daily('2026-12-01');
    const done = ticks(['2026-12-06', '2026-12-07']);
    const removed = done.map((tick) =>
      tick.date === '2026-12-07' ? { ...tick, deletedAt: stamp } : tick,
    );
    expect(streakFor(task, removed, today)).toBe(1);
  });

  it('ignores ticks belonging to another task', () => {
    const task = daily('2026-12-01');
    const other = ticks(['2026-12-05', '2026-12-06', '2026-12-07'], 'someone-else');
    expect(streakFor(task, other, today)).toBe(0);
  });

  it('counts a stopped task up to the day it stopped', () => {
    const stopped = daily('2026-12-01', { kind: 'everyDay' }, '2026-12-05');
    const done = ticks(['2026-12-03', '2026-12-04', '2026-12-05']);
    expect(streakFor(stopped, done, today)).toBe(3);
  });

  it('is 0 before the task has started', () => {
    const future = daily('2027-01-01');
    expect(streakFor(future, ticks(['2027-01-01']), today)).toBe(0);
  });

  it('is 0 for a rule that matches nothing', () => {
    const broken = daily('2026-12-01', { kind: 'everyNDays', n: 0 });
    expect(streakFor(broken, ticks(['2026-12-07']), today)).toBe(0);
  });
});
