import { afterAll, describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  daysOfMonth,
  formatForRegion,
  monthGrid,
  parseISODate,
  startOfWeek,
  todayIn,
  weekdayOf,
} from './calendar';
import { toISODate } from './types';

// Declared locally so `shared` keeps no dependency on node types: this package
// also runs in the browser.
declare const process: { env: Record<string, string | undefined> };

const d = toISODate;
const originalTimezone = process.env.TZ;

afterAll(() => {
  process.env.TZ = originalTimezone;
});

describe('parseISODate', () => {
  it('splits a date into numbers', () => {
    expect(parseISODate(d('2026-12-07'))).toEqual({ year: 2026, month: 12, day: 7 });
  });
});

describe('addDays', () => {
  it('steps forward inside a month', () => {
    expect(addDays(d('2026-12-07'), 3)).toBe('2026-12-10');
  });

  it('steps backward across a month start', () => {
    expect(addDays(d('2026-12-01'), -1)).toBe('2026-11-30');
  });

  it('crosses a 31-day month end', () => {
    expect(addDays(d('2026-01-31'), 1)).toBe('2026-02-01');
  });

  it('crosses a 30-day month end', () => {
    expect(addDays(d('2026-04-30'), 1)).toBe('2026-05-01');
  });

  it('crosses February in a common year', () => {
    expect(addDays(d('2026-02-28'), 1)).toBe('2026-03-01');
  });

  it('crosses February in a leap year', () => {
    expect(addDays(d('2024-02-28'), 1)).toBe('2024-02-29');
    expect(addDays(d('2024-02-29'), 1)).toBe('2024-03-01');
  });

  it('crosses a year boundary in both directions', () => {
    expect(addDays(d('2026-12-31'), 1)).toBe('2027-01-01');
    expect(addDays(d('2027-01-01'), -1)).toBe('2026-12-31');
  });

  it('survives a long jump across a leap year', () => {
    expect(addDays(d('2024-01-01'), 366)).toBe('2025-01-01');
  });

  it('returns the same date for zero', () => {
    expect(addDays(d('2026-12-07'), 0)).toBe('2026-12-07');
  });

  // DST: Europe/Sofia springs forward on 2027-03-28. A local-time implementation
  // would land on the wrong day here.
  it('is unaffected by a DST transition', () => {
    expect(addDays(d('2027-03-27'), 1)).toBe('2027-03-28');
    expect(addDays(d('2027-03-28'), 1)).toBe('2027-03-29');
  });
});

describe('daysBetween', () => {
  it('counts forward', () => {
    expect(daysBetween(d('2026-12-01'), d('2026-12-08'))).toBe(7);
  });

  it('is negative backward', () => {
    expect(daysBetween(d('2026-12-08'), d('2026-12-01'))).toBe(-7);
  });

  it('is zero for the same date', () => {
    expect(daysBetween(d('2026-12-07'), d('2026-12-07'))).toBe(0);
  });

  it('counts a leap year as 366 days', () => {
    expect(daysBetween(d('2024-01-01'), d('2025-01-01'))).toBe(366);
  });

  it('counts whole days across a DST transition', () => {
    expect(daysBetween(d('2027-03-27'), d('2027-03-29'))).toBe(2);
  });
});

describe('weekdayOf', () => {
  it('numbers Monday as 1 and Sunday as 7', () => {
    expect(weekdayOf(d('2026-12-07'))).toBe(1); // a Monday
    expect(weekdayOf(d('2026-12-13'))).toBe(7); // the Sunday after
  });
});

describe('startOfWeek', () => {
  it('returns the same date when it is already Monday', () => {
    expect(startOfWeek(d('2026-12-07'))).toBe('2026-12-07');
  });

  it('walks back to Monday from a Sunday', () => {
    expect(startOfWeek(d('2026-12-13'))).toBe('2026-12-07');
  });

  it('crosses a month boundary backwards', () => {
    expect(startOfWeek(d('2026-12-02'))).toBe('2026-11-30');
  });

  it('crosses a year boundary backwards', () => {
    expect(startOfWeek(d('2027-01-01'))).toBe('2026-12-28');
  });
});

