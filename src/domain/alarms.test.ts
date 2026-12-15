import { describe, expect, it } from 'vitest';
import { classifyValue, readingState } from './alarms';

const thresholds = { low: 25, high: 90, criticalLow: 10, criticalHigh: 110, staleAfterMinutes: 180 };

describe('alarm thresholds', () => {
  it('marks a tank below the low line and a tank below the critical line', () => {
    expect(classifyValue(18, thresholds)).toBe('low');
    expect(classifyValue(8, thresholds)).toBe('critical');
    expect(classifyValue(50, thresholds)).toBe('ok');
    expect(classifyValue(95, thresholds)).toBe('high');
  });

  it('treats an old reading as stale even when the value would otherwise be fine', () => {
    expect(readingState({
      value: 50,
      at: '2026-12-14T00:00:00.000Z',
      now: '2026-12-15T08:00:00.000Z',
      thresholds,
    })).toBe('stale');
  });
});
