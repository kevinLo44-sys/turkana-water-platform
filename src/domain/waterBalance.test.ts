import { describe, expect, it } from 'vitest';
import { computeWaterBalance, monthlyProduction, preferredMonth, summariseMonth, volumeInMonth } from './waterBalance';

describe('computeWaterBalance', () => {
  it('computes a 52% non-revenue water figure', () => {
    const result = computeWaterBalance(18600, 8928);
    expect(result.ok).toBe(true);
    expect(result.nrwM3).toBe(9672);
    expect(result.nrwPercent).toBe(52);
    expect(result.warnings).toEqual([]);
  });

  it('leaves the percentage undefined when system input is zero', () => {
    const result = computeWaterBalance(0, 0);
    expect(result.ok).toBe(true);
    expect(result.nrwPercent).toBeNull();
    expect(result.warnings[0]).toMatch(/not defined/);
  });

  it('warns when authorised consumption is recorded without system input', () => {
    const result = computeWaterBalance(0, 10);
    expect(result.nrwM3).toBe(-10);
    expect(result.nrwPercent).toBeNull();
    expect(result.warnings).toHaveLength(2);
  });

  it('rejects negative volumes', () => {
    const result = computeWaterBalance(-1, 10);
    expect(result.ok).toBe(false);
    expect(result.nrwPercent).toBeNull();
  });

  it('rejects values that are not numbers', () => {
    const result = computeWaterBalance(Number.NaN, 10);
    expect(result.ok).toBe(false);
  });

  it('warns when authorised consumption exceeds system input', () => {
    const result = computeWaterBalance(100, 140);
    expect(result.ok).toBe(true);
    expect(result.nrwM3).toBe(-40);
    expect(result.nrwPercent).toBe(-40);
    expect(result.warnings[0]).toMatch(/higher than system input/);
  });
});

describe('summariseMonth', () => {
  const entries = [
    { month: '2026-11', zoneId: null, systemInputM3: 18600, billedAuthorisedM3: 8928 },
    { month: '2026-11', zoneId: 'central', systemInputM3: 6000, billedAuthorisedM3: 3000 },
    { month: '2026-11', zoneId: 'north', systemInputM3: 4000, billedAuthorisedM3: 1600 },
    { month: '2026-10', zoneId: 'central', systemInputM3: 1000, billedAuthorisedM3: 400 },
    { month: '2026-10', zoneId: 'north', systemInputM3: 500, billedAuthorisedM3: 250 },
  ];

  it('uses the whole-system entry as the headline when one exists', () => {
    const summary = summariseMonth(entries, '2026-11');
    expect(summary.headlineSource).toBe('system');
    expect(summary.headline?.nrwPercent).toBe(52);
    expect(summary.zones).toHaveLength(2);
    expect(summary.zoneSum?.systemInputM3).toBe(10000);
  });

  it('derives a system total from zones when no system row is stored', () => {
    const summary = summariseMonth(entries, '2026-10');
    expect(summary.headlineSource).toBe('zones');
    expect(summary.system).toBeNull();
    expect(summary.headline?.systemInputM3).toBe(1500);
    expect(summary.headline?.billedAuthorisedM3).toBe(650);
    expect(summary.headline?.nrwM3).toBe(850);
  });

  it('returns an empty summary for a month with no rows', () => {
    const summary = summariseMonth(entries, '2026-12');
    expect(summary.headlineSource).toBe('none');
    expect(summary.headline).toBeNull();
  });
});

describe('production totals', () => {
  const logs = [
    { sourceId: 'a', date: '2026-12-01', volumeM3: 10 },
    { sourceId: 'b', date: '2026-12-02', volumeM3: 5 },
    { sourceId: 'a', date: '2026-11-30', volumeM3: 99 },
    { sourceId: 'a', date: '2026-12-03', volumeM3: -4 },
  ];

  it('sums one month and can limit the sources', () => {
    expect(volumeInMonth(logs, '2026-12')).toBe(15);
    expect(volumeInMonth(logs, '2026-12', new Set(['a']))).toBe(10);
    expect(volumeInMonth(logs, '2026-11')).toBe(99);
  });

  it('groups a production trend by month', () => {
    expect(monthlyProduction(logs)).toEqual([
      { month: '2026-11', volumeM3: 99 },
      { month: '2026-12', volumeM3: 15 },
    ]);
  });

  it('prefers the current month when it has readings', () => {
    expect(preferredMonth(['2026-11-30', '2026-12-01'], '2026-12-14')).toBe('2026-12');
    expect(preferredMonth(['2026-11-30'], '2027-03-01')).toBe('2026-11');
    expect(preferredMonth([], '2026-12-14')).toBe('2026-12');
  });
});
