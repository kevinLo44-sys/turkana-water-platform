import type { Fault } from '../types';
import type { RemoteChange, SyncAdapter } from './adapter';
import type { EntityName, PushResult, SyncChange } from './queue';
import { bytesToDataUrl, dataUrlToBytes, timestampMs, withBackoff } from './reconcile';
import { ENTITY_TABLE, type RemoteRow, type SyncRemote } from './remote';
import {
  assetToRow,
  balanceToRow,
  faultToRow,
  paymentToRow,
  permitToRow,
  productionToRow,
  pumpStatusToRow,
  rowToAsset,
  rowToBalance,
  rowToFault,
  rowToPayment,
  rowToPermit,
  rowToProduction,
  rowToPumpStatus,
  rowToSmsReport,
  rowToZone,
  smsReportToRow,
  zoneToRow,
} from './rows';

export interface SyncConflict {
  id: string;
  entity: EntityName;
  entityId: string;
  localUpdatedAt: string;
  remoteUpdatedAt: string;
  message: string;
  at: string;
}

export interface AdapterOptions {
  remote: SyncRemote;
  sleep?: (ms: number) => Promise<void>;
  now?: () => string;
}

export function createSupabaseSyncAdapter(options: AdapterOptions): SyncAdapter & { takeConflicts: () => SyncConflict[] } {
  const conflicts: SyncConflict[] = [];
  const now = options.now ?? (() => new Date().toISOString());
  const remote = options.remote;

  return {
    name: 'Supabase sample project',
    mode: 'remote',
    takeConflicts: () => conflicts.splice(0, conflicts.length),
    async push(changes) {
      const result: PushResult = { heldIds: [], syncedIds: [], failed: [], revisions: {} };
      for (const change of changes) {
        result.revisions[change.id] = change.revision;
        try {
          await withBackoff(() => pushOne(remote, change, conflicts, now), { sleep: options.sleep });
          result.syncedIds.push(change.id);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Sync failed';
          result.failed.push({ id: change.id, error: message.replace(/^conflict:/, '') });
        }
      }
      result.conflicts = [...conflicts];
      return result;
    },
    async pull(cursor) {
      const changes: RemoteChange[] = [];
      let latest = cursor;
      for (const entity of Object.keys(ENTITY_TABLE) as EntityName[]) {
        const rows = await withBackoff(() => remote.fetchChanges(ENTITY_TABLE[entity], cursor), { sleep: options.sleep });
        for (const row of rows) {
          const at = String(row.updated_at);
          if (!latest || timestampMs(at) > timestampMs(latest)) latest = at;
          const payload = await payloadFromRow(remote, entity, row);
          changes.push({
            entity,
            entityId: String(row.id),
            operation: row.deleted_at ? 'delete' : 'update',
            payload,
            at,
          });
        }
      }
      return { changes, cursor: latest };
    },
  };
}

async function pushOne(remote: SyncRemote, change: SyncChange, conflicts: SyncConflict[], now: () => string): Promise<void> {
  const table = ENTITY_TABLE[change.entity];
  const existing = await remote.fetchOne(table, change.entityId);
  const localUpdatedAt = updatedAtOf(change);
  if (existing && timestampMs(String(existing.updated_at)) > timestampMs(localUpdatedAt)) {
    conflicts.push({
      id: `conflict-${change.entity}-${change.entityId}-${existing.updated_at}`,
      entity: change.entity,
      entityId: change.entityId,
      localUpdatedAt,
      remoteUpdatedAt: String(existing.updated_at),
      message: 'The server copy is newer, so this edit was not sent.',
      at: now(),
    });
    throw new Error('conflict:The server copy is newer, so this edit was not sent.');
  }
  if (change.operation === 'delete') {
    await remote.upsert(table, { id: change.entityId, deleted_at: now(), updated_at: localUpdatedAt || now() });
    return;
  }
  const record = change.payload as Record<string, unknown>;
  if (change.entity === 'fault') {
    const fault = record as unknown as Fault;
    let photoPath: string | null = null;
    const bytes = fault.photoDataUrl ? dataUrlToBytes(fault.photoDataUrl) : null;
    if (bytes) {
      photoPath = `${fault.id}.jpg`;
      await remote.uploadPhoto(photoPath, bytes);
      await remote.upsert('photos', {
        id: `photo-${fault.id}`,
        fault_id: fault.id,
        storage_path: photoPath,
        content_type: 'image/jpeg',
        updated_at: fault.updatedAt,
      });
    }
    await remote.upsert(table, faultToRow(fault, photoPath));
    return;
  }
  await remote.upsert(table, rowFor(change.entity, record));
}

function rowFor(entity: EntityName, record: Record<string, unknown>): Record<string, unknown> {
  switch (entity) {
    case 'zone':
      return zoneToRow(record as unknown as Parameters<typeof zoneToRow>[0]);
    case 'asset':
      return assetToRow(record as unknown as Parameters<typeof assetToRow>[0]);
    case 'productionLog':
      return productionToRow(record as unknown as Parameters<typeof productionToRow>[0]);
    case 'balance':
      return balanceToRow(record as unknown as Parameters<typeof balanceToRow>[0]);
    case 'permit':
      return permitToRow(record as unknown as Parameters<typeof permitToRow>[0]);
    case 'pumpStatus':
      return pumpStatusToRow(record as unknown as Parameters<typeof pumpStatusToRow>[0]);
    case 'smsReport':
      return smsReportToRow(record as unknown as Parameters<typeof smsReportToRow>[0]);
    case 'payment':
      return paymentToRow(record as unknown as Parameters<typeof paymentToRow>[0]);
    default:
      return { id: String(record.id) };
  }
}

async function payloadFromRow(remote: SyncRemote, entity: EntityName, row: RemoteRow): Promise<unknown> {
  if (row.deleted_at) return null;
  switch (entity) {
    case 'zone':
      return rowToZone(row);
    case 'asset':
      return rowToAsset(row);
    case 'fault': {
      const path = row.photo_path ? String(row.photo_path) : '';
      const bytes = path ? await remote.downloadPhoto(path) : null;
      return rowToFault(row, bytes ? bytesToDataUrl(bytes) : null);
    }
    case 'productionLog':
      return rowToProduction(row);
    case 'balance':
      return rowToBalance(row);
    case 'permit':
      return rowToPermit(row);
    case 'pumpStatus':
      return rowToPumpStatus(row);
    case 'smsReport':
      return rowToSmsReport(row);
    case 'payment':
      return rowToPayment(row);
    default:
      return null;
  }
}

function updatedAtOf(change: SyncChange): string {
  const payload = change.payload as { updatedAt?: string } | null;
  return payload?.updatedAt ?? change.createdAt;
}
