import Dexie, { type Table } from 'dexie';
import type { Asset, AssetEditRecord, Fault, MetaRow, MonthlyBalance, PaymentLog, Permit, ProductionLog, PumpStatus, SmsReport, SyncConflictRecord, Zone } from '../types';
import type { AlarmAck, SensorDefinition, StoredReading } from '../telemetry/types';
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
  sensors!: Table<SensorDefinition, string>;
  readings!: Table<StoredReading, string>;
  alarmAcks!: Table<AlarmAck, string>;
  assetEdits!: Table<AssetEditRecord, string>;
  pumpStatuses!: Table<PumpStatus, string>;
  smsReports!: Table<SmsReport, string>;
  payments!: Table<PaymentLog, string>;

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
    this.version(3).stores({
      sensors: 'id, assetId, kind',
      readings: 'id, sensorId, at, source',
      alarmAcks: 'id',
      assetEdits: 'id, assetId, at',
    });
    this.version(4).stores({
      pumpStatuses: 'id, assetId, status, statusSince',
      smsReports: 'id, status, receivedAt, reference',
      payments: 'id, assetId, zoneId, paidOn, mpesaCode',
    });
  }
}

export const db = new WaterDB();
