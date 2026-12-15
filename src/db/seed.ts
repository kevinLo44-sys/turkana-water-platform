import { buildSampleData } from '../sample/lodwar';
import { flushOutbox } from '../sync/engine';
import { runSerial } from '../sync/serial';
import { db } from './db';

async function writeSample(): Promise<void> {
  const data = buildSampleData();
  await db.transaction('rw', [db.zones, db.assets, db.faults, db.productionLogs, db.balances, db.permits, db.outbox, db.meta, db.conflicts], async () => {
    await db.zones.clear();
    await db.assets.clear();
    await db.faults.clear();
    await db.productionLogs.clear();
    await db.balances.clear();
    await db.permits.clear();
    await db.outbox.clear();
    await db.zones.bulkAdd(data.zones);
    await db.assets.bulkAdd(data.assets);
    await db.faults.bulkAdd(data.faults);
    await db.productionLogs.bulkAdd(data.productionLogs);
    await db.balances.bulkAdd(data.balances);
    await db.permits.bulkAdd(data.permits);
    await db.conflicts.clear();
    await db.meta.put({ key: 'seeded', value: '1' });
  });
}

export async function ensureSeeded(): Promise<void> {
  await runSerial(async () => {
    const flag = await db.meta.get('seeded');
    if (flag?.value === '1') return;
    const count = await db.assets.count();
    if (count > 0) {
      await db.meta.put({ key: 'seeded', value: '1' });
      return;
    }
    await writeSample();
  });
}

export async function clearSampleData(): Promise<void> {
  await runSerial(async () => {
    await db.transaction('rw', [db.assets, db.faults, db.productionLogs, db.balances, db.permits, db.outbox, db.meta, db.conflicts], async () => {
      await db.assets.clear();
      await db.faults.clear();
      await db.productionLogs.clear();
      await db.balances.clear();
      await db.permits.clear();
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
