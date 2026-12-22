import type { Asset, PumpRunStatus, PumpStatus } from '../types';

export const PUMP_STATUS_LABEL: Record<PumpRunStatus, string> = {
  running: 'Running',
  low_power: 'Low power',
  off: 'Off',
  fault: 'Fault',
};

export const PUMP_STATUS_COLOUR: Record<PumpRunStatus, string> = {
  running: '#1f7a4d',
  low_power: '#b45309',
  off: '#6d7471',
  fault: '#9f1239',
};

export function isPumpAsset(asset: Asset): boolean {
  return asset.type === 'pump' || asset.type === 'borehole';
}

export function pumpStatusId(assetId: string): string {
  return `pump-status-${assetId}`;
}

/** Map a telemetry `pump_status` reading onto the four hand-entered states. */
export function pumpStatusFromReading(value: number): PumpRunStatus {
  if (!Number.isFinite(value)) return 'off';
  if (value >= 1) return 'running';
  if (value > 0) return 'low_power';
  return 'off';
}

export function isDown(status: PumpRunStatus): boolean {
  return status === 'off' || status === 'fault';
}

export function countPumpStatuses(rows: PumpStatus[]): Record<PumpRunStatus, number> {
  const counts: Record<PumpRunStatus, number> = { running: 0, low_power: 0, off: 0, fault: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

/** Pumps that are off or faulty, longest down first. */
export function downPumps(rows: PumpStatus[]): PumpStatus[] {
  return rows
    .filter((row) => isDown(row.status))
    .slice()
    .sort((a, b) => a.statusSince.localeCompare(b.statusSince) || a.assetId.localeCompare(b.assetId));
}

export function hoursDown(statusSince: string, now = new Date().toISOString()): number | null {
  const start = Date.parse(statusSince);
  const end = Date.parse(now);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return (end - start) / 3_600_000;
}

export function validatePumpStatus(draft: {
  status: string;
  hoursRunToday: number | null;
  lastCheckedBy: string;
}): { ok: true } | { ok: false; message: string } {
  if (!['running', 'low_power', 'off', 'fault'].includes(draft.status)) {
    return { ok: false, message: 'Choose running, low power, off or fault.' };
  }
  if (draft.hoursRunToday != null && (!Number.isFinite(draft.hoursRunToday) || draft.hoursRunToday < 0 || draft.hoursRunToday > 24)) {
    return { ok: false, message: 'Hours run today must be between 0 and 24.' };
  }
  if (draft.lastCheckedBy.trim().length > 40) {
    return { ok: false, message: 'Use a crew label, not a long personal name.' };
  }
  return { ok: true };
}

export function nextStatusSince(previous: PumpStatus | null, status: PumpRunStatus, at: string): string {
  if (!previous || previous.status !== status) return at;
  return previous.statusSince;
}
