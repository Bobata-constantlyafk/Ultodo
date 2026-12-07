// How many occurrences in a row a daily task has been done. Feeds the reward
// moments (R11, Q6) and the weekly dot row (R5.14).

import { addDays } from './calendar';
import { occursOn } from './day';
import type { DailyTask, ISODate, Tick } from './types';

// Walks the rule's own occurrences, not calendar days: a Monday-only task is not
// broken by an untouched Tuesday. Today counts as grace rather than a miss,
// because the day is not over yet.
function previousOccurrence(task: DailyTask, before: ISODate): ISODate | null {
  let date = addDays(before, -1);
  while (date >= task.startDate) {
    if (occursOn(task, date)) return date;
    date = addDays(date, -1);
  }
  return null;
}

function latestOccurrence(task: DailyTask, onOrBefore: ISODate): ISODate | null {
  if (occursOn(task, onOrBefore)) return onOrBefore;
  return previousOccurrence(task, onOrBefore);
}

export function streakFor(task: DailyTask, ticks: Tick[], today: ISODate): number {
  const ticked = new Set(
    ticks
      .filter((tick) => tick.taskId === task.id && tick.deletedAt === null)
      .map((tick) => tick.date),
  );

  let date = latestOccurrence(task, today);
  let streak = 0;

  while (date !== null) {
    if (ticked.has(date)) streak += 1;
    else if (date !== today) break; // a real miss ends it, silently
    date = previousOccurrence(task, date);
  }

  return streak;
}
