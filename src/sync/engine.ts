import { getAdapter } from './adapter';
import { db } from '../db/db';
import { applyPushResult, countOutbox, nextBatch, requeueFailed } from './queue';
import { runSerial } from './serial';

export interface SyncSnapshot {
  online: boolean;
  pending: number;
  held: number;
  failed: number;
  lastFlushAt: string | null;
  mode: 'local' | 'remote';
}

let snapshot: SyncSnapshot = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  pending: 0,
  held: 0,
  failed: 0,
  lastFlushAt: null,
  mode: 'local',
};

const listeners = new Set<(next: SyncSnapshot) => void>();

export function getSyncSnapshot(): SyncSnapshot {
  return snapshot;
}

export function subscribeSync(listener: (next: SyncSnapshot) => void): () => void {
  listeners.add(listener);
  listener(snapshot);
  return () => listeners.delete(listener);
}

function publish(next: SyncSnapshot): void {
  snapshot = next;
  listeners.forEach((listener) => listener(snapshot));
}

export async function flushOutbox(): Promise<void> {
  await runSerial(async () => {
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    const mode = getAdapter().mode;
    const all = await db.outbox.toArray();
    if (!online) {
      publish({ online, ...countOutbox(all), lastFlushAt: snapshot.lastFlushAt, mode });
      return;
    }
    const batch = nextBatch(all);
    if (batch.length === 0) {
      publish({ online, ...countOutbox(all), lastFlushAt: snapshot.lastFlushAt, mode });
      return;
    }
    try {
      const result = await getAdapter().push(batch);
      const next = applyPushResult(all, result);
      const lastFlushAt = new Date().toISOString();
      await db.transaction('rw', db.outbox, db.meta, async () => {
        await db.outbox.clear();
        if (next.length) await db.outbox.bulkAdd(next);
        await db.meta.put({ key: 'lastFlushAt', value: lastFlushAt });
      });
      publish({ online: true, ...countOutbox(next), lastFlushAt, mode });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sync failed';
      const failed = applyPushResult(all, {
        heldIds: [],
        syncedIds: [],
        failed: batch.map((item) => ({ id: item.id, error: message })),
        revisions: Object.fromEntries(batch.map((item) => [item.id, item.revision])),
      });
      await db.transaction('rw', db.outbox, async () => {
        await db.outbox.clear();
        if (failed.length) await db.outbox.bulkAdd(failed);
      });
      publish({ online: true, ...countOutbox(failed), lastFlushAt: snapshot.lastFlushAt, mode });
    }
  });
}

export async function retryFailedSync(): Promise<void> {
  await runSerial(async () => {
    const next = requeueFailed(await db.outbox.toArray());
    await db.transaction('rw', db.outbox, async () => {
      await db.outbox.clear();
      if (next.length) await db.outbox.bulkAdd(next);
    });
  });
  await flushOutbox();
}

let started = false;

export function startSync(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  const kick = () => {
    void flushOutbox();
  };
  window.addEventListener('online', kick);
  window.addEventListener('offline', kick);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') kick();
  });
  kick();
}
