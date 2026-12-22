export type EntityName = 'asset' | 'fault' | 'productionLog' | 'balance' | 'permit' | 'zone' | 'pumpStatus' | 'smsReport' | 'payment';
export type SyncOperation = 'create' | 'update' | 'delete';
export type OutboxStatus = 'pending' | 'held' | 'failed';

export interface SyncChange {
  id: string;
  entity: EntityName;
  entityId: string;
  operation: SyncOperation;
  payload: unknown;
  createdAt: string;
  status: OutboxStatus;
  attempts: number;
  lastError?: string;
  revision: number;
}

export interface NewSyncChange {
  entity: EntityName;
  entityId: string;
  operation: SyncOperation;
  payload: unknown;
  at: string;
}

export interface PushFailure {
  id: string;
  error: string;
}

export interface PushConflict {
  id: string;
  entity: EntityName;
  entityId: string;
  localUpdatedAt: string;
  remoteUpdatedAt: string;
  message: string;
  at: string;
}

export interface PushResult {
  heldIds: string[];
  syncedIds: string[];
  failed: PushFailure[];
  revisions: Record<string, number>;
  conflicts?: PushConflict[];
}

const OPEN: OutboxStatus[] = ['pending', 'held', 'failed'];

export function outboxId(entity: EntityName, entityId: string): string {
  return `out-${entity}-${entityId}`;
}

/**
 * Coalesce the outbox so a future server receives one operation per record.
 * A create that is deleted before any server sees it leaves the queue entirely.
 */
export function enqueueChange(queue: SyncChange[], input: NewSyncChange): SyncChange[] {
  const index = queue.findIndex(
    (item) => item.entity === input.entity && item.entityId === input.entityId && OPEN.includes(item.status),
  );
  if (index === -1) {
    return [
      ...queue,
      {
        id: outboxId(input.entity, input.entityId),
        entity: input.entity,
        entityId: input.entityId,
        operation: input.operation,
        payload: input.operation === 'delete' ? null : input.payload,
        createdAt: input.at,
        status: 'pending',
        attempts: 0,
        revision: 1,
      },
    ];
  }

  const existing = queue[index];
  if (existing.operation === 'delete') return queue;
  if (existing.operation === 'create' && input.operation === 'delete') {
    return queue.filter((_, itemIndex) => itemIndex !== index);
  }

  const operation: SyncOperation = existing.operation === 'create' ? 'create' : input.operation;
  const next = queue.slice();
  next[index] = {
    ...existing,
    operation,
    payload: input.operation === 'delete' ? null : input.payload,
    status: 'pending',
    attempts: 0,
    lastError: undefined,
    revision: existing.revision + 1,
  };
  return next;
}

export function nextBatch(queue: SyncChange[]): SyncChange[] {
  return queue
    .filter((item) => item.status === 'pending')
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export function applyPushResult(queue: SyncChange[], result: PushResult): SyncChange[] {
  const failed = new Map(result.failed.map((item) => [item.id, item.error]));
  const held = new Set(result.heldIds);
  const synced = new Set(result.syncedIds);
  return queue.flatMap((item) => {
    const sent = result.revisions[item.id];
    if (sent !== undefined && sent !== item.revision) return [item];
    if (synced.has(item.id)) return [];
    if (held.has(item.id)) return [{ ...item, status: 'held' as const, lastError: undefined }];
    const error = failed.get(item.id);
    if (error !== undefined) {
      return [{ ...item, status: 'failed' as const, attempts: item.attempts + 1, lastError: error }];
    }
    return [item];
  });
}

export function requeueFailed(queue: SyncChange[]): SyncChange[] {
  return queue.map((item) => (item.status === 'failed' ? { ...item, status: 'pending' as const, lastError: undefined } : item));
}

export function releaseHeld(queue: SyncChange[]): SyncChange[] {
  return queue.map((item) => (item.status === 'held' ? { ...item, status: 'pending' as const } : item));
}

export function countOutbox(queue: SyncChange[]): { pending: number; held: number; failed: number } {
  return queue.reduce(
    (counts, item) => {
      counts[item.status] += 1;
      return counts;
    },
    { pending: 0, held: 0, failed: 0 },
  );
}
