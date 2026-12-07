// What is on a given day. The app and the Telegram bot both read this module; if
// they ever disagreed about today, the app would be lying to the user.
//
// Nothing here mutates or stores. Placement is derived from a task plus the date
// being looked at, which is why no row is ever rewritten at midnight (DECISIONS #6).

import { daysBetween, weekdayOf } from './calendar';
import type { TaskRecords } from './storage';
import type { DailyTask, ISODate, RepeatRule, Subtask, Task, TaskType, View } from './types';

export interface ResolvedSubtask {
  subtask: Subtask;
  done: boolean;
}

export interface ResolvedTask {
  task: Task;
  date: ISODate;
  done: boolean;
  missed: boolean; // unfinished on a day already past (R5.21)
  subtasks: ResolvedSubtask[];
}

// R5.2-R5.4 — zooming out drops the noise.
const typesByView: Record<View, readonly TaskType[]> = {
  daily: ['A', 'B', 'C'],
  weekly: ['A', 'B'],
  monthly: ['A'],
};

const rankByType: Record<TaskType, number> = { A: 0, B: 1, C: 2 };

function tickKey(ownerId: string, date: ISODate): string {
  return `${ownerId}|${date}`;
}

function repeatMatches(rule: RepeatRule, startDate: ISODate, date: ISODate): boolean {
  switch (rule.kind) {
    case 'everyDay':
      return true;
    case 'weekdays':
      return rule.days.includes(weekdayOf(date));
    case 'everyNDays':
      return rule.n >= 1 && daysBetween(startDate, date) % rule.n === 0;
  }
}

// R3.9-R3.12 — from its start date until Stop, on every date the rule matches.
// Exported so streaks walk the same rule the views do, never a second copy of it.
export function occursOn(task: DailyTask, date: ISODate): boolean {
  if (date < task.startDate) return false;
  if (task.endDate !== null && date > task.endDate) return false;
  return repeatMatches(task.repeat, task.startDate, date);
}

function appearsOn(task: Task, date: ISODate, today: ISODate): boolean {
  switch (task.kind) {
    case 'regular':
      // R3.1 — its own date, forever.
      return task.date === date;
    case 'carryon':
      // R3.5, R3.6 — unfinished it is only ever today's job, never shown in
      // advance and never left behind on the day it was placed. Finished, it
      // settles on the day it was completed.
      return task.doneDate === null ? date === today : task.doneDate === date;
    case 'daily':
      return occursOn(task, date);
  }
}

interface DayContext {
  date: ISODate;
  today: ISODate;
  subtasksByTask: Map<string, Subtask[]>;
  tickedTasks: Set<string>;
  tickedSubtasks: Set<string>;
}

function isTaskDone(task: Task, context: DayContext): boolean {
  // A daily task has no single done flag: each occurrence is its own tick.
  if (task.kind === 'daily') return context.tickedTasks.has(tickKey(task.id, context.date));
  return task.doneDate !== null;
}

function isSubtaskDone(subtask: Subtask, parent: Task, context: DayContext): boolean {
  // R6.8 — subtasks reset with each daily occurrence.
  if (parent.kind === 'daily') return context.tickedSubtasks.has(tickKey(subtask.id, context.date));
  return subtask.doneDate !== null;
}

function resolveTask(task: Task, context: DayContext): ResolvedTask {
  const done = isTaskDone(task, context);
  const subtasks = (context.subtasksByTask.get(task.id) ?? []).map((subtask) => ({
    subtask,
    done: isSubtaskDone(subtask, task, context),
  }));

  return {
    task,
    date: context.date,
    done,
    missed: !done && context.date < context.today,
    subtasks,
  };
}

// R4.6 — A before B before C across the whole day, newest last within a type,
// daily pinned below everything. Id breaks a tie so the order never flickers.
function byPlacement(left: ResolvedTask, right: ResolvedTask): number {
  const dailyLast = Number(left.task.kind === 'daily') - Number(right.task.kind === 'daily');
  if (dailyLast !== 0) return dailyLast;

  const byType = rankByType[left.task.type] - rankByType[right.task.type];
  if (byType !== 0) return byType;

  if (left.task.createdAt !== right.task.createdAt) {
    return left.task.createdAt < right.task.createdAt ? -1 : 1;
  }
  return left.task.id < right.task.id ? -1 : 1;
}

function groupSubtasks(subtasks: Subtask[]): Map<string, Subtask[]> {
  const grouped = new Map<string, Subtask[]>();
  for (const subtask of subtasks) {
    if (subtask.deletedAt !== null) continue;
    const siblings = grouped.get(subtask.taskId);
    if (siblings) siblings.push(subtask);
    else grouped.set(subtask.taskId, [subtask]);
  }
  for (const siblings of grouped.values()) siblings.sort((a, b) => a.position - b.position);
  return grouped;
}

export function resolveDay(
  records: TaskRecords,
  date: ISODate,
  today: ISODate,
  view: View,
): ResolvedTask[] {
  const context: DayContext = {
    date,
    today,
    subtasksByTask: groupSubtasks(records.subtasks),
    tickedTasks: new Set(
      records.ticks
        .filter((tick) => tick.deletedAt === null)
        .map((tick) => tickKey(tick.taskId, tick.date)),
    ),
    tickedSubtasks: new Set(
      records.subtaskTicks
        .filter((tick) => tick.deletedAt === null)
        .map((tick) => tickKey(tick.subtaskId, tick.date)),
    ),
  };

  const visibleTypes = typesByView[view];

  return records.tasks
    .filter((task) => task.deletedAt === null)
    .filter((task) => visibleTypes.includes(task.type))
    .filter((task) => appearsOn(task, date, today))
    .map((task) => resolveTask(task, context))
    .sort(byPlacement);
}
