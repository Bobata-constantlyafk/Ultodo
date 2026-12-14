// The only data surface the app and the bot may import. Nothing here names a
// storage mechanism: swapping IndexedDB, D1 or anything else touches one adapter.

import type { ISODate, Note, Subtask, SubtaskTick, Task, Tick, User } from './types';

export interface DateSpan {
  from: ISODate;
  to: ISODate;
}

// Raw records for a span. Placement onto days is computed, never stored
// (DECISIONS #6), so the store hands these to the day-resolution rule as they are.
export interface TaskRecords {
  tasks: Task[];
  subtasks: Subtask[];
  ticks: Tick[];
  subtaskTicks: SubtaskTick[];
}

export interface TaskStore {
  loadSpan(span: DateSpan): Promise<TaskRecords>;
  getTask(taskId: string): Promise<Task | null>;

  saveTask(task: Task): Promise<void>;
  deleteTask(taskId: string): Promise<void>;

  // Kind-aware on purpose: a regular or carry-on task records the day it was
  // completed, a daily task records a tick on that date. Callers never branch.
  setTaskDone(taskId: string, date: ISODate, done: boolean): Promise<void>;

  // Writes a bundle of records in one go. A parent tick changes the parent and
  // every subtask it touched, and a half-applied tick is worse than none.
  applyWrites(writes: TaskRecords): Promise<void>;

  saveSubtask(subtask: Subtask): Promise<void>;
  deleteSubtask(subtaskId: string): Promise<void>;
  setSubtaskDone(subtaskId: string, date: ISODate, done: boolean): Promise<void>;
}

// Notes are independent of tasks (R9.1) and change for their own reasons.
export interface NoteStore {
  listNotes(): Promise<Note[]>;
  getNote(noteId: string): Promise<Note | null>;
  saveNote(note: Note): Promise<void>;
  deleteNote(noteId: string): Promise<void>;
}

// The shape of an R10.7 export, so every adapter writes the same file.
export interface ExportedData {
  user: User | null;
  tasks: Task[];
  subtasks: Subtask[];
  ticks: Tick[];
  subtaskTicks: SubtaskTick[];
  notes: Note[];
}

export interface AccountStore {
  getUser(): Promise<User | null>;
  saveUser(user: User): Promise<void>;
  exportAll(): Promise<string>; // JSON of ExportedData (R10.7)
}

// Everything one pull delivered.
export interface RemoteRecords extends TaskRecords {
  notes: Note[];
}

// What an adapter implements.
export interface UltodoStore extends TaskStore, NoteStore, AccountStore {
  // Records that arrived from the server. Unlike applyWrites these must not be
  // queued for sending, or a pull would push the server its own rows back.
  applyRemote(records: RemoteRecords): Promise<void>;
}
