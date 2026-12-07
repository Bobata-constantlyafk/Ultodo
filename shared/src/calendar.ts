// Calendar-date maths. Every function here works in UTC, which has no DST and no
// offset, so no result depends on where the machine is (R2.7, DECISIONS #5).
// The ISODate brand and toISODate live in types.ts, the one way into the type.

import { toISODate, type ISODate, type Weekday } from './types';

export interface CalendarDate {
  year: number;
  month: number; // 1-12
  day: number;
}

const msPerDay = 86_400_000;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function isoFrom(year: number, month: number, day: number): ISODate {
  return toISODate(`${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`);
}

function utcOf(date: ISODate): number {
  const { year, month, day } = parseISODate(date);
  return Date.UTC(year, month - 1, day);
}

function fromUtc(ms: number): ISODate {
  return toISODate(new Date(ms).toISOString().slice(0, 10));
}

export function parseISODate(date: ISODate): CalendarDate {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUtc(utcOf(date) + days * msPerDay);
}

// Signed: negative when `to` is earlier. Carry-on day counts and every-N-days
// rules both need it.
export function daysBetween(from: ISODate, to: ISODate): number {
  return (utcOf(to) - utcOf(from)) / msPerDay;
}

// Monday = 1 (R5.26, ISO-8601).
export function weekdayOf(date: ISODate): Weekday {
  const sundayFirst = new Date(utcOf(date)).getUTCDay();
  return (sundayFirst === 0 ? 7 : sundayFirst) as Weekday;
}

// The Monday of the week containing `date` (R5.26).
export function startOfWeek(date: ISODate): ISODate {
  return addDays(date, 1 - weekdayOf(date));
}

export function daysOfMonth(year: number, month: number): ISODate[] {
  if (month < 1 || month > 12) throw new RangeError(`Not a month: ${month}`);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days: ISODate[] = [];
  for (let day = 1; day <= lastDay; day += 1) days.push(isoFrom(year, month, day));
  return days;
}

// Monday-first weeks covering the month. null pads the days belonging to the
// neighbouring months, so a view never renders a date it does not own (R5.8).
export function monthGrid(year: number, month: number): Array<Array<ISODate | null>> {
  const days = daysOfMonth(year, month);
  const first = days[0];
  if (!first) return [];

  const cells: Array<ISODate | null> = new Array<ISODate | null>(weekdayOf(first) - 1).fill(null);
  cells.push(...days);
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: Array<Array<ISODate | null>> = [];
  for (let start = 0; start < cells.length; start += 7) weeks.push(cells.slice(start, start + 7));
  return weeks;
}

// What "today" is for a user, from their stored timezone. The app and the bot both
// call this, which is why it is here and not in either of them (R2.6, R13.5).
export function todayIn(timezone: string, now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const valueOf = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return toISODate(`${valueOf('year')}-${valueOf('month')}-${valueOf('day')}`);
}

// Formats the calendar date itself. timeZone is pinned to UTC so the displayed day
// is the stored day; the locale is the phone's unless one is given (R5.26).
export function formatForRegion(
  date: ISODate,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
  locale?: string,
): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    new Date(utcOf(date)),
  );
}
