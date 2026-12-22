import type { EntityName } from './queue';

export interface RemoteRow {
  id: string;
  updated_at: string;
  deleted_at: string | null;
  [key: string]: unknown;
}

export interface SyncRemote {
  getUserId(): Promise<string>;
  fetchChanges(table: string, since: string | null): Promise<RemoteRow[]>;
  fetchOne(table: string, id: string): Promise<RemoteRow | null>;
  upsert(table: string, row: Record<string, unknown>): Promise<void>;
  uploadPhoto(path: string, bytes: Uint8Array): Promise<void>;
  downloadPhoto(path: string): Promise<Uint8Array | null>;
}

export const ENTITY_TABLE: Record<EntityName, string> = {
  zone: 'zones',
  asset: 'assets',
  fault: 'faults',
  productionLog: 'production_logs',
  balance: 'monthly_balances',
  permit: 'permits',
  pumpStatus: 'pump_statuses',
  smsReport: 'sms_reports',
  payment: 'payments',
};
