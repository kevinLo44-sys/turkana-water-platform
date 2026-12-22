import type { Table } from 'dexie';
import type { BackupFile } from '../io/backup';
import { enqueueChange, type EntityName } from '../sync/queue';
import { runSerial } from '../sync/serial';
import { flushOutbox } from '../sync/engine';
import type { Asset, Fault, MonthlyBalance, PaymentLog, Permit, ProductionLog, PumpStatus, SmsReport } from '../types';
import { db } from './db';

async function saveRow<T extends { id: string }>(entity: EntityName, table: Table<T, string>, row: T): Promise<void> {
  await runSerial(async () => {
    await db.transaction('rw', table, db.outbox, async () => {
      const existing = await table.get(row.id);
      await table.put(row);
      const next = enqueueChange(await db.outbox.toArray(), {
        entity,
        entityId: row.id,
        operation: existing ? 'update' : 'create',
        payload: row,
        at: new Date().toISOString(),
      });
      await db.outbox.clear();
      if (next.length) await db.outbox.bulkAdd(next);
    });
  });
  await flushOutbox();
}

async function deleteRow(entity: EntityName, table: Table<{ id: string }, string>, id: string): Promise<void> {
  await runSerial(async () => {
    await db.transaction('rw', table, db.outbox, async () => {
      await table.delete(id);
      const next = enqueueChange(await db.outbox.toArray(), {
        entity,
        entityId: id,
        operation: 'delete',
        payload: null,
        at: new Date().toISOString(),
      });
      await db.outbox.clear();
      if (next.length) await db.outbox.bulkAdd(next);
    });
  });
  await flushOutbox();
}

export function saveAsset(asset: Asset): Promise<void> {
  return saveRow('asset', db.assets, asset);
}

export async function removeAsset(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const result = await runSerial(async () => {
    const [logs, permits, asset] = await Promise.all([
      db.productionLogs.where('sourceId').equals(id).count(),
      db.permits.where('sourceId').equals(id).count(),
      db.assets.get(id),
    ]);
    if (!asset) return { ok: false as const, message: 'That asset is no longer on this device.' };
    if (logs > 0 || permits > 0) {
      return {
        ok: false as const,
        message: 'This asset has production readings or a permit. Remove those first, or leave the asset in place.',
      };
    }
    await db.transaction('rw', db.assets, db.outbox, async () => {
      await db.assets.delete(id);
      const next = enqueueChange(await db.outbox.toArray(), {
        entity: 'asset',
        entityId: id,
        operation: 'delete',
        payload: null,
        at: new Date().toISOString(),
      });
      await db.outbox.clear();
      if (next.length) await db.outbox.bulkAdd(next);
    });
    return { ok: true as const };
  });
  if (result.ok) await flushOutbox();
  return result;
}

export function saveFault(fault: Fault): Promise<void> {
  return saveRow('fault', db.faults, fault);
}

export function removeFault(id: string): Promise<void> {
  return deleteRow('fault', db.faults, id);
}

export function saveProduction(log: ProductionLog): Promise<void> {
  return saveRow('productionLog', db.productionLogs, log);
}

export function removeProduction(id: string): Promise<void> {
  return deleteRow('productionLog', db.productionLogs, id);
}

export function saveBalance(row: MonthlyBalance): Promise<void> {
  return saveRow('balance', db.balances, row);
}

export function removeBalance(id: string): Promise<void> {
  return deleteRow('balance', db.balances, id);
}

export function savePermit(permit: Permit): Promise<void> {
  return saveRow('permit', db.permits, permit);
}

export function savePumpStatus(row: PumpStatus): Promise<void> {
  return saveRow('pumpStatus', db.pumpStatuses, row);
}

export function saveSmsReport(row: SmsReport): Promise<void> {
  return saveRow('smsReport', db.smsReports, row);
}

export function savePayment(row: PaymentLog): Promise<void> {
  return saveRow('payment', db.payments, row);
}

export function removePayment(id: string): Promise<void> {
  return deleteRow('payment', db.payments, id);
}

export function removePermit(id: string): Promise<void> {
  return deleteRow('permit', db.permits, id);
}

export function importProductionLogs(rows: ProductionLog[]): Promise<void> {
  return importRecords('productionLog', db.productionLogs, rows);
}

export function importPermitRows(rows: Permit[]): Promise<void> {
  return importRecords('permit', db.permits, rows);
}

async function importRecords<T extends { id: string }>(entity: EntityName, table: Table<T, string>, rows: T[]): Promise<void> {
  if (rows.length === 0) return;
  await runSerial(async () => {
    await db.transaction('rw', table, db.outbox, async () => {
      let queue = await db.outbox.toArray();
      for (const row of rows) {
        const existing = await table.get(row.id);
        await table.put(row);
        queue = enqueueChange(queue, {
          entity,
          entityId: row.id,
          operation: existing ? 'update' : 'create',
          payload: row,
          at: new Date().toISOString(),
        });
      }
      await db.outbox.clear();
      if (queue.length) await db.outbox.bulkAdd(queue);
    });
  });
  await flushOutbox();
}

export async function importAssets(assets: Asset[]): Promise<void> {
  if (assets.length === 0) return;
  await runSerial(async () => {
    await db.transaction('rw', db.assets, db.outbox, async () => {
      let queue = await db.outbox.toArray();
      for (const asset of assets) {
        const existing = await db.assets.get(asset.id);
        await db.assets.put(asset);
        queue = enqueueChange(queue, {
          entity: 'asset',
          entityId: asset.id,
          operation: existing ? 'update' : 'create',
          payload: asset,
          at: new Date().toISOString(),
        });
      }
      await db.outbox.clear();
      if (queue.length) await db.outbox.bulkAdd(queue);
    });
  });
  await flushOutbox();
}

export async function replaceAll(data: BackupFile): Promise<void> {
  await runSerial(async () => {
    await db.transaction('rw', [db.zones, db.assets, db.faults, db.productionLogs, db.balances, db.permits, db.pumpStatuses, db.smsReports, db.payments, db.outbox, db.meta], async () => {
      await db.zones.clear();
      await db.assets.clear();
      await db.faults.clear();
      await db.productionLogs.clear();
      await db.balances.clear();
      await db.permits.clear();
      await db.pumpStatuses.clear();
      await db.smsReports.clear();
      await db.payments.clear();
      await db.outbox.clear();
      if (data.zones.length) await db.zones.bulkAdd(data.zones);
      if (data.assets.length) await db.assets.bulkAdd(data.assets);
      if (data.faults.length) await db.faults.bulkAdd(data.faults);
      if (data.productionLogs.length) await db.productionLogs.bulkAdd(data.productionLogs);
      if (data.balances.length) await db.balances.bulkAdd(data.balances);
      if (data.permits.length) await db.permits.bulkAdd(data.permits);
      if (data.pumpStatuses?.length) await db.pumpStatuses.bulkAdd(data.pumpStatuses);
      if (data.smsReports?.length) await db.smsReports.bulkAdd(data.smsReports);
      if (data.payments?.length) await db.payments.bulkAdd(data.payments);
      if (data.outbox?.length) await db.outbox.bulkAdd(data.outbox);
      await db.meta.put({ key: 'seeded', value: '1' });
      await db.meta.put({ key: 'importedAt', value: new Date().toISOString() });
    });
  });
  await flushOutbox();
}
