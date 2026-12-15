import type { EntityName, PushResult, SyncChange, SyncOperation } from './queue';

export interface RemoteChange {
  entity: EntityName;
  entityId: string;
  operation: SyncOperation;
  payload: unknown;
  at: string;
}

/**
 * The pilot keeps an outbox on the device and talks to storage through this
 * interface. `LocalOnlyAdapter` accepts changes onto the device only.
 * A later Supabase adapter can implement the same push/pull pair: Postgres for
 * the tables, Storage for photos, and row level security for utility staff.
 * Do that only after TUWASCO agrees a processor and a region. Kenya's Data
 * Protection Act 2019 limits cross-border transfer.
 */
export interface SyncAdapter {
  name: string;
  mode: 'local' | 'remote';
  push(changes: SyncChange[]): Promise<PushResult>;
  pull(cursor: string | null): Promise<{ changes: RemoteChange[]; cursor: string | null }>;
}

export const localOnlyAdapter: SyncAdapter = {
  name: 'On this device',
  mode: 'local',
  async push(changes) {
    return {
      heldIds: changes.map((change) => change.id),
      syncedIds: [],
      failed: [],
      revisions: Object.fromEntries(changes.map((change) => [change.id, change.revision])),
    };
  },
  async pull() {
    return { changes: [], cursor: null };
  },
};

let adapter: SyncAdapter = localOnlyAdapter;

export function getAdapter(): SyncAdapter {
  return adapter;
}

export function setSyncAdapter(next: SyncAdapter): void {
  adapter = next;
}
