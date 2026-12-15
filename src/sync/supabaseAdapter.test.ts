import { describe, expect, it } from 'vitest';
import { createSupabaseSyncAdapter } from './supabaseAdapter';
import type { RemoteRow, SyncRemote } from './remote';
import type { SyncChange } from './queue';

class MemoryRemote implements SyncRemote {
  rows = new Map<string, Map<string, RemoteRow>>();
  photos = new Map<string, Uint8Array>();
  upserts = 0;
  failUpserts = 0;

  async getUserId(): Promise<string> {
    return 'user-1';
  }

  async fetchChanges(table: string, since: string | null): Promise<RemoteRow[]> {
    const tableRows = [...(this.rows.get(table)?.values() ?? [])];
    if (!since) return tableRows;
    return tableRows.filter((row) => Date.parse(row.updated_at) > Date.parse(since));
  }

  async fetchOne(table: string, id: string): Promise<RemoteRow | null> {
    return this.rows.get(table)?.get(id) ?? null;
  }

  async upsert(table: string, row: Record<string, unknown>): Promise<void> {
    this.upserts += 1;
    if (this.upserts <= this.failUpserts) throw new Error('network');
    const id = String(row.id);
    const current = this.rows.get(table) ?? new Map<string, RemoteRow>();
    current.set(id, { deleted_at: null, updated_at: String(row.updated_at ?? new Date().toISOString()), ...row, id });
    this.rows.set(table, current);
  }

  async uploadPhoto(path: string, bytes: Uint8Array): Promise<void> {
    this.photos.set(path, bytes);
  }

  async downloadPhoto(path: string): Promise<Uint8Array | null> {
    return this.photos.get(path) ?? null;
  }
}

function faultChange(updatedAt: string): SyncChange {
  return {
    id: 'out-fault-f1',
    entity: 'fault',
    entityId: 'f1',
    operation: 'create',
    payload: {
      id: 'f1',
      kind: 'leak',
      description: 'Seep at the valve',
      priority: 'high',
      status: 'open',
      assetId: null,
      zoneId: null,
      latitude: 3.12,
      longitude: 35.59,
      photoDataUrl: 'data:image/jpeg;base64,YQ==',
      crew: null,
      reportedAt: updatedAt,
      closedAt: null,
      closeNotes: '',
      fieldNotes: '',
      updatedAt,
    },
    createdAt: updatedAt,
    status: 'pending',
    attempts: 0,
    revision: 1,
  };
}

describe('Supabase sync adapter', () => {
  it('pushes a fault, uploads its photo, and pulls it back', async () => {
    const remote = new MemoryRemote();
    const adapter = createSupabaseSyncAdapter({ remote, sleep: async () => undefined });
    const pushed = await adapter.push([faultChange('2026-12-01T00:00:00.000Z')]);
    expect(pushed.syncedIds).toEqual(['out-fault-f1']);
    expect(remote.photos.get('f1.jpg')).toEqual(new Uint8Array([97]));
    const pulled = await adapter.pull(null);
    const fault = pulled.changes.find((change) => change.entityId === 'f1');
    expect(fault?.operation).toBe('update');
    expect((fault?.payload as { description: string }).description).toBe('Seep at the valve');
    expect((fault?.payload as { photoDataUrl: string }).photoDataUrl).toContain('data:image/jpeg');
  });

  it('does not overwrite a newer server row and records the conflict', async () => {
    const remote = new MemoryRemote();
    await remote.upsert('faults', { id: 'f1', description: 'Server copy', updated_at: '2026-12-02T00:00:00.000Z' });
    const adapter = createSupabaseSyncAdapter({ remote, sleep: async () => undefined, now: () => '2026-12-03T00:00:00.000Z' });
    const pushed = await adapter.push([faultChange('2026-12-01T00:00:00.000Z')]);
    expect(pushed.syncedIds).toEqual([]);
    expect(pushed.failed[0].error).toMatch(/newer/);
    expect(adapter.takeConflicts()[0]).toMatchObject({ entityId: 'f1', remoteUpdatedAt: '2026-12-02T00:00:00.000Z' });
    expect((await remote.fetchOne('faults', 'f1'))?.description).toBe('Server copy');
  });

  it('retries a failed write with backoff', async () => {
    const remote = new MemoryRemote();
    remote.failUpserts = 2;
    const waits: number[] = [];
    const adapter = createSupabaseSyncAdapter({ remote, sleep: async (ms) => { waits.push(ms); } });
    const pushed = await adapter.push([faultChange('2026-12-01T00:00:00.000Z')]);
    expect(pushed.syncedIds).toEqual(['out-fault-f1']);
    expect(waits).toEqual([100, 200]);
  });

  it('pulls only rows newer than the cursor', async () => {
    const remote = new MemoryRemote();
    await remote.upsert('zones', { id: 'z1', name: 'Old', polygon: [], notes: '', updated_at: '2026-11-01T00:00:00.000Z' });
    await remote.upsert('zones', { id: 'z2', name: 'New', polygon: [], notes: '', updated_at: '2026-12-01T00:00:00.000Z' });
    const adapter = createSupabaseSyncAdapter({ remote, sleep: async () => undefined });
    const pulled = await adapter.pull('2026-11-15T00:00:00.000Z');
    expect(pulled.changes.map((change) => change.entityId)).toEqual(['z2']);
    expect(pulled.cursor).toBe('2026-12-01T00:00:00.000Z');
  });
});
