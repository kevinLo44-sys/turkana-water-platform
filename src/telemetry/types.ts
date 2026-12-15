export type SensorKind = 'tank_level' | 'flow' | 'pressure' | 'pump_status' | 'water_level' | 'chlorine' | 'power';
export type SensorPattern = 'low' | 'tank' | 'flow' | 'level' | 'pressure' | 'pump' | 'chlorine' | 'power' | 'stale';

export interface SensorDefinition {
  id: string;
  assetId: string;
  name: string;
  kind: SensorKind;
  unit: string;
  low: number | null;
  high: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
  staleAfterMinutes: number;
  pattern: SensorPattern;
}

export interface StoredReading {
  id: string;
  sensorId: string;
  at: string;
  value: number;
  unit: string;
  source: 'simulated' | 'csv' | 'remote';
}

export interface AlarmAck {
  id: string;
  acknowledgedAt: string;
  faultId: string | null;
}

export interface TelemetryReadingInput {
  sensorId: string;
  at: string;
  value: number;
  unit: string;
}

export interface TelemetryAdapter {
  name: string;
  pull(since: string | null): Promise<TelemetryReadingInput[]>;
  push(readings: TelemetryReadingInput[]): Promise<void>;
}
