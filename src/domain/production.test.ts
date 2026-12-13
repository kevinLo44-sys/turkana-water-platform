import { describe, expect, it } from 'vitest';
import { duplicateLogId, validateProduction, volumeFromMeter } from './production';

describe('volumeFromMeter', () => {
  it('returns the difference between readings', () => {
    expect(volumeFromMeter(1000, 1125.4)).toBe(125.4);
  });

  it('does not invent a volume when the meter has gone backwards or is blank', () => {
    expect(volumeFromMeter(100, 90)).toBeNull();
    expect(volumeFromMeter(null, 90)).toBeNull();
    expect(volumeFromMeter(10, null)).toBeNull();
  });
});

describe('duplicateLogId', () => {
  const logs = [{ id: 'log-1', sourceId: 'bh-1', date: '2026-12-13' }];

  it('finds another reading for the same source and day', () => {
    expect(duplicateLogId(logs, { id: null, sourceId: 'bh-1', date: '2026-12-13' })).toBe('log-1');
    expect(duplicateLogId(logs, { id: 'log-1', sourceId: 'bh-1', date: '2026-12-13' })).toBeNull();
    expect(duplicateLogId(logs, { id: null, sourceId: 'bh-1', date: '2026-12-14' })).toBeNull();
  });
});

describe('validateProduction', () => {
  const valid = { date: '2026-12-13', volumeM3: 120, pumpHours: 8, meterReadingM3: 1000, waterLevelM: 42 };

  it('accepts a normal reading and warns on a zero volume', () => {
    expect(validateProduction(valid)).toEqual({ ok: true, warnings: [] });
    const zero = validateProduction({ ...valid, volumeM3: 0 });
    expect(zero.ok).toBe(true);
    if (zero.ok) expect(zero.warnings[0]).toMatch(/zero/);
  });

  it('rejects bad dates, hours, meters and water levels', () => {
    expect(validateProduction({ ...valid, date: '13/12/2026' }).ok).toBe(false);
    expect(validateProduction({ ...valid, volumeM3: -1 }).ok).toBe(false);
    expect(validateProduction({ ...valid, pumpHours: 24.5 }).ok).toBe(false);
    expect(validateProduction({ ...valid, meterReadingM3: -2 }).ok).toBe(false);
    expect(validateProduction({ ...valid, waterLevelM: 900 }).ok).toBe(false);
    expect(validateProduction({ ...valid, pumpHours: null, meterReadingM3: null, waterLevelM: null }).ok).toBe(true);
  });
});
