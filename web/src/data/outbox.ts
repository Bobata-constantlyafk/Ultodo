// Every local write appends here. The sync engine drains it; until then the record
// is already readable locally, so the app works offline (DECISIONS #16).

import { emptyChangeSet } from '@ultodo/shared/sync';
import type { ChangeSet } from '@ultodo/shared/sync';
import type { Note, Subtask, SubtaskTick, Task, Tick, Timestamp } from '@ultodo/shared/types';

export type OutboxKind = 'task' | 'subtask' | 'tick' | 'subtaskTick' | 'note';

interface Pending<K extends OutboxKind, R> {
  kind: K;
  recordId: string;
  record: R;
}

// A union rather than a kind plus a widened record, so nothing here needs a cast.
export type PendingWrite =
  | Pending<'task', Task>
  | Pending<'subtask', Subtask>
  | Pending<'tick', Tick>
  | Pending<'subtaskTick', SubtaskTick>
  | Pending<'note', Note>;

export type OutboxEntry = PendingWrite & { seq: number; queuedAt: Timestamp };

export const outboxStoreName = 'outbox';

// Appends inside a transaction the caller already owns, so the local write and its
// outbox entry land together or not at all.
export function enqueue(transaction: IDBTransaction, write: PendingWrite): void {
  transaction.objectStore(outboxStoreName).add({ ...write, queuedAt: new Date().toISOString() });
}

// Only the newest version of each record is worth sending: the server resolves by
// updatedAt, so an older copy of the same row would lose anyway.
export function changeSetFrom(entries: OutboxEntry[]): ChangeSet {
  const newest = new Map<string, OutboxEntry>();
  for (const entry of entries) {
    const key = `${entry.kind}|${entry.recordId}`;
    const held = newest.get(key);
    if (!held || held.seq < entry.seq) newest.set(key, entry);
  }

  const changes = emptyChangeSet();
  for (const entry of newest.values()) {
    switch (entry.kind) {
      case 'task':
        changes.tasks.push(entry.record);
        break;
      case 'subtask':
        changes.subtasks.push(entry.record);
        break;
      case 'tick':
        changes.ticks.push(entry.record);
        break;
      case 'subtaskTick':
        changes.subtaskTicks.push(entry.record);
        break;
      case 'note':
        changes.notes.push(entry.record);
        break;
    }
  }
  return changes;
}
