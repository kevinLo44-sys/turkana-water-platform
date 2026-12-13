import { parseISODate } from './dates';

export function volumeFromMeter(previous: number | null, current: number | null): number | null {
  if (previous == null || current == null) return null;
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return null;
  if (current < previous) return null;
  return Math.round((current - previous) * 10) / 10;
}

export function duplicateLogId(
  logs: { id: string; sourceId: string; date: string }[],
  draft: { id: string | null; sourceId: string; date: string },
): string | null {
  const found = logs.find((log) => log.sourceId === draft.sourceId && log.date === draft.date && log.id !== draft.id);
  return found?.id ?? null;
}

export function validateProduction(input: {
  date: string;
  volumeM3: number;
  pumpHours: number | null;
  meterReadingM3: number | null;
  waterLevelM: number | null;
}): { ok: true; warnings: string[] } | { ok: false; message: string } {
  if (!parseISODate(input.date)) return { ok: false, message: 'Enter a valid date.' };
  if (!Number.isFinite(input.volumeM3) || input.volumeM3 < 0) {
    return { ok: false, message: 'Enter the volume abstracted, in cubic metres.' };
  }
  if (input.pumpHours != null && (!Number.isFinite(input.pumpHours) || input.pumpHours < 0 || input.pumpHours > 24)) {
    return { ok: false, message: 'Pump hours must be between 0 and 24.' };
  }
  if (input.meterReadingM3 != null && (!Number.isFinite(input.meterReadingM3) || input.meterReadingM3 < 0)) {
    return { ok: false, message: 'The meter reading cannot be negative.' };
  }
  if (input.waterLevelM != null && (!Number.isFinite(input.waterLevelM) || input.waterLevelM < 0 || input.waterLevelM > 500)) {
    return { ok: false, message: 'Water level should be a depth in metres, or left blank.' };
  }
  const warnings: string[] = [];
  if (input.volumeM3 === 0) warnings.push('Volume is zero. Save only if the source did not run.');
  return { ok: true, warnings };
}
