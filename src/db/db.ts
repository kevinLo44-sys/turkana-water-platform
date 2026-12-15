import Dexie, { type Table } from 'dexie';
import type { Asset, Fault, MetaRow, MonthlyBalance, Permit, ProductionLog, SyncConflictRecord, Zone } from '../types';
import type { SyncChange } from '../sync/queue';

export class WaterDB extends Dexie {
  zones!: Table<Zone, string>;
  assets!: Table<Asset, string>;
  faults!: Table<Fault, string>;
  productionLogs!: Table<ProductionLog, string>;
  balances!: Table<MonthlyBalance, string>;
  permits!: Table<Permit, string>;
  outbox!: Table<SyncChange, string>;
  meta!: Table<MetaRow, string>;
  conflicts!: Table<SyncConflictRecord, string>;

  constructor() {
    super('turkana-water');
    this.version(1).stores({
      zones: 'id',
      assets: 'id, type, zoneId, name',
      faults: 'id, status, priority, assetId, reportedAt',
      productionLogs: 'id, sourceId, date',
      balances: 'id, month, zoneId',
      permits: 'id, sourceId, expiryDate',
      outbox: 'id, status, entity, entityId',
      meta: 'key',
    });
    this.version(2).stores({
      conflicts: 'id, entity, entityId, at',
    });
  }
}

export const db = new WaterDB();
