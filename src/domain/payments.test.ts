import { describe, expect, it } from 'vitest';
import { duplicateMpesaCode, isValidMpesaCode, paymentTotals, validatePayment } from './payments';
import type { PaymentLog } from '../types';

const sample: PaymentLog[] = [
  {
    id: 'pay-1',
    assetId: 'kiosk-central',
    zoneId: 'zone-central',
    mpesaCode: 'SMPL000001',
    amountKes: 50,
    paidOn: '2026-12-14',
    purpose: 'water_sales',
    notes: 'Sample',
    updatedAt: '2026-12-14T08:00:00.000Z',
  },
  {
    id: 'pay-2',
    assetId: 'kiosk-napetet',
    zoneId: 'zone-napetet',
    mpesaCode: 'SMPL000002',
    amountKes: 200,
    paidOn: '2026-12-14',
    purpose: 'bill',
    notes: 'Sample',
    updatedAt: '2026-12-14T09:00:00.000Z',
  },
];

describe('M-Pesa reference logging', () => {
  it('accepts a 10-character uppercase alphanumeric code', () => {
    expect(isValidMpesaCode('SMPL000001')).toBe(true);
    expect(isValidMpesaCode('smpl000001')).toBe(true);
    expect(isValidMpesaCode('SHORT')).toBe(false);
    expect(isValidMpesaCode('SMPL-00001')).toBe(false);
  });

  it('flags a duplicate confirmation code', () => {
    expect(duplicateMpesaCode(sample, 'smpl000001')?.id).toBe('pay-1');
    const check = validatePayment({
      mpesaCode: 'SMPL000001',
      amountKes: 40,
      paidOn: '2026-12-15',
      purpose: 'water_sales',
      assetId: 'kiosk-central',
    }, sample);
    expect(check.ok).toBe(false);
  });

  it('totals a day by kiosk and by zone', () => {
    const byKiosk = paymentTotals(sample, {
      period: 'day',
      on: '2026-12-14',
      groupBy: 'kiosk',
      labelOf: (id) => id ?? 'Unassigned',
    });
    expect(byKiosk[0]).toMatchObject({ key: 'kiosk-napetet', amountKes: 200, count: 1 });
    const byZone = paymentTotals(sample, {
      period: 'month',
      on: '2026-12',
      groupBy: 'zone',
      labelOf: (id) => id ?? 'Unassigned',
    });
    expect(byZone.reduce((sum, row) => sum + row.amountKes, 0)).toBe(250);
  });
});
