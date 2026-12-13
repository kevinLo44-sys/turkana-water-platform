export interface BalanceResult {
  systemInputM3: number;
  billedAuthorisedM3: number;
  nrwM3: number;
  nrwPercent: number | null;
  ok: boolean;
  warnings: string[];
}

export interface BalanceEntry {
  month: string;
  zoneId: string | null;
  systemInputM3: number;
  billedAuthorisedM3: number;
}

export interface MonthBalanceSummary {
  month: string;
  system: BalanceResult | null;
  zones: { zoneId: string; result: BalanceResult }[];
  zoneSum: BalanceResult | null;
  headline: BalanceResult | null;
  headlineSource: 'system' | 'zones' | 'none';
}

/**
 * Simplified IWA balance: non-revenue water is system input minus billed/authorised consumption.
 * A full IWA table would also split unbilled authorised use and apparent losses.
 */
export function computeWaterBalance(systemInputM3: number, billedAuthorisedM3: number): BalanceResult {
  if (!Number.isFinite(systemInputM3) || !Number.isFinite(billedAuthorisedM3)) {
    return {
      systemInputM3,
      billedAuthorisedM3,
      nrwM3: 0,
      nrwPercent: null,
      ok: false,
      warnings: ['Enter both volumes as numbers.'],
    };
  }
  if (systemInputM3 < 0 || billedAuthorisedM3 < 0) {
    return {
      systemInputM3,
      billedAuthorisedM3,
      nrwM3: 0,
      nrwPercent: null,
      ok: false,
      warnings: ['Volumes cannot be negative.'],
    };
  }
  const nrwM3 = systemInputM3 - billedAuthorisedM3;
  const warnings: string[] = [];
  if (systemInputM3 === 0) {
    warnings.push('System input is zero, so the NRW percentage is not defined.');
    if (billedAuthorisedM3 > 0) warnings.push('Authorised consumption is recorded without any system input.');
    return { systemInputM3, billedAuthorisedM3, nrwM3, nrwPercent: null, ok: true, warnings };
  }
  if (nrwM3 < 0) {
    warnings.push('Authorised consumption is higher than system input. Check the meters and the billing figures.');
  }
  return {
    systemInputM3,
    billedAuthorisedM3,
    nrwM3,
    nrwPercent: (nrwM3 / systemInputM3) * 100,
    ok: true,
    warnings,
  };
}

export function summariseMonth(entries: BalanceEntry[], month: string): MonthBalanceSummary {
  const monthEntries = entries.filter((entry) => entry.month === month);
  const systemEntry = monthEntries.find((entry) => entry.zoneId === null) ?? null;
  const zoneEntries = monthEntries.filter((entry) => entry.zoneId !== null);
  const zones = zoneEntries.map((entry) => ({
    zoneId: entry.zoneId as string,
    result: computeWaterBalance(entry.systemInputM3, entry.billedAuthorisedM3),
  }));
  const system = systemEntry ? computeWaterBalance(systemEntry.systemInputM3, systemEntry.billedAuthorisedM3) : null;
  const zoneSum = zoneEntries.length
    ? computeWaterBalance(
        zoneEntries.reduce((sum, entry) => sum + entry.systemInputM3, 0),
        zoneEntries.reduce((sum, entry) => sum + entry.billedAuthorisedM3, 0),
      )
    : null;
  if (system) {
    return { month, system, zones, zoneSum, headline: system, headlineSource: 'system' };
  }
  if (zoneSum) {
    return { month, system, zones, zoneSum, headline: zoneSum, headlineSource: 'zones' };
  }
  return { month, system, zones, zoneSum, headline: null, headlineSource: 'none' };
}

export function volumeInMonth(
  logs: { sourceId: string; date: string; volumeM3: number }[],
  month: string,
  sourceIds?: ReadonlySet<string> | null,
): number {
  return logs.reduce((sum, log) => {
    if (!log.date.startsWith(`${month}-`)) return sum;
    if (sourceIds && !sourceIds.has(log.sourceId)) return sum;
    if (!Number.isFinite(log.volumeM3) || log.volumeM3 < 0) return sum;
    return sum + log.volumeM3;
  }, 0);
}

/** Current month when it has readings, otherwise the latest month in the log. */
export function preferredMonth(dates: string[], today: string): string {
  const current = today.slice(0, 7);
  if (dates.some((date) => date.startsWith(`${current}-`))) return current;
  let latest = '';
  for (const date of dates) if (date > latest) latest = date;
  return latest.length >= 7 ? latest.slice(0, 7) : current;
}

export function monthlyProduction(logs: { date: string; volumeM3: number }[]): { month: string; volumeM3: number }[] {
  const totals = new Map<string, number>();
  for (const log of logs) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(log.date)) continue;
    if (!Number.isFinite(log.volumeM3) || log.volumeM3 < 0) continue;
    const month = log.date.slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + log.volumeM3);
  }
  return [...totals.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, volumeM3]) => ({ month, volumeM3 }));
}
