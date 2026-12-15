import type { TelemetryReadingInput } from './types';

export const TELEMETRY_TEMPLATE = 'sensor_id,timestamp,value,unit\nsensor-tank-central,2026-12-15T06:00:00Z,18,%\n';

export interface TelemetryIssue {
  row: number;
  message: string;
}

export function importTelemetryCsv(text: string): { readings: TelemetryReadingInput[]; issues: TelemetryIssue[] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const readings: TelemetryReadingInput[] = [];
  const issues: TelemetryIssue[] = [];
  if (lines.length === 0) return { readings, issues: [{ row: 1, message: 'The file is empty.' }] };
  const header = lines[0].toLowerCase().split(',').map((cell) => cell.trim());
  const sensorIndex = header.indexOf('sensor_id');
  const timeIndex = header.findIndex((cell) => cell === 'timestamp' || cell === 'time');
  const valueIndex = header.indexOf('value');
  const unitIndex = header.indexOf('unit');
  if (sensorIndex < 0 || timeIndex < 0 || valueIndex < 0 || unitIndex < 0) {
    return { readings, issues: [{ row: 1, message: 'Use the columns sensor_id, timestamp, value, unit.' }] };
  }
  lines.slice(1).forEach((line, index) => {
    const row = index + 2;
    const cells = line.split(',').map((cell) => cell.trim());
    const sensorId = cells[sensorIndex] ?? '';
    const at = cells[timeIndex] ?? '';
    const value = Number(cells[valueIndex]);
    const unit = cells[unitIndex] ?? '';
    if (!sensorId || sensorId === 'EXAMPLE') {
      issues.push({ row, message: 'Enter a sensor id.' });
      return;
    }
    if (!Number.isFinite(Date.parse(at))) {
      issues.push({ row, message: 'Enter a timestamp such as 2026-12-15T06:00:00Z.' });
      return;
    }
    if (!Number.isFinite(value)) {
      issues.push({ row, message: 'Value must be a number.' });
      return;
    }
    if (!unit) {
      issues.push({ row, message: 'Enter a unit.' });
      return;
    }
    readings.push({ sensorId, at: new Date(at).toISOString(), value, unit });
  });
  return { readings, issues };
}
