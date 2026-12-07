// The wire contract between the app and the server. Last write wins on updatedAt.
// The server holds the data; the browser store is a cache (R13.4).

import type { Note, Subtask, SubtaskTick, Synced, Task, Tick } from './types';

export const SYNC_PULL_PATH = '/sync/pull';
export const SYNC_PUSH_PATH = '/sync/push';

export interface ChangeSet {
  tasks: Task[];
  subtasks: Subtask[];
  ticks: Tick[];
  subtaskTicks: SubtaskTick[];
  notes: Note[];
}

export interface SyncPullRequest {
  since: string | null; // cursor from the previous pull, null on a first sync
}

export interface SyncPullResponse {
  changes: ChangeSet;
  cursor: string;
}

export interface SyncPushRequest {
  changes: ChangeSet;
}

export type RejectionReason = 'stale' | 'invalid' | 'forbidden';

export interface RejectedChange {
  id: string;
  reason: RejectionReason;
}

export interface SyncPushResponse {
  applied: string[];
  rejected: RejectedChange[];
}

export function emptyChangeSet(): ChangeSet {
  return { tasks: [], subtasks: [], ticks: [], subtaskTicks: [], notes: [] };
}

// Last write wins. A tie keeps what is already stored, so a retried push is a no-op.
export function incomingWins(incoming: Synced, stored: Synced): boolean {
  return incoming.updatedAt > stored.updatedAt;
}
