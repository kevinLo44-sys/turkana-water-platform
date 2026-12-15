import { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { readingState, type AlarmState } from '../domain/alarms';
import { sampleSensors, simulatedSeries } from '../domain/simulate';
import type { Asset } from '../types';
import type { SensorDefinition, StoredReading } from './types';

export async function ensureSimulatedTelemetry(assets: Asset[]): Promise<void> {
  const sensors = sampleSensors(assets);
  if (sensors.length === 0) return;
  const flagged = await db.meta.get('telemetrySimulated');
  await db.sensors.bulkPut(sensors);
  if (flagged?.value === '1') return;
  const now = new Date();
  const rows: StoredReading[] = [];
  for (const sensor of sensors) {
    for (const point of simulatedSeries(sensor, now, 24 * 30)) {
      rows.push({
        id: `${sensor.id}-${point.at}`,
        sensorId: sensor.id,
        at: point.at,
        value: point.value,
        unit: sensor.unit,
        source: 'simulated',
      });
    }
  }
  await db.transaction('rw', db.readings, db.meta, async () => {
    await db.readings.where('source').equals('simulated').delete();
    if (rows.length) await db.readings.bulkAdd(rows);
    await db.meta.put({ key: 'telemetrySimulated', value: '1' });
  });
}

export interface SensorView {
  sensor: SensorDefinition;
  latest: StoredReading | null;
  state: AlarmState;
  acknowledged: boolean;
  faultId: string | null;
}

export function useTelemetry(assets: Asset[] | undefined) {
  const sensors = useLiveQuery(() => db.sensors.toArray(), []);
  const readings = useLiveQuery(() => db.readings.toArray(), []);
  const acks = useLiveQuery(() => db.alarmAcks.toArray(), []);

  useEffect(() => {
    if (assets && assets.length) void ensureSimulatedTelemetry(assets);
  }, [assets]);

  const views = useMemo(() => {
    const now = new Date().toISOString();
    return (sensors ?? []).map((sensor) => {
      const mine = (readings ?? []).filter((reading) => reading.sensorId === sensor.id);
      const latest = mine.reduce<StoredReading | null>((best, reading) => (!best || reading.at > best.at ? reading : best), null);
      const state = latest
        ? readingState({ value: latest.value, at: latest.at, now, thresholds: sensor })
        : 'stale';
      const ack = (acks ?? []).find((item) => item.id === sensor.id);
      return {
        sensor,
        latest,
        state,
        acknowledged: Boolean(ack?.acknowledgedAt) && state !== 'ok',
        faultId: ack?.faultId ?? null,
      } satisfies SensorView;
    });
  }, [sensors, readings, acks]);

  return { ready: Boolean(sensors && readings && acks), views, readings: readings ?? [] };
}
