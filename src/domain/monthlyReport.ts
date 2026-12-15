import { averageCloseHours } from './faults';
import { monthWindow } from './dates';
import { assessPermit, type PermitInput } from './permitAlerts';
import { summariseMonth, volumeInMonth, type BalanceEntry } from './waterBalance';

export interface ReportProduction {
  sourceId: string;
  volumeM3: number;
  readings: number;
  meanPumpHours: number | null;
}

export interface MonthlyReport {
  month: string;
  asOf: string;
  productionTotalM3: number;
  meanPumpHours: number | null;
  bySource: ReportProduction[];
  byEnergy: { energy: string; volumeM3: number }[];
  balance: ReturnType<typeof summariseMonth>;
  faultsReported: number;
  faultsClosed: number;
  faultsOpenAtMonthEnd: number;
  averageCloseHours: number | null;
  permits: ReturnType<typeof assessPermit>[];
}

interface LogRow {
  sourceId: string;
  date: string;
  volumeM3: number;
  pumpHours: number | null;
  energySource: string;
}

interface FaultRow {
  status: string;
  priority: string;
  reportedAt: string;
  closedAt: string | null;
}

function datePart(iso: string): string {
  return iso.slice(0, 10);
}

export function buildMonthlyReport(input: {
  month: string;
  asOf: string;
  logs: LogRow[];
  balances: BalanceEntry[];
  faults: FaultRow[];
  permits: PermitInput[];
}): MonthlyReport {
  const window = monthWindow(input.month, input.asOf);
  const end = window?.end ?? `${input.month}-01`;
  const logs = input.logs.filter((log) => log.date.startsWith(`${input.month}-`) && log.date <= end && Number.isFinite(log.volumeM3) && log.volumeM3 >= 0);
  const hours = logs.map((log) => log.pumpHours).filter((value): value is number => value != null && Number.isFinite(value));
  const bySourceMap = new Map<string, { volumeM3: number; readings: number; hours: number[] }>();
  const byEnergy = new Map<string, number>();
  for (const log of logs) {
    const source = bySourceMap.get(log.sourceId) ?? { volumeM3: 0, readings: 0, hours: [] };
    source.volumeM3 += log.volumeM3;
    source.readings += 1;
    if (log.pumpHours != null && Number.isFinite(log.pumpHours)) source.hours.push(log.pumpHours);
    bySourceMap.set(log.sourceId, source);
    byEnergy.set(log.energySource, (byEnergy.get(log.energySource) ?? 0) + log.volumeM3);
  }
  const reported = input.faults.filter((fault) => datePart(fault.reportedAt).startsWith(input.month) && datePart(fault.reportedAt) <= end);
  const closed = input.faults.filter((fault) => fault.closedAt && datePart(fault.closedAt).startsWith(input.month) && datePart(fault.closedAt) <= end);
  const openAtEnd = input.faults.filter((fault) => {
    const reportedOn = datePart(fault.reportedAt);
    if (reportedOn > end) return false;
    if (!fault.closedAt) return true;
    return datePart(fault.closedAt) > end;
  });
  const permits = input.permits.map((permit) => {
    const abstracted = volumeInMonth(logs, input.month, new Set([permit.sourceId]));
    return assessPermit(permit, abstracted, input.month, end);
  });
  return {
    month: input.month,
    asOf: end,
    productionTotalM3: logs.reduce((sum, log) => sum + log.volumeM3, 0),
    meanPumpHours: hours.length ? hours.reduce((sum, value) => sum + value, 0) / hours.length : null,
    bySource: [...bySourceMap.entries()]
      .map(([sourceId, row]) => ({
        sourceId,
        volumeM3: row.volumeM3,
        readings: row.readings,
        meanPumpHours: row.hours.length ? row.hours.reduce((sum, value) => sum + value, 0) / row.hours.length : null,
      }))
      .sort((a, b) => b.volumeM3 - a.volumeM3),
    byEnergy: [...byEnergy.entries()].map(([energy, volumeM3]) => ({ energy, volumeM3 })).sort((a, b) => b.volumeM3 - a.volumeM3),
    balance: summariseMonth(input.balances, input.month),
    faultsReported: reported.length,
    faultsClosed: closed.length,
    faultsOpenAtMonthEnd: openAtEnd.length,
    averageCloseHours: averageCloseHours(closed.map((fault) => ({ status: 'closed', reportedAt: fault.reportedAt, closedAt: fault.closedAt }))),
    permits,
  };
}
