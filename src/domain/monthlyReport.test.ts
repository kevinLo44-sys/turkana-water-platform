import { describe, expect, it } from 'vitest';
import { buildMonthlyReport } from './monthlyReport';

const permit = {
  id: 'p1',
  sourceId: 'bh-1',
  permitNumber: 'WRA/TEST/1',
  permittedDailyM3: 100,
  expiryDate: '2028-01-01',
};

describe('buildMonthlyReport', () => {
  const report = buildMonthlyReport({
    month: '2026-11',
    asOf: '2026-12-14',
    logs: [
      { sourceId: 'bh-1', date: '2026-11-01', volumeM3: 100, pumpHours: 8, energySource: 'solar' },
      { sourceId: 'bh-1', date: '2026-11-02', volumeM3: 50, pumpHours: 4, energySource: 'solar' },
      { sourceId: 'bh-2', date: '2026-11-02', volumeM3: 80, pumpHours: 6, energySource: 'grid' },
      { sourceId: 'bh-1', date: '2026-12-01', volumeM3: 999, pumpHours: 8, energySource: 'solar' },
    ],
    balances: [{ month: '2026-11', zoneId: null, systemInputM3: 18600, billedAuthorisedM3: 8928 }],
    faults: [
      { status: 'open', priority: 'high', reportedAt: '2026-11-05T08:00:00+03:00', closedAt: null },
      { status: 'closed', priority: 'low', reportedAt: '2026-11-01T08:00:00Z', closedAt: '2026-11-01T20:00:00Z' },
      { status: 'closed', priority: 'low', reportedAt: '2026-11-02T08:00:00Z', closedAt: '2026-11-03T08:00:00Z' },
      { status: 'open', priority: 'low', reportedAt: '2026-12-01T08:00:00Z', closedAt: null },
    ],
    permits: [permit, { ...permit, id: 'p2', sourceId: 'bh-2', permittedDailyM3: 1, permitNumber: 'WRA/TEST/2' }],
  });

  it('sums production for the month and ignores other months', () => {
    expect(report.productionTotalM3).toBe(230);
    expect(report.meanPumpHours).toBe(6);
    expect(report.bySource[0]).toMatchObject({ sourceId: 'bh-1', volumeM3: 150, readings: 2 });
    expect(report.byEnergy).toEqual([
      { energy: 'solar', volumeM3: 150 },
      { energy: 'grid', volumeM3: 80 },
    ]);
  });

  it('uses the saved balance for NRW', () => {
    expect(report.balance.headline?.nrwPercent).toBe(52);
  });

  it('counts faults reported, closed, and still open at month end', () => {
    expect(report.faultsReported).toBe(3);
    expect(report.faultsClosed).toBe(2);
    expect(report.faultsOpenAtMonthEnd).toBe(1);
    expect(report.averageCloseHours).toBe(18);
  });

  it('checks permits against that month’s abstraction', () => {
    const tight = report.permits.find((item) => item.permitNumber === 'WRA/TEST/2');
    expect(tight?.volume.level).toBe('critical');
    const comfortable = report.permits.find((item) => item.permitNumber === 'WRA/TEST/1');
    expect(comfortable?.volume.level).toBe('ok');
  });

  it('returns an empty production section when the month has no readings', () => {
    const empty = buildMonthlyReport({ month: '2026-08', asOf: '2026-12-14', logs: [], balances: [], faults: [], permits: [] });
    expect(empty.productionTotalM3).toBe(0);
    expect(empty.meanPumpHours).toBeNull();
    expect(empty.balance.headline).toBeNull();
  });
});
