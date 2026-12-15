import { describe, expect, it } from 'vitest';
import { importTelemetryCsv } from './csv';

describe('telemetry CSV', () => {
  it('accepts a reading and reports a bad timestamp', () => {
    const result = importTelemetryCsv([
      'sensor_id,timestamp,value,unit',
      'sensor-tank-central,2026-12-15T06:00:00Z,18,%',
      'sensor-tank-central,not-a-time,4,%',
    ].join('\n'));
    expect(result.readings).toHaveLength(1);
    expect(result.issues[0]?.message).toMatch(/timestamp/);
  });
});
