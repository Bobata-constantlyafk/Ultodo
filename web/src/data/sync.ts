// One sync pass: send what is queued, then take what the server has.
//
// Push runs before pull on purpose. Once a push is accepted the server holds the
// newer copy of every local edit, so what comes back can be written straight over
// the local records without comparing timestamps here.

import type { RemoteRecords, UltodoStore } from '@ultodo/shared/storage';
import {
  SYNC_PULL_PATH,
  SYNC_PUSH_PATH,
  type RejectedChange,
  type SyncPullResponse,
  type SyncPushResponse,
} from '@ultodo/shared/sync';
import { drainWrites, loadCursor, pendingWrites, saveCursor } from './idb';
import { changeSetFrom } from './outbox';

export type PostJson = (path: string, body: unknown) => Promise<Response>;

export type SyncStatus = 'synced' | 'offline' | 'signed-out' | 'failed';

export interface SyncOutcome {
  status: SyncStatus;
  pushed: number;
  pulled: number;
  rejected: RejectedChange[];
}

export function postToApi(baseUrl: string): PostJson {
  return (path, body) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
}

// A thrown fetch is the network; a bad status is the server. They are not the same
// thing to a user staring at a spinner.
async function send(post: PostJson, path: string, body: unknown): Promise<Response | null> {
  try {
    return await post(path, body);
  } catch {
    return null;
  }
}

function statusOf(response: Response): SyncStatus {
  if (response.ok) return 'synced';
  return response.status === 401 ? 'signed-out' : 'failed';
}

function countOf(records: RemoteRecords): number {
  return (
    records.tasks.length +
    records.subtasks.length +
    records.ticks.length +
    records.subtaskTicks.length +
    records.notes.length
  );
}

export async function syncOnce(
  db: IDBDatabase,
  store: UltodoStore,
  post: PostJson,
): Promise<SyncOutcome> {
  const stopped = (status: SyncStatus): SyncOutcome => ({
    status,
    pushed: 0,
    pulled: 0,
    rejected: [],
  });

  const queued = await pendingWrites(db);
  let pushed = 0;
  let rejected: RejectedChange[] = [];

  if (queued.length > 0) {
    const response = await send(post, SYNC_PUSH_PATH, { changes: changeSetFrom(queued) });
    if (!response) return stopped('offline');
    if (!response.ok) return stopped(statusOf(response));

    const result = (await response.json()) as SyncPushResponse;
    pushed = result.applied.length;
    rejected = result.rejected;

    // Every queued write came back with a verdict, so none of them is worth retrying.
    const lastSeq = queued[queued.length - 1]?.seq ?? 0;
    await drainWrites(db, lastSeq);
  }

  const since = await loadCursor(db);
  const response = await send(post, SYNC_PULL_PATH, { since });
  if (!response) return { status: 'offline', pushed, pulled: 0, rejected };
  if (!response.ok) return { status: statusOf(response), pushed, pulled: 0, rejected };

  const { changes, cursor } = (await response.json()) as SyncPullResponse;
  const arrived: RemoteRecords = {
    tasks: changes.tasks,
    subtasks: changes.subtasks,
    ticks: changes.ticks,
    subtaskTicks: changes.subtaskTicks,
    notes: changes.notes,
  };

  await store.applyRemote(arrived);
  await saveCursor(db, cursor);

  return { status: 'synced', pushed, pulled: countOf(arrived), rejected };
}
