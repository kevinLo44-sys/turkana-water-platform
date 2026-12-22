import { buildSampleData } from '../sample/lodwar';
import { flushOutbox } from '../sync/engine';
import { runSerial } from '../sync/serial';
import { db } from './db';

const SAMPLE_TABLES = [db.zones, db.assets, db.faults, db.productionLogs, db.balances, db.permits, db.pumpStatuses, db.smsReports, db.payments, db.outbox, db.meta, db.conflicts] as const;

async function writeSample(): Promise<void> {
  const data = buildSampleData();
  await db.transaction('rw', [...SAMPLE_TABLES], async () => {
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
    await db.zones.bulkAdd(data.zones);
    await db.assets.bulkAdd(data.assets);
    await db.faults.bulkAdd(data.faults);
    await db.productionLogs.bulkAdd(data.productionLogs);
    await db.balances.bulkAdd(data.balances);
    await db.permits.bulkAdd(data.permits);
    await db.pumpStatuses.bulkAdd(data.pumpStatuses);
    await db.smsReports.bulkAdd(data.smsReports);
    await db.payments.bulkAdd(data.payments);
    await db.conflicts.clear();
    await db.meta.put({ key: 'seeded', value: '1' });
  });
}

async function backfillPilotExtras(): Promise<void> {
  const data = buildSampleData();
  const [pumps, sms, payments, kiosks] = await Promise.all([
    db.pumpStatuses.count(),
    db.smsReports.count(),
    db.payments.count(),
    db.assets.where('type').equals('kiosk').count(),
  ]);
  if (pumps > 0 && sms > 0 && payments > 0 && kiosks > 0) return;
  await db.transaction('rw', [db.assets, db.pumpStatuses, db.smsReports, db.payments], async () => {
    if (kiosks === 0) {
      const sampleKiosks = data.assets.filter((asset) => asset.type === 'kiosk');
      if (sampleKiosks.length) await db.assets.bulkPut(sampleKiosks);
    }
    if (pumps === 0) await db.pumpStatuses.bulkPut(data.pumpStatuses);
    if (sms === 0) await db.smsReports.bulkPut(data.smsReports);
    if (payments === 0) await db.payments.bulkPut(data.payments);
  });
}

export async function ensureSeeded(): Promise<void> {
  await runSerial(async () => {
    const flag = await db.meta.get('seeded');
    if (flag?.value === '1') {
      await backfillPilotExtras();
      return;
    }
    const count = await db.assets.count();
    if (count > 0) {
      await db.meta.put({ key: 'seeded', value: '1' });
      await backfillPilotExtras();
      return;
    }
    await writeSample();
  });
}

export async function clearSampleData(): Promise<void> {
  await runSerial(async () => {
    await db.transaction('rw', [db.assets, db.faults, db.productionLogs, db.balances, db.permits, db.pumpStatuses, db.smsReports, db.payments, db.outbox, db.meta, db.conflicts], async () => {
      await db.assets.clear();
      await db.faults.clear();
      await db.productionLogs.clear();
      await db.balances.clear();
      await db.permits.clear();
      await db.pumpStatuses.clear();
      await db.smsReports.clear();
      await db.payments.clear();
      await db.outbox.clear();
      await db.conflicts.clear();
      await db.meta.put({ key: 'seeded', value: '1' });
      await db.meta.put({ key: 'dataMode', value: 'empty' });
    });
  });
  await flushOutbox();
}

export async function resetSampleData(): Promise<void> {
  await runSerial(() => writeSample());
  await flushOutbox();
}
