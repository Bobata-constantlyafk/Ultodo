// The domain. Every field below traces to a rule in docs/SPEC.md.

declare const isoDateBrand: unique symbol;

// A calendar date, never a moment in time (R2.7). Format YYYY-MM-DD.
export type ISODate = string & { readonly [isoDateBrand]: true };

const isoDateShape = /^\d{4}-\d{2}-\d{2}$/;

export function isISODate(value: string): value is ISODate {
  if (!isoDateShape.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function toISODate(value: string): ISODate {
  if (!isISODate(value)) throw new RangeError(`Not a calendar date: ${value}`);
  return value;
}

// An instant, used only for sync ordering and audit. Not a task's date.
export type Timestamp = string;

// R4.1 — ordered by importance, A beats B beats C.
export type TaskType = 'A' | 'B' | 'C';

// R3.1, R3.3, R3.9.
export type TaskKind = 'regular' | 'carryon' | 'daily';

// ISO weekday, Monday = 1 (R5.26).
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

// R3.16 — the three repeat rules, all of v1.
export type RepeatRule =
  | { kind: 'everyDay' }
  | { kind: 'weekdays'; days: Weekday[] }
  | { kind: 'everyNDays'; n: number };

export type View = 'daily' | 'weekly' | 'monthly';

export type ThemeName = 'synthwave' | 'chrome';
export type ColorMode = 'light' | 'dark' | 'system';

// Carried by every user-owned row: sync needs a soft delete to propagate a
// deletion and a timestamp to resolve a conflict.
export interface Synced {
  updatedAt: Timestamp;
  deletedAt: Timestamp | null;
}

interface TaskBase extends Synced {
  id: string;
  userId: string;
  title: string;
  description: string; // R8.1 — empty when unset, never shown in a list (R8.2)
  createdAt: Timestamp; // R4.6 — within a type, newest last
}

// R3.1 — stays on its date forever, finished or not.
export interface RegularTask extends TaskBase {
  kind: 'regular';
  type: TaskType;
  date: ISODate;
  doneDate: ISODate | null;
}

// R3.3–R3.7 — placed on a day, resolved onto today while unfinished, settles on
// the day it was completed. Never stores a "current" date.
export interface CarryOnTask extends TaskBase {
  kind: 'carryon';
  type: TaskType;
  placedDate: ISODate;
  doneDate: ISODate | null;
}

// R3.9–R3.13 — one row plus a rule, never a row per day. endDate is set by Stop.
export interface DailyTask extends TaskBase {
  kind: 'daily';
  type: 'C'; // R3.19 — always C, enforced at the type level
  repeat: RepeatRule;
  startDate: ISODate;
  endDate: ISODate | null;
}

export type Task = RegularTask | CarryOnTask | DailyTask;

// R6.1–R6.3 — one level, text and a tick.
export interface Subtask extends Synced {
  id: string;
  taskId: string;
  title: string;
  position: number;
  doneDate: ISODate | null;
  // R6.9 — set when the parent's tick did it, so unticking the parent undoes
  // exactly those and leaves hand-ticked subtasks alone.
  tickedByParent: boolean;
}

// One occurrence of a daily task being done (R3.10). Absence means not done;
// unticking soft-deletes so the change propagates.
export interface Tick extends Synced {
  taskId: string;
  date: ISODate;
}

// R6.8 — subtasks reset with each daily occurrence, so their ticks are per date.
// tickedByParent lives here rather than on the subtask row: under a daily parent
// each occurrence needs its own answer (R6.9).
export interface SubtaskTick extends Synced {
  subtaskId: string;
  date: ISODate;
  tickedByParent: boolean;
}

// R9.1–R9.9 — separate from tasks, a name and a plain-text body.
export interface Note extends Synced {
  id: string;
  userId: string;
  name: string;
  body: string;
}

// R10.4 — the Telegram account that signs in is the account. No password, no
// email (R10.8). timezone decides what "today" means (R2.6, R13.5).
export interface User {
  id: string;
  telegramId: string;
  displayName: string;
  timezone: string;
  theme: ThemeName;
  colorMode: ColorMode;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