describe('daysOfMonth', () => {
  it('gives 31 days for December', () => {
    const days = daysOfMonth(2026, 12);
    expect(days).toHaveLength(31);
    expect(days[0]).toBe('2026-12-01');
    expect(days[30]).toBe('2026-12-31');
  });

  it('gives 28 days for February in a common year', () => {
    expect(daysOfMonth(2026, 2)).toHaveLength(28);
  });

  it('gives 29 days for February in a leap year', () => {
    expect(daysOfMonth(2024, 2)).toHaveLength(29);
  });

  it('gives 28 days for February in 1900, which is not a leap year', () => {
    expect(daysOfMonth(1900, 2)).toHaveLength(28);
  });

  it('gives 29 days for February in 2000, which is', () => {
    expect(daysOfMonth(2000, 2)).toHaveLength(29);
  });

  it('rejects a month outside 1-12', () => {
    expect(() => daysOfMonth(2026, 0)).toThrow(RangeError);
    expect(() => daysOfMonth(2026, 13)).toThrow(RangeError);
  });
});

describe('monthGrid', () => {
  it('places every date in its weekday column', () => {
    for (const week of monthGrid(2026, 12)) {
      week.forEach((cell, index) => {
        if (cell) expect(weekdayOf(cell)).toBe(index + 1);
      });
    }
  });

  it('pads with null and never borrows a neighbouring month', () => {
    // 2026-11-01 is a Sunday, so the first week needs six leading nulls.
    const weeks = monthGrid(2026, 11);
    expect(weeks[0]?.slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(weeks[0]?.[6]).toBe('2026-11-01');
    expect(weeks.flat().filter((cell) => cell !== null)).toHaveLength(30);
  });

  it('returns whole weeks of seven', () => {
    for (const week of monthGrid(2026, 2)) expect(week).toHaveLength(7);
  });

  it('needs no padding when a month starts on Monday and fills whole weeks', () => {
    // June 2026 starts on a Monday and has 30 days: 4 full weeks + 2 days.
    const weeks = monthGrid(2026, 6);
    expect(weeks[0]?.[0]).toBe('2026-06-01');
    expect(weeks.at(-1)?.slice(2)).toEqual([null, null, null, null, null]);
  });
});

describe('todayIn', () => {
  const instant = new Date('2026-12-07T23:30:00.000Z');

  it('is still the 7th in UTC', () => {
    expect(todayIn('UTC', instant)).toBe('2026-12-07');
  });

  it('is already the 8th in Sofia, two hours ahead', () => {
    expect(todayIn('Europe/Sofia', instant)).toBe('2026-12-08');
  });

  it('is still the 7th in New York, five hours behind', () => {
    expect(todayIn('America/New_York', instant)).toBe('2026-12-07');
  });

  it('is the 8th in Kiritimati, fourteen hours ahead', () => {
    expect(todayIn('Pacific/Kiritimati', instant)).toBe('2026-12-08');
  });
});

describe('formatForRegion', () => {
  it('shows the stored day, not a shifted one', () => {
    expect(formatForRegion(d('2026-12-07'), { day: 'numeric', month: 'long' }, 'en-GB')).toBe(
      '7 December',
    );
  });

  it('follows the given locale', () => {
    expect(formatForRegion(d('2026-12-07'), { day: 'numeric', month: 'long' }, 'bg-BG')).toContain(
      'декември',
    );
  });
});

// The proof the contract asks for: every pure function gives the same answer
// wherever the machine thinks it is. Node re-reads process.env.TZ, so these are
// real timezone switches, not mocks.
describe('timezone invariance', () => {
  const zones = ['UTC', 'Pacific/Kiritimati', 'Pacific/Niue', 'Europe/Sofia', 'Asia/Kathmandu'];

  function snapshot(): string {
    return JSON.stringify({
      addDays: addDays(d('2026-12-31'), 1),
      addDaysBack: addDays(d('2026-01-01'), -1),
      leap: addDays(d('2024-02-28'), 1),
      between: daysBetween(d('2026-01-01'), d('2026-12-31')),
      weekday: weekdayOf(d('2026-12-07')),
      weekStart: startOfWeek(d('2026-12-13')),
      month: daysOfMonth(2026, 2).length,
      grid: monthGrid(2026, 11).flat(),
      parsed: parseISODate(d('2026-12-07')),
    });
  }

  it('gives one answer in every timezone', () => {
    process.env.TZ = 'UTC';
    const expected = snapshot();

    for (const zone of zones) {
      process.env.TZ = zone;
      expect(snapshot(), `differs in ${zone}`).toBe(expected);
    }
  });

  it('would have caught a local-time implementation', () => {
    // Guard on the guard: the switch above is only a proof if TZ actually bites.
    process.env.TZ = 'UTC';
    const utc = new Date(2026, 11, 7, 12).toISOString();
    process.env.TZ = 'Pacific/Kiritimati';
    expect(new Date(2026, 11, 7, 12).toISOString()).not.toBe(utc);
  });
});
