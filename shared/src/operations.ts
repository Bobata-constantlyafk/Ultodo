// Multi-record task rules, as pure functions returning what to write. The app and
// the bot both call these, so neither owns a copy of the behaviour, and nothing in
// the persistence layer needs to know a cascade exists.

import type { TaskRecords } from './storage';
import type { ISODate, Subtask, SubtaskTick, Task, Timestamp } from './types';

export interface TickRequest {
  task: Task;
  subtasks: Subtask[];
  subtaskTicks: SubtaskTick[];
  date: ISODate;
  done: boolean;
  at: Timestamp;
}

function noWrites(): TaskRecords {
  return { tasks: [], subtasks: [], ticks: [], subtaskTicks: [] };
}

// R6.5, R6.9 — ticking a parent ticks its open subtasks and remembers which ones
// it touched; unticking undoes exactly those and leaves hand-ticked ones alone, so
// an accidental tick is fully reversible. R6.6 holds by omission: nothing here
// writes a parent in response to a subtask.
export function tickTask(request: TickRequest): TaskRecords {
  const { task, date, done, at } = request;
  const writes = noWrites();

  if (task.kind === 'daily') {
    writes.ticks.push({ taskId: task.id, date, updatedAt: at, deletedAt: done ? null : at });
  } else {
    writes.tasks.push({ ...task, doneDate: done ? date : null, updatedAt: at });
  }

  const children = request.subtasks.filter(
    (subtask) => subtask.taskId === task.id && subtask.deletedAt === null,
  );

  for (const child of children) {
    if (task.kind === 'daily') {
      const existing = request.subtaskTicks.find(
        (tick) => tick.subtaskId === child.id && tick.date === date,
      );
      const alreadyDone = existing !== undefined && existing.deletedAt === null;

      if (done && !alreadyDone) {
        writes.subtaskTicks.push({
          subtaskId: child.id,
          date,
          tickedByParent: true,
          updatedAt: at,
          deletedAt: null,
        });
      } else if (!done && alreadyDone && existing.tickedByParent) {
        writes.subtaskTicks.push({ ...existing, tickedByParent: false, updatedAt: at, deletedAt: at });
      }
      continue;
    }

    const alreadyDone = child.doneDate !== null;
    if (done && !alreadyDone) {
      writes.subtasks.push({ ...child, doneDate: date, tickedByParent: true, updatedAt: at });
    } else if (!done && alreadyDone && child.tickedByParent) {
      writes.subtasks.push({ ...child, doneDate: null, tickedByParent: false, updatedAt: at });
    }
  }

  return writes;
}
