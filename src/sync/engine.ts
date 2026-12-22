import type { Table } from 'dexie';
import { getAdapter } from './adapter';
import { decideApply } from './applyRemote';
import { db } from '../db/db';
import { applyPushResult, countOutbox, nextBatch, releaseHeld, requeueFailed, type EntityName, type PushConflict } from './queue';
import { runSerial } from './serial';

export interface SyncSnapshot {
  online: boolean;
  pending: number;
  held: number;
  failed: number;
  lastFlushAt: string | null;
  lastError: string | null;
  mode: 'local' | 'remote';
}

let snapshot: SyncSnapshot = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  pending: 0,
  held: 0,
  failed: 0,
  lastFlushAt: null,
  lastError: null,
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

function tableFor(entity: EntityName): Table<{ id: string }, string> {
  switch (entity) {
    case 'zone':
      return db.zones;
    case 'asset':
      return db.assets;
    case 'fault':
      return db.faults;
    case 'productionLog':
      return db.productionLogs;
    case 'balance':
      return db.balances;
    case 'permit':
      return db.permits;
    case 'pumpStatus':
      return db.pumpStatuses;
    case 'smsReport':
      return db.smsReports;
    case 'payment':
      return db.payments;
  }
}

async function pullRemote(): Promise<void> {
  const held = await db.outbox.toArray();
  if (held.some((item) => item.status === 'held')) {
    const released = releaseHeld(held);
    await db.transaction('rw', db.outbox, async () => {
      await db.outbox.clear();
      if (released.length) await db.outbox.bulkAdd(released);
    });
  }
  const cursor = (await db.meta.get('syncCursor'))?.value ?? null;
  const pulled = await getAdapter().pull(cursor);
  const conflicts: PushConflict[] = [];
  await db.transaction(
    'rw',
    [db.zones, db.assets, db.faults, db.productionLogs, db.balances, db.permits, db.pumpStatuses, db.smsReports, db.payments, db.outbox, db.conflicts, db.meta],
    async () => {
      let queue = await db.outbox.toArray();
      for (const change of pulled.changes) {
        const table = tableFor(change.entity);
        const local = (await table.get(change.entityId)) as { id: string; updatedAt?: string } | undefined;
        const pendingLocal = queue.some((item) => item.entity === change.entity && item.entityId === change.entityId);
        const action = decideApply({ change, local: local ?? null, pendingLocal });
        if (action.type === 'skip') continue;
        if (action.type === 'delete') await table.delete(change.entityId);
        else await table.put(action.payload as { id: string });
        if (!action.conflict) continue;
        conflicts.push(action.conflict);
        queue = queue.filter((item) => !(item.entity === change.entity && item.entityId === change.entityId));
      }
      await db.outbox.clear();
      if (queue.length) await db.outbox.bulkAdd(queue);
      if (conflicts.length) await db.conflicts.bulkPut(conflicts);
      if (pulled.cursor) await db.meta.put({ key: 'syncCursor', value: pulled.cursor });
    },
  );
}

export async function flushOutbox(): Promise<void> {
  await runSerial(async () => {
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    const mode = getAdapter().mode;
    const storedFlush = (await db.meta.get('lastFlushAt'))?.value ?? snapshot.lastFlushAt;
    if (!online) {
      const all = await db.outbox.toArray();
      publish({ online, ...countOutbox(all), lastFlushAt: storedFlush, lastError: snapshot.lastError, mode });
      return;
    }
    try {
      if (mode === 'remote') await pullRemote();
      const all = await db.outbox.toArray();
      const batch = nextBatch(all);
      if (batch.length === 0) {
        const lastFlushAt = mode === 'remote' ? new Date().toISOString() : storedFlush;
        if (mode === 'remote' && lastFlushAt) await db.meta.put({ key: 'lastFlushAt', value: lastFlushAt });
        publish({ online: true, ...countOutbox(all), lastFlushAt, lastError: null, mode });
        return;
      }
      const result = await getAdapter().push(batch);
      const next = applyPushResult(all, result);
      const lastFlushAt = new Date().toISOString();
      await db.transaction('rw', [db.outbox, db.meta, db.conflicts], async () => {
        await db.outbox.clear();
        if (next.length) await db.outbox.bulkAdd(next);
        await db.meta.put({ key: 'lastFlushAt', value: lastFlushAt });
        if (result.conflicts?.length) await db.conflicts.bulkPut(result.conflicts);
      });
      const error = next.find((item) => item.lastError)?.lastError ?? null;
      publish({ online: true, ...countOutbox(next), lastFlushAt, lastError: error, mode });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sync failed';
      const all = await db.outbox.toArray();
      const batch = nextBatch(all);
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
      publish({ online: true, ...countOutbox(failed), lastFlushAt: storedFlush, lastError: message, mode });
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

let kickTimer = 0;

export function startSync(): void {
  if (typeof window === 'undefined') return;
  if (!started) {
    started = true;
    const kick = () => {
      window.clearTimeout(kickTimer);
      kickTimer = window.setTimeout(() => {
        void flushOutbox();
      }, 400);
    };
    window.addEventListener('online', kick);
    window.addEventListener('offline', kick);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') kick();
    });
  }
  void flushOutbox();
}
