import { readingState } from './alarms';
import type { Asset } from '../types';
import type { SensorDefinition } from '../telemetry/types';

/** Hours since the silent sensor last reported. Past the three-hour stale window, still a real timestamp. */
export const STALE_LAG_HOURS = 8;

/** Diurnal factor, higher in the morning and evening. Hour is 0–23 in East Africa Time. */
export function diurnalFactor(hour: number): number {
  const morning = Math.exp(-((hour - 8) ** 2) / 8);
  const evening = Math.exp(-((hour - 18) ** 2) / 10);
  return 0.45 + morning * 0.4 + evening * 0.35;
}

export function sampleSensors(assets: Asset[]): SensorDefinition[] {
  const has = (id: string) => assets.some((asset) => asset.id === id);
  const sensors: SensorDefinition[] = [];
  if (has('tank-central')) {
    sensors.push({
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
    });
  }
  if (has('tank-kanamkemer')) {
    sensors.push({
      id: 'sensor-tank-kanamkemer',
      assetId: 'tank-kanamkemer',
      name: 'Kanamkemer tank level',
      kind: 'tank_level',
      unit: '%',
      low: 25,
      high: 98,
      criticalLow: 12,
      criticalHigh: null,
      staleAfterMinutes: 180,
      pattern: 'tank',
    });
  }
  if (has('bh-central')) {
    sensors.push({
      id: 'sensor-flow-central',
      assetId: 'bh-central',
      name: 'Central borehole flow',
      kind: 'flow',
      unit: 'm³/h',
      low: 3,
      high: 30,
      criticalLow: 1,
      criticalHigh: 45,
      staleAfterMinutes: 180,
      pattern: 'flow',
    });
    sensors.push({
      id: 'sensor-level-central',
      assetId: 'bh-central',
      name: 'Central borehole water level',
      kind: 'water_level',
      unit: 'm',
      low: 28,
      high: null,
      criticalLow: 22,
      criticalHigh: null,
      staleAfterMinutes: 180,
      pattern: 'level',
    });
  }
  if (has('pipe-kanamkemer')) {
    sensors.push({
      id: 'sensor-pressure-kanamkemer',
      assetId: 'pipe-kanamkemer',
      name: 'Kanamkemer inlet pressure',
      kind: 'pressure',
      unit: 'bar',
      low: 1.2,
      high: 6,
      criticalLow: 0.8,
      criticalHigh: 8,
      staleAfterMinutes: 180,
      pattern: 'pressure',
    });
  }
  if (has('bh-nakwamekwi-1')) {
    sensors.push({
      id: 'sensor-pump-nakwamekwi',
      assetId: 'bh-nakwamekwi-1',
      name: 'Nakwamekwi pump',
      kind: 'pump_status',
      unit: 'state',
      low: null,
      high: null,
      criticalLow: null,
      criticalHigh: null,
      staleAfterMinutes: 360,
      pattern: 'pump',
    });
  }
  if (has('tank-napetet')) {
    sensors.push({
      id: 'sensor-chlorine-napetet',
      assetId: 'tank-napetet',
      name: 'Napetet chlorine residual',
      kind: 'chlorine',
      unit: 'mg/L',
      low: 0.2,
      high: 1.5,
      criticalLow: 0.1,
      criticalHigh: 2,
      staleAfterMinutes: 360,
      pattern: 'chlorine',
    });
    sensors.push({
      id: 'sensor-power-napetet',
      assetId: 'tank-napetet',
      name: 'Napetet generator',
      kind: 'power',
      unit: 'state',
      low: null,
      high: null,
      criticalLow: null,
      criticalHigh: null,
      staleAfterMinutes: 360,
      pattern: 'power',
    });
  }
  if (has('pipe-napetet')) {
    sensors.push({
      id: 'sensor-stale-napetet',
      assetId: 'pipe-napetet',
      name: 'Napetet pressure (silent)',
      kind: 'pressure',
      unit: 'bar',
      low: 1,
      high: 6,
      criticalLow: 0.5,
      criticalHigh: 8,
      staleAfterMinutes: 180,
      pattern: 'stale',
    });
  }
  return sensors;
}

export function simulatedValue(pattern: SensorDefinition['pattern'], at: Date, now: Date = new Date()): number | null {
  if (pattern === 'stale') {
    const ageHours = (now.getTime() - at.getTime()) / 3_600_000;
    if (ageHours + 1e-9 < STALE_LAG_HOURS) return null;
    return 2.4;
  }
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Africa/Nairobi' }).format(at));
  const day = diurnalFactor(hour);
  if (pattern === 'low') return 18;
  if (pattern === 'tank') return Math.round(64 + day * 12);
  if (pattern === 'flow') return Math.round((11 + day * 4) * 10) / 10;
  if (pattern === 'level') return Math.round((44 - day * 2) * 10) / 10;
  if (pattern === 'pressure') return hour === 14 ? 0.45 : Math.round((2.6 + day * 0.5) * 10) / 10;
  if (pattern === 'pump') return 1;
  if (pattern === 'chlorine') return Math.round((0.45 + day * 0.15) * 100) / 100;
  if (pattern === 'power') return 0;
  return null;
}

export function simulatedSeries(sensor: SensorDefinition, now: Date, hours: number): Array<{ at: string; value: number }> {
  const points: Array<{ at: string; value: number }> = [];
  const start = now.getTime() - hours * 3_600_000;
  for (let time = start; time <= now.getTime(); time += 3_600_000) {
    const value = simulatedValue(sensor.pattern, new Date(time), now);
    if (value == null) continue;
    points.push({ at: new Date(time).toISOString(), value });
  }
  if (sensor.pattern !== 'stale') {
    const current = simulatedValue(sensor.pattern, now, now);
    const last = points.at(-1);
    if (current != null && (!last || Math.abs(Date.parse(last.at) - now.getTime()) > 1_000)) {
      points.push({ at: now.toISOString(), value: current });
    }
  }
  return points;
}

export interface SimulatedPoint {
  sensor: SensorDefinition;
  at: string | null;
  value: number | null;
  state: ReturnType<typeof readingState> | 'stale';
}

/** Latest simulated point for each sensor, judged at `now`. */
export function simulatedSnapshot(sensors: SensorDefinition[], now: Date): SimulatedPoint[] {
  return sensors.map((sensor) => {
    const series = simulatedSeries(sensor, now, 48);
    const latest = series.at(-1) ?? null;
    const state = latest
      ? readingState({ value: latest.value, at: latest.at, now: now.toISOString(), thresholds: sensor })
      : 'stale';
    return { sensor, at: latest?.at ?? null, value: latest?.value ?? null, state };
  });
}
