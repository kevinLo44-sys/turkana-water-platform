import { describe, expect, it } from 'vitest';
import { countPumpStatuses, downPumps, hoursDown, nextStatusSince, pumpStatusFromReading, validatePumpStatus } from './pumps';
import type { PumpStatus } from '../types';

function row(partial: Partial<PumpStatus> & Pick<PumpStatus, 'assetId' | 'status' | 'statusSince'>): PumpStatus {
  return {
    id: `pump-status-${partial.assetId}`,
    panelNotes: '',
    hoursRunToday: null,
    lastCheckedBy: 'Production crew',
    lastCheckedAt: partial.statusSince,
    source: 'simulated',
    notes: 'Simulated sample',
    updatedAt: partial.statusSince,
    ...partial,
  };
}

describe('pump status', () => {
  it('maps telemetry pump_status readings onto the four states', () => {
    expect(pumpStatusFromReading(1)).toBe('running');
    expect(pumpStatusFromReading(0.4)).toBe('low_power');
    expect(pumpStatusFromReading(0)).toBe('off');
  });

  it('lists off and faulty pumps longest down first', () => {
    const rows = [
      row({ assetId: 'pump-a', status: 'running', statusSince: '2026-12-20T06:00:00.000Z' }),
      row({ assetId: 'pump-b', status: 'off', statusSince: '2026-12-21T06:00:00.000Z' }),
      row({ assetId: 'pump-c', status: 'fault', statusSince: '2026-12-18T06:00:00.000Z' }),
      row({ assetId: 'pump-d', status: 'low_power', statusSince: '2026-12-19T06:00:00.000Z' }),
    ];
    expect(countPumpStatuses(rows)).toEqual({ running: 1, low_power: 1, off: 1, fault: 1 });
    expect(downPumps(rows).map((item) => item.assetId)).toEqual(['pump-c', 'pump-b']);
    expect(hoursDown('2026-12-21T06:00:00.000Z', '2026-12-22T06:00:00.000Z')).toBe(24);
  });

  it('keeps statusSince when the state does not change', () => {
    const previous = row({ assetId: 'pump-a', status: 'off', statusSince: '2026-12-18T06:00:00.000Z' });
    expect(nextStatusSince(previous, 'off', '2026-12-22T06:00:00.000Z')).toBe('2026-12-18T06:00:00.000Z');
    expect(nextStatusSince(previous, 'running', '2026-12-22T06:00:00.000Z')).toBe('2026-12-22T06:00:00.000Z');
  });

  it('rejects hours outside a day', () => {
    expect(validatePumpStatus({ status: 'running', hoursRunToday: 25, lastCheckedBy: 'Production crew' }).ok).toBe(false);
    expect(validatePumpStatus({ status: 'fault', hoursRunToday: 0, lastCheckedBy: 'Production crew' }).ok).toBe(true);
  });
});
