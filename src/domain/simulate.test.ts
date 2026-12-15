import { describe, expect, it } from 'vitest';
import { diurnalFactor, simulatedSeries, simulatedValue } from './simulate';
import type { SensorDefinition } from '../telemetry/types';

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

  it('omits fresh points for the silent sensor', () => {
    const sensor: SensorDefinition = { ...lowTank, id: 'sensor-stale-napetet', pattern: 'stale' };
    const series = simulatedSeries(sensor, new Date('2026-12-15T12:00:00.000Z'), 24);
    expect(series).toEqual([]);
  });
});
