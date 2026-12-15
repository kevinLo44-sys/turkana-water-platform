export type AlarmState = 'ok' | 'low' | 'high' | 'critical' | 'stale';

export interface Thresholds {
  low: number | null;
  high: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
  staleAfterMinutes: number;
}

export function classifyValue(value: number, thresholds: Thresholds): Exclude<AlarmState, 'stale'> {
  if (thresholds.criticalLow != null && value <= thresholds.criticalLow) return 'critical';
  if (thresholds.criticalHigh != null && value >= thresholds.criticalHigh) return 'critical';
  if (thresholds.low != null && value <= thresholds.low) return 'low';
  if (thresholds.high != null && value >= thresholds.high) return 'high';
  return 'ok';
}

export function readingState(input: {
  value: number;
  at: string;
  now: string;
  thresholds: Thresholds;
}): AlarmState {
  const ageMinutes = (Date.parse(input.now) - Date.parse(input.at)) / 60_000;
  if (!Number.isFinite(ageMinutes) || ageMinutes > input.thresholds.staleAfterMinutes) return 'stale';
  return classifyValue(input.value, input.thresholds);
}

export function isActiveAlarm(state: AlarmState): boolean {
  return state !== 'ok';
}
