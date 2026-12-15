import { describe, expect, it } from 'vitest';
import { diurnalFactor, sampleSensors, simulatedSeries, simulatedSnapshot, simulatedValue, STALE_LAG_HOURS } from './simulate';
import type { SensorDefinition } from '../telemetry/types';
import type { Asset } from '../types';

const lowTank: SensorDefinition = {
  id: 'sensor-tank-central',
  assetId: 'tank-central',
  name: 'Central tank level',
  kind: 'tank_level',
  unit: '%',
  low: 30,
  high: null,
  criticalLow: 15,
  criticalHigh: null,
  staleAfterMinutes: 180,
  pattern: 'low',
};

describe('simulated telemetry', () => {
  it('uses a morning and evening rise in demand', () => {
    expect(diurnalFactor(8)).toBeGreaterThan(diurnalFactor(3));
    expect(diurnalFactor(18)).toBeGreaterThan(diurnalFactor(3));
  });

  it('keeps the sample central tank below its low threshold', () => {
    expect(simulatedValue('low', new Date('2026-12-15T08:00:00.000Z'))).toBe(18);
  });

  it('drops Kanamkemer pressure during the example burst hour', () => {
    const burst = new Date('2026-12-15T11:00:00.000Z');
    const calm = new Date('2026-12-15T08:00:00.000Z');
    expect(simulatedValue('pressure', burst)).toBeLessThan(1);
    expect(simulatedValue('pressure', calm)).toBeGreaterThan(1);
  });

  it('gives the silent sensor a real reading from several hours ago', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const sensor: SensorDefinition = { ...lowTank, id: 'sensor-stale-napetet', pattern: 'stale', staleAfterMinutes: 180 };
    const series = simulatedSeries(sensor, now, 24);
    const latest = series.at(-1);
    expect(latest?.value).toBe(2.4);
    const ageHours = (now.getTime() - Date.parse(latest?.at ?? '') ) / 3_600_000;
    expect(ageHours).toBeGreaterThanOrEqual(STALE_LAG_HOURS);
    expect(ageHours).toBeLessThan(STALE_LAG_HOURS + 1);
  });

  it('keeps a fresh simulated day to between one and three alarms', () => {
    const assets = [
      'tank-central',
      'tank-kanamkemer',
      'bh-central',
      'pipe-kanamkemer',
      'bh-nakwamekwi-1',
      'tank-napetet',
      'pipe-napetet',
    ].map((id) => ({ id }) as Asset);
    const sensors = sampleSensors(assets);
    expect(sensors.length).toBe(9);
    for (let hour = 0; hour < 24; hour += 1) {
      const now = new Date(Date.UTC(2026, 11, 15, hour - 3, 5, 0));
      const snapshot = simulatedSnapshot(sensors, now);
      const active = snapshot.filter((row) => row.state !== 'ok');
      expect(active.length).toBeGreaterThanOrEqual(1);
      expect(active.length).toBeLessThanOrEqual(3);
      const ids = active.map((row) => row.sensor.id).sort();
      const expected = hour === 14
        ? ['sensor-pressure-kanamkemer', 'sensor-stale-napetet', 'sensor-tank-central']
        : ['sensor-stale-napetet', 'sensor-tank-central'];
      expect(ids).toEqual(expected);
      const silent = snapshot.find((row) => row.sensor.id === 'sensor-stale-napetet');
      expect(silent?.at).toBeTruthy();
      expect(silent?.state).toBe('stale');
    }
  });
});
