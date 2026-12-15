import { describe, expect, it } from 'vitest';
import { ASSET_TEMPLATE, PERMIT_TEMPLATE, PRODUCTION_TEMPLATE, importPermitTable, importProductionTable, resolveSource } from './templates';

const sources = [
  { id: 'bh-central', name: 'Lodwar Central BH' },
  { id: 'bh-napetet', name: 'Napetet BH1' },
];

describe('resolveSource', () => {
  it('matches an id or a unique name', () => {
    expect(resolveSource('bh-central', sources)).toEqual({ id: 'bh-central' });
    expect(resolveSource('napetet bh1', sources)).toEqual({ id: 'bh-napetet' });
    expect('error' in resolveSource('missing', sources)).toBe(true);
  });
});

describe('importProductionTable', () => {
  it('skips the example row and accepts a reading matched by name', () => {
    const csv = `${PRODUCTION_TEMPLATE} ,Napetet BH1,,2026-12-02,48,,5.5,51,diesel,Ran on diesel\n`;
    const result = importProductionTable(csv, sources, [], '2026-12-14T00:00:00Z');
    expect(result.skippedExamples).toBe(1);
    expect(result.issues).toEqual([]);
    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]).toMatchObject({ sourceId: 'bh-napetet', date: '2026-12-02', volumeM3: 48, energySource: 'diesel' });
  });

  it('reports a bad date, an unknown borehole and a duplicate day', () => {
    const csv = [
      'sourceName,date,volumeM3,energySource',
      'Napetet BH1,02/12/2026,10,solar',
      'Nowhere,2026-12-02,10,wind',
      'bh-central,2026-12-01,10,solar',
      'bh-central,2026-12-01,12,grid',
    ].join('\n');
    const result = importProductionTable(csv, sources, [], '2026-12-14T00:00:00Z');
    expect(result.accepted).toHaveLength(1);
    expect(result.issues.map((issue) => issue.row)).toEqual([2, 3, 5]);
    expect(result.issues[0].message).toMatch(/valid date/);
    expect(result.issues[1].message).toMatch(/No borehole/);
    expect(result.issues[2].message).toMatch(/already has a reading/);
  });

  it('does not overwrite a reading already on the device', () => {
    const csv = 'sourceId,date,volumeM3\nbh-central,2026-12-01,10\n';
    const result = importProductionTable(csv, sources, [{ id: 'log-existing', sourceId: 'bh-central', date: '2026-12-01' }], '2026-12-14T00:00:00Z');
    expect(result.accepted).toHaveLength(0);
    expect(result.issues[0].field).toBe('date');
  });
});

describe('importPermitTable', () => {
  it('skips the example and rejects an expiry before the issue date', () => {
    const csv = `${PERMIT_TEMPLATE} ,bh-napetet,,WRA/TUR/9,TUWASCO,80,2024-01-01,2023-01-01,Renewal\n`;
    const result = importPermitTable(csv, sources, 'Turkana Urban Water and Sewerage Company', '2026-12-14T00:00:00Z');
    expect(result.skippedExamples).toBe(1);
    expect(result.accepted).toHaveLength(0);
    expect(result.issues[0].message).toMatch(/before the issued date/);
  });

  it('accepts a permit matched by source id', () => {
    const csv = 'sourceId,permitNumber,permittedDailyM3,issuedDate,expiryDate\nbh-central,WRA/1,200,2024-01-01,2028-01-01\n';
    const result = importPermitTable(csv, sources, 'TUWASCO', '2026-12-14T00:00:00Z');
    expect(result.issues).toEqual([]);
    expect(result.accepted[0]).toMatchObject({ sourceId: 'bh-central', permitNumber: 'WRA/1', permittedDailyM3: 200, holder: 'TUWASCO' });
  });
});

describe('templates', () => {
  it('ships a header and an example row for each table', () => {
    for (const file of [ASSET_TEMPLATE, PRODUCTION_TEMPLATE, PERMIT_TEMPLATE]) {
      expect(file.split('\n')[0].length).toBeGreaterThan(10);
      expect(file).toContain('EXAMPLE');
    }
  });
});
