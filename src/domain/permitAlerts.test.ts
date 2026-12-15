import { describe, expect, it } from 'vitest';
import { daysBetween, monthWindow } from './dates';
import { assessPermit } from './permitAlerts';

const base = {
  id: 'p1',
  sourceId: 'bh-1',
  permitNumber: 'WRA/TEST/1',
  permittedDailyM3: 100,
  expiryDate: '2028-01-01',
};

describe('month window', () => {
  it('counts inclusive days elapsed inside the month', () => {
    const window = monthWindow('2026-12', '2026-12-13');
    expect(window).toEqual({ start: '2026-12-01', end: '2026-12-13', daysElapsed: 13, daysInMonth: 31 });
  });

  it('uses the full month once the date is past it', () => {
    expect(monthWindow('2026-11', '2026-12-13')?.daysElapsed).toBe(30);
  });

  it('reports a future month as not started', () => {
    expect(monthWindow('2027-01', '2026-12-13')?.daysElapsed).toBe(0);
  });

  it('knows February 2026 has 28 days and February 2024 has 29', () => {
    expect(monthWindow('2026-02', '2026-03-01')?.daysInMonth).toBe(28);
    expect(monthWindow('2024-02', '2024-03-01')?.daysInMonth).toBe(29);
  });
});

describe('permit expiry', () => {
  it('marks an expired permit as critical', () => {
    const result = assessPermit({ ...base, expiryDate: '2026-10-31' }, 0, '2026-12', '2026-12-13');
    expect(result.expiry.level).toBe('critical');
    expect(result.expiry.daysRemaining).toBe(daysBetween('2026-12-13', '2026-10-31'));
    expect(result.expiry.message).toMatch(/expired/);
    expect(result.overall).toBe('critical');
  });

  it('treats expiry today and within 30 days as critical', () => {
    expect(assessPermit({ ...base, expiryDate: '2026-12-13' }, 0, '2026-12', '2026-12-13').expiry.level).toBe('critical');
    expect(assessPermit({ ...base, expiryDate: '2027-01-12' }, 0, '2026-12', '2026-12-13').expiry.level).toBe('critical');
    expect(assessPermit({ ...base, expiryDate: '2027-01-12' }, 0, '2026-12', '2026-12-13').expiry.daysRemaining).toBe(30);
  });

  it('warns between 31 and 90 days and stays quiet after that', () => {
    expect(assessPermit({ ...base, expiryDate: '2027-01-13' }, 0, '2026-12', '2026-12-13').expiry.level).toBe('warning');
    expect(assessPermit({ ...base, expiryDate: '2027-03-13' }, 0, '2026-12', '2026-12-13').expiry.level).toBe('warning');
    expect(assessPermit({ ...base, expiryDate: '2027-03-13' }, 0, '2026-12', '2026-12-13').expiry.daysRemaining).toBe(90);
    expect(assessPermit({ ...base, expiryDate: '2027-03-14' }, 0, '2026-12', '2026-12-13').expiry.level).toBe('ok');
  });
});

describe('permit volume', () => {
  it('warns at 80% of the permitted daily rate and stays quiet below that', () => {
    const warning = assessPermit(base, 1040, '2026-12', '2026-12-13');
    expect(warning.volume.allowedToDateM3).toBe(1300);
    expect(warning.volume.level).toBe('warning');
    expect(warning.volume.message).toMatch(/nearing the permitted daily rate/);

    const quiet = assessPermit(base, 1027, '2026-12', '2026-12-13');
    expect(quiet.volume.ratioToDate).toBeLessThan(0.8);
    expect(quiet.volume.level).toBe('ok');
  });

  it('is critical when abstraction is above the permitted daily rate', () => {
    const result = assessPermit(base, 1300, '2026-12', '2026-12-13');
    expect(result.volume.level).toBe('critical');
    expect(result.volume.message).toMatch(/above the permitted daily rate/);
    expect(result.overall).toBe('critical');
  });

  it('is critical when the monthly cap is already used up', () => {
    const result = assessPermit({ ...base, permittedDailyM3: 10 }, 310, '2026-12', '2026-12-10');
    expect(result.volume.allowedMonthM3).toBe(310);
    expect(result.volume.level).toBe('critical');
    expect(result.volume.message).toMatch(/permitted volume/);
  });

  it('does not check volume for a month that has not started', () => {
    const result = assessPermit(base, 0, '2027-01', '2026-12-13');
    expect(result.volume.level).toBe('ok');
    expect(result.volume.ratioToDate).toBeNull();
    expect(result.volume.message).toMatch(/has not started/);
  });

  it('rejects a zero or negative permitted volume', () => {
    expect(assessPermit({ ...base, permittedDailyM3: 0 }, 10, '2026-12', '2026-12-13').ok).toBe(false);
    expect(assessPermit(base, -1, '2026-12', '2026-12-13').ok).toBe(false);
    expect(assessPermit({ ...base, expiryDate: 'yesterday' }, 0, '2026-12', '2026-12-13').ok).toBe(false);
  });

  it('keeps the more severe of the expiry and volume alerts', () => {
    const result = assessPermit({ ...base, expiryDate: '2027-02-20' }, 1300, '2026-12', '2026-12-13');
    expect(result.expiry.level).toBe('warning');
    expect(result.volume.level).toBe('critical');
    expect(result.overall).toBe('critical');
    expect(result.messages).toHaveLength(2);
  });
});
