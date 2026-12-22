import type { SyncChange } from '../sync/queue';
import type { Asset, Fault, MonthlyBalance, PaymentLog, Permit, ProductionLog, PumpStatus, SmsReport, Zone } from '../types';

export interface BackupFile {
  format: 'turkana-water-backup';
  version: 1;
  exportedAt: string;
  zones: Zone[];
  assets: Asset[];
  faults: Fault[];
  productionLogs: ProductionLog[];
  balances: MonthlyBalance[];
  permits: Permit[];
  pumpStatuses?: PumpStatus[];
  smsReports?: SmsReport[];
  payments?: PaymentLog[];
  outbox?: SyncChange[];
}

export function serialiseBackup(data: Omit<BackupFile, 'format' | 'version' | 'exportedAt'> & { exportedAt?: string }): string {
  const file: BackupFile = {
    format: 'turkana-water-backup',
    version: 1,
    exportedAt: data.exportedAt ?? new Date().toISOString(),
    zones: data.zones,
    assets: data.assets,
    faults: data.faults.map((fault) => ({ ...fault, photoDataUrl: safePhoto(fault.photoDataUrl) })),
    productionLogs: data.productionLogs,
    balances: data.balances,
    permits: data.permits,
    pumpStatuses: data.pumpStatuses ?? [],
    smsReports: data.smsReports ?? [],
    payments: data.payments ?? [],
    outbox: data.outbox ?? [],
  };
  return JSON.stringify(file, null, 2);
}

export function parseBackup(text: string): BackupFile {
  let data: Partial<BackupFile>;
  try {
    data = JSON.parse(text) as Partial<BackupFile>;
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (data.format !== 'turkana-water-backup' || data.version !== 1) {
    throw new Error('This file is not a Turkana Water backup.');
  }
  for (const key of ['zones', 'assets', 'faults', 'productionLogs', 'balances', 'permits'] as const) {
    if (!Array.isArray(data[key])) throw new Error('The backup is missing one of the tables.');
  }
  return {
    format: 'turkana-water-backup',
    version: 1,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
    zones: data.zones as Zone[],
    assets: data.assets as Asset[],
    faults: (data.faults as Fault[]).map((fault) => ({ ...fault, photoDataUrl: safePhoto(fault.photoDataUrl) })),
    productionLogs: data.productionLogs as ProductionLog[],
    balances: data.balances as MonthlyBalance[],
    permits: data.permits as Permit[],
    pumpStatuses: Array.isArray(data.pumpStatuses) ? data.pumpStatuses : [],
    smsReports: Array.isArray(data.smsReports) ? data.smsReports : [],
    payments: Array.isArray(data.payments) ? data.payments : [],
    outbox: Array.isArray(data.outbox) ? data.outbox : [],
  };
}

export function safePhoto(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length > 1_500_000) return null;
  if (!/^data:image\/jpeg;base64,[a-z0-9+/=\s]+$/i.test(value)) return null;
  return value;
}
