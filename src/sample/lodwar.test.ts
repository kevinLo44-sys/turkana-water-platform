import { describe, expect, it } from 'vitest';
import { isInTurkana } from '../domain/geo';
import { assessPermit } from '../domain/permitAlerts';
import { computeWaterBalance, volumeInMonth } from '../domain/waterBalance';
import { buildSampleData } from './lodwar';

describe('Lodwar sample', () => {
  const sample = buildSampleData();

  it('sets the November system balance at 52% NRW', () => {
    const row = sample.balances.find((item) => item.month === '2026-11' && item.zoneId === null);
    expect(row).toBeTruthy();
    const result = computeWaterBalance(row!.systemInputM3, row!.billedAuthorisedM3);
    expect(result.nrwPercent).toBe(52);
  });

  it('keeps every asset inside Turkana and gives every borehole a permit', () => {
    for (const asset of sample.assets) {
      const points = asset.geometry.type === 'Point' ? [asset.geometry.coordinates] : asset.geometry.coordinates;
      for (const [lng, lat] of points) expect(isInTurkana(lng, lat)).toBe(true);
    }
    const boreholes = sample.assets.filter((asset) => asset.type === 'borehole').map((asset) => asset.id);
    expect(boreholes.length).toBeGreaterThan(0);
    for (const id of boreholes) expect(sample.permits.some((permit) => permit.sourceId === id)).toBe(true);
  });

  it('raises the sample permit alerts for mid-December 2026', () => {
    const asOf = '2026-12-14';
    const levels = Object.fromEntries(
      sample.permits.map((permit) => {
        const volume = volumeInMonth(sample.productionLogs, '2026-12', new Set([permit.sourceId]));
        return [permit.sourceId, assessPermit(permit, volume, '2026-12', asOf).overall];
      }),
    );
    expect(levels['bh-nawoitorong']).toBe('critical');
    expect(levels['bh-napetet']).toBe('critical');
    expect(levels['bh-kanamkemer']).toBe('warning');
    expect(levels['bh-nakwamekwi-2']).toBe('warning');
    expect(levels['bh-nakwamekwi-1']).toBe('ok');
    expect(levels['bh-central']).toBe('ok');
  });
});
