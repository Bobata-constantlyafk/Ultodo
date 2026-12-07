import { describe, expect, it } from 'vitest';
import { isISODate, toISODate } from './types';

describe('isISODate', () => {
  it('accepts a real calendar date', () => {
    expect(isISODate('2026-12-07')).toBe(true);
  });

  it('accepts a leap day in a leap year', () => {
    expect(isISODate('2024-02-29')).toBe(true);
  });

  it('rejects a leap day in a common year', () => {
    expect(isISODate('2026-02-29')).toBe(false);
  });

  it('rejects a day that overflows its month', () => {
    expect(isISODate('2026-04-31')).toBe(false);
  });

  it('rejects an out-of-range month', () => {
    expect(isISODate('2026-13-01')).toBe(false);
  });

  it.each(['2026-1-7', '20261207', '2026-12-07T00:00:00Z', '', 'today'])(
    'rejects the wrong shape: %s',
    (value) => {
      expect(isISODate(value)).toBe(false);
    },
  );
});

describe('toISODate', () => {
  it('returns the same string when it is a calendar date', () => {
    expect(toISODate('2026-12-07')).toBe('2026-12-07');
  });

  it('throws on anything else', () => {
    expect(() => toISODate('2026-02-30')).toThrow(RangeError);
  });
});
