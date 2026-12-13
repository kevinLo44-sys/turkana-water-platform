import { describe, expect, it } from 'vitest';
import { applyPushResult, countOutbox, enqueueChange, nextBatch, releaseHeld, requeueFailed, type SyncChange } from './queue';
import { syncChip, syncMessage } from './messages';

function change(operation: 'create' | 'update' | 'delete', payload: unknown, at: string) {
  return { entity: 'fault' as const, entityId: 'f1', operation, payload, at };
}

describe('enqueueChange', () => {
  it('keeps a create and folds later edits into it', () => {
    let queue = enqueueChange([], change('create', { name: 'a' }, '2026-12-01T00:00:00Z'));
    queue = enqueueChange(queue, change('update', { name: 'b' }, '2026-12-01T01:00:00Z'));
    expect(queue).toHaveLength(1);
    expect(queue[0].operation).toBe('create');
    expect(queue[0].payload).toEqual({ name: 'b' });
    expect(queue[0].createdAt).toBe('2026-12-01T00:00:00Z');
    expect(queue[0].revision).toBe(2);
    expect(queue[0].status).toBe('pending');
  });

  it('drops a create that is deleted before it is sent', () => {
    let queue = enqueueChange([], change('create', { name: 'a' }, '2026-12-01T00:00:00Z'));
    queue = enqueueChange(queue, change('delete', null, '2026-12-01T02:00:00Z'));
    expect(queue).toEqual([]);
  });

  it('collapses repeated updates and turns the last one into a delete', () => {
    let queue = enqueueChange([], change('update', { name: 'a' }, '2026-12-01T00:00:00Z'));
    queue = enqueueChange(queue, change('update', { name: 'b' }, '2026-12-01T01:00:00Z'));
    queue = enqueueChange(queue, change('delete', null, '2026-12-01T02:00:00Z'));
    expect(queue).toHaveLength(1);
    expect(queue[0].operation).toBe('delete');
    expect(queue[0].payload).toBeNull();
    expect(queue[0].revision).toBe(3);
  });

  it('ignores further edits after a delete', () => {
    let queue = enqueueChange([], change('delete', null, '2026-12-01T00:00:00Z'));
    queue = enqueueChange(queue, change('update', { name: 'b' }, '2026-12-01T01:00:00Z'));
    expect(queue).toHaveLength(1);
    expect(queue[0].operation).toBe('delete');
    expect(queue[0].revision).toBe(1);
  });

  it('keeps different records apart and orders the pending batch', () => {
    let queue = enqueueChange([], { entity: 'asset', entityId: 'b', operation: 'create', payload: 2, at: '2026-12-02T00:00:00Z' });
    queue = enqueueChange(queue, { entity: 'asset', entityId: 'a', operation: 'update', payload: 1, at: '2026-12-01T00:00:00Z' });
    queue = enqueueChange(queue, { entity: 'permit', entityId: 'a', operation: 'create', payload: 3, at: '2026-12-01T00:00:00Z' });
    const batch = nextBatch(queue);
    expect(batch.map((item) => `${item.entity}:${item.entityId}`)).toEqual(['asset:a', 'permit:a', 'asset:b']);
  });

  it('reopens a held or failed row when a newer edit arrives', () => {
    const held: SyncChange = {
      id: 'out-fault-f1',
      entity: 'fault',
      entityId: 'f1',
      operation: 'update',
      payload: { name: 'old' },
      createdAt: '2026-12-01T00:00:00Z',
      status: 'held',
      attempts: 0,
      revision: 4,
    };
    const queue = enqueueChange([held], change('update', { name: 'new' }, '2026-12-02T00:00:00Z'));
    expect(queue[0].status).toBe('pending');
    expect(queue[0].payload).toEqual({ name: 'new' });
    expect(queue[0].revision).toBe(5);
  });
});

describe('applyPushResult', () => {
  const pending: SyncChange = {
    id: 'out-fault-f1',
    entity: 'fault',
    entityId: 'f1',
    operation: 'create',
    payload: { name: 'a' },
    createdAt: '2026-12-01T00:00:00Z',
    status: 'pending',
    attempts: 0,
    revision: 2,
  };

  it('drops synced rows, holds local rows, and records failures', () => {
    const other: SyncChange = { ...pending, id: 'out-asset-a1', entity: 'asset', entityId: 'a1', revision: 1 };
    const third: SyncChange = { ...pending, id: 'out-permit-p1', entity: 'permit', entityId: 'p1', revision: 3 };
    const next = applyPushResult([pending, other, third], {
      syncedIds: ['out-fault-f1'],
      heldIds: ['out-asset-a1'],
      failed: [{ id: 'out-permit-p1', error: 'timeout' }],
      revisions: { 'out-fault-f1': 2, 'out-asset-a1': 1, 'out-permit-p1': 3 },
    });
    expect(next.map((item) => item.id)).toEqual(['out-asset-a1', 'out-permit-p1']);
    expect(next[0].status).toBe('held');
    expect(next[1].status).toBe('failed');
    expect(next[1].attempts).toBe(1);
    expect(next[1].lastError).toBe('timeout');
  });

  it('does not apply a result to a row that changed while it was in flight', () => {
    const next = applyPushResult([pending], {
      syncedIds: ['out-fault-f1'],
      heldIds: [],
      failed: [],
      revisions: { 'out-fault-f1': 1 },
    });
    expect(next).toEqual([pending]);
  });

  it('leaves held and failed rows out of the next batch until they are released', () => {
    const held = applyPushResult([pending], {
      syncedIds: [],
      heldIds: ['out-fault-f1'],
      failed: [],
      revisions: { 'out-fault-f1': 2 },
    });
    expect(nextBatch(held)).toEqual([]);
    expect(nextBatch(releaseHeld(held))).toHaveLength(1);

    const failed = applyPushResult([pending], {
      syncedIds: [],
      heldIds: [],
      failed: [{ id: 'out-fault-f1', error: 'no' }],
      revisions: { 'out-fault-f1': 2 },
    });
    expect(nextBatch(failed)).toEqual([]);
    const retried = requeueFailed(failed);
    expect(retried[0].status).toBe('pending');
    expect(retried[0].lastError).toBeUndefined();
    expect(countOutbox(retried)).toEqual({ pending: 1, held: 0, failed: 0 });
  });
});

describe('sync messages', () => {
  it('describes offline, queued and on-device states', () => {
    expect(syncChip(false, { pending: 2, held: 0, failed: 0 }, 'local')).toBe('Offline');
    expect(syncMessage(false, { pending: 2, held: 0, failed: 0 }, 'local')).toMatch(/2 changes queued/);
    expect(syncChip(true, { pending: 0, held: 3, failed: 0 }, 'local')).toBe('On device');
    expect(syncMessage(true, { pending: 0, held: 0, failed: 0 }, 'local')).toMatch(/Remote sync is not set up/);
    expect(syncChip(true, { pending: 0, held: 0, failed: 1 }, 'remote')).toBe('Sync failed');
    expect(syncChip(true, { pending: 0, held: 0, failed: 0 }, 'remote')).toBe('Synced');
  });
});
