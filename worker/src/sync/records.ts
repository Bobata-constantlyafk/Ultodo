// Translation between database rows and domain records. Dates are checked here
// because the schema does not: a GLOB per column still would not catch 31 February.

import { isISODate } from '@ultodo/shared/types';
import type {
  ISODate,
  Note,
  RepeatRule,
  Subtask,
  SubtaskTick,
  Task,
  TaskType,
  Tick,
} from '@ultodo/shared/types';

export interface TaskRow {
  id: string;
  user_id: string;
  kind: string;
  type: string;
  title: string;
  description: string;
  date: string | null;
  placed_date: string | null;
  done_date: string | null;
  repeat_rule: string | null;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SubtaskRow {
  id: string;
  task_id: string;
  title: string;
  position: number;
  done_date: string | null;
  ticked_by_parent: number;
  updated_at: string;
  deleted_at: string | null;
}

export interface TickRow {
  task_id: string;
  date: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SubtaskTickRow {
  subtask_id: string;
  date: string;
  ticked_by_parent: number;
  updated_at: string;
  deleted_at: string | null;
}

export interface NoteRow {
  id: string;
  user_id: string;
  name: string;
  body: string;
  updated_at: string;
  deleted_at: string | null;
}

function asDate(value: string | null): ISODate | null {
  return value !== null && isISODate(value) ? value : null;
}

function requireDate(value: string | null): ISODate {
  const date = asDate(value);
  if (date === null) throw new RangeError(`Not a calendar date: ${value}`);
  return date;
}

export function taskFromRow(row: TaskRow): Task {
  const shared = {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };

  if (row.kind === 'daily') {
    return {
      ...shared,
      kind: 'daily',
      type: 'C',
      repeat: JSON.parse(row.repeat_rule ?? '{}') as RepeatRule,
      startDate: requireDate(row.start_date),
      endDate: asDate(row.end_date),
    };
  }

  if (row.kind === 'carryon') {
    return {
      ...shared,
      kind: 'carryon',
      type: row.type as TaskType,
      placedDate: requireDate(row.placed_date),
      doneDate: asDate(row.done_date),
    };
  }

  return {
    ...shared,
    kind: 'regular',
    type: row.type as TaskType,
    date: requireDate(row.date),
    doneDate: asDate(row.done_date),
  };
}

export function subtaskFromRow(row: SubtaskRow): Subtask {
  return {
    id: row.id,
    taskId: row.task_id,
    title: row.title,
    position: row.position,
    doneDate: asDate(row.done_date),
    tickedByParent: row.ticked_by_parent === 1,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export function tickFromRow(row: TickRow): Tick {
  return {
    taskId: row.task_id,
    date: requireDate(row.date),
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export function subtaskTickFromRow(row: SubtaskTickRow): SubtaskTick {
  return {
    subtaskId: row.subtask_id,
    date: requireDate(row.date),
    tickedByParent: row.ticked_by_parent === 1,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export function noteFromRow(row: NoteRow): Note {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    body: row.body,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export function tickId(taskId: string, date: string): string {
  return `${taskId}|${date}`;
}

// Everything a pushed record must have before it reaches SQL. The schema enforces
// the rest, so a constraint failure is reported as invalid rather than duplicated here.
export function taskIsWellFormed(task: Task): boolean {
  if (!task.id || !task.title.trim() || !task.updatedAt) return false;
  if (task.kind === 'daily') {
    return isISODate(task.startDate) && (task.endDate === null || isISODate(task.endDate));
  }
  const placed = task.kind === 'regular' ? task.date : task.placedDate;
  return isISODate(placed) && (task.doneDate === null || isISODate(task.doneDate));
}

export function subtaskIsWellFormed(subtask: Subtask): boolean {
  if (!subtask.id || !subtask.taskId || !subtask.updatedAt) return false;
  return subtask.doneDate === null || isISODate(subtask.doneDate);
}

export function noteIsWellFormed(note: Note): boolean {
  return Boolean(note.id) && Boolean(note.updatedAt);
}
