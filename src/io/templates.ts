import { parseISODate } from '../domain/dates';
import { validateProduction } from '../domain/production';
import type { EnergySource, Permit, ProductionLog } from '../types';
import { parseCsv, toCsv, unescapeFormula } from './csv';

export interface RowIssue {
  row: number;
  field: string;
  message: string;
}

export interface TableImport<T> {
  accepted: T[];
  issues: RowIssue[];
  skippedExamples: number;
}

export interface NamedSource {
  id: string;
  name: string;
}

const ENERGIES = new Set<EnergySource>(['solar', 'grid', 'diesel', 'hybrid']);

export const ASSET_TEMPLATE = toCsv(
  ['id', 'type', 'name', 'zoneId', 'status', 'longitude', 'latitude', 'lineCoordinates', 'notes', 'material', 'diameterMm', 'depthM', 'capacityM3', 'energySource', 'valveType', 'serialNumber'],
  [['EXAMPLE', 'borehole', 'Example borehole — delete this row', 'zone-central', 'in_service', 35.5992, 3.119, '', 'Replace with a real borehole', '', '', 60, '', 'solar', '', '']],
);

export const PRODUCTION_TEMPLATE = toCsv(
  ['id', 'sourceId', 'sourceName', 'date', 'volumeM3', 'meterReadingM3', 'pumpHours', 'waterLevelM', 'energySource', 'notes'],
  [['EXAMPLE', 'bh-central', 'Lodwar Central BH', '2026-12-01', 120, 30550, 8, '', 'hybrid', 'Delete this example row']],
);

export const PERMIT_TEMPLATE = toCsv(
  ['id', 'sourceId', 'sourceName', 'permitNumber', 'holder', 'permittedDailyM3', 'issuedDate', 'expiryDate', 'notes'],
  [['EXAMPLE', 'bh-central', 'Lodwar Central BH', 'WRA/TUR/EXAMPLE/0001', 'Turkana Urban Water and Sewerage Company', 200, '2024-01-01', '2028-01-01', 'Delete this example row']],
);

export function resolveSource(value: string, sources: NamedSource[]): { id: string } | { error: string } {
  const trimmed = value.trim();
  if (!trimmed) return { error: 'Choose a borehole, by its id or its exact name.' };
  const byId = sources.find((source) => source.id === trimmed);
  if (byId) return { id: byId.id };
  const matches = sources.filter((source) => source.name.toLowerCase() === trimmed.toLowerCase());
  if (matches.length === 1) return { id: matches[0].id };
  if (matches.length > 1) return { error: `More than one borehole is named “${trimmed}”. Use the source id.` };
  return { error: `No borehole matches “${trimmed}”.` };
}

export function importProductionTable(text: string, sources: NamedSource[], existing: { id: string; sourceId: string; date: string }[], now: string): TableImport<ProductionLog> {
  const known = existing.slice();
  const seenDays = new Set(existing.map((log) => `${log.sourceId}|${log.date}`));
  return readTable(text, (cells, row, issues) => {
    const sourceCell = cells.sourceid || cells.source || cells.borehole || cells.sourcename || '';
    const resolved = resolveSource(sourceCell, sources);
    if ('error' in resolved) {
      issues.push({ row, field: 'sourceId', message: resolved.error });
      return null;
    }
    const date = cells.date;
    const volume = numberOrBlank(cells.volumem3 || cells.volume);
    const meter = numberOrBlank(cells.meterreadingm3 || cells.meterreading || cells.meter);
    const hours = numberOrBlank(cells.pumphours || cells.hours);
    const level = numberOrBlank(cells.waterlevelm || cells.waterlevel);
    if (volume.invalid) issues.push({ row, field: 'volumeM3', message: 'Volume must be a number.' });
    if (meter.invalid) issues.push({ row, field: 'meterReadingM3', message: 'The meter reading must be a number.' });
    if (hours.invalid) issues.push({ row, field: 'pumpHours', message: 'Pump hours must be a number.' });
    if (level.invalid) issues.push({ row, field: 'waterLevelM', message: 'Water level must be a number.' });
    const energy = (cells.energysource || cells.energy || 'solar').toLowerCase();
    if (!ENERGIES.has(energy as EnergySource)) {
      issues.push({ row, field: 'energySource', message: 'Energy source must be solar, grid, diesel or hybrid.' });
    }
    if (issues.some((issue) => issue.row === row)) return null;
    const check = validateProduction({
      date,
      volumeM3: volume.value ?? Number.NaN,
      pumpHours: hours.value,
      meterReadingM3: meter.value,
      waterLevelM: level.value,
    });
    if (!check.ok) {
      issues.push({ row, field: 'volumeM3', message: check.message });
      return null;
    }
    const id = cells.id || `log-${resolved.id}-${date}`;
    const dayKey = `${resolved.id}|${date}`;
    const clash = known.find((log) => log.sourceId === resolved.id && log.date === date && log.id !== id);
    if (clash || seenDays.has(dayKey)) {
      issues.push({ row, field: 'date', message: 'This borehole already has a reading on that date.' });
      return null;
    }
    const log: ProductionLog = {
      id,
      sourceId: resolved.id,
      date,
      volumeM3: volume.value ?? 0,
      meterReadingM3: meter.value,
      pumpHours: hours.value,
      waterLevelM: level.value,
      energySource: energy as EnergySource,
      notes: cells.notes || '',
      updatedAt: now,
    };
    known.push({ id: log.id, sourceId: log.sourceId, date: log.date });
    seenDays.add(dayKey);
    return log;
  });
}

export function importPermitTable(
  text: string,
  sources: NamedSource[],
  holderDefault: string,
  now: string,
): TableImport<Permit> {
  return readTable(text, (cells, row, issues) => {
    const sourceCell = cells.sourceid || cells.source || cells.borehole || cells.sourcename || '';
    const resolved = resolveSource(sourceCell, sources);
    if ('error' in resolved) {
      issues.push({ row, field: 'sourceId', message: resolved.error });
      return null;
    }
    const permitNumber = cells.permitnumber || cells.permit || '';
    const daily = numberOrBlank(cells.permitteddailym3 || cells.daily || cells.permitted);
    if (!permitNumber) issues.push({ row, field: 'permitNumber', message: 'Enter the permit number.' });
    if (daily.invalid || daily.value == null || daily.value <= 0) {
      issues.push({ row, field: 'permittedDailyM3', message: 'Enter the permitted volume per day.' });
    }
    const issued = cells.issueddate || cells.issued || '';
    const expiry = cells.expirydate || cells.expiry || '';
    if (!parseISODate(issued) || !parseISODate(expiry)) issues.push({ row, field: 'expiryDate', message: 'Enter the issued and expiry dates as YYYY-MM-DD.' });
    else if (expiry < issued) issues.push({ row, field: 'expiryDate', message: 'The expiry date is before the issued date.' });
    if (issues.some((issue) => issue.row === row)) return null;
    return {
      id: cells.id || `permit-${resolved.id}-${permitNumber.replace(/\s+/g, '-')}`,
      sourceId: resolved.id,
      permitNumber,
      holder: cells.holder || holderDefault,
      permittedDailyM3: daily.value ?? 0,
      issuedDate: issued,
      expiryDate: expiry,
      notes: cells.notes || '',
      updatedAt: now,
    };
  });
}

function readTable<T>(text: string, mapRow: (cells: Record<string, string>, row: number, issues: RowIssue[]) => T | null): TableImport<T> {
  const table = parseCsv(text);
  const issues: RowIssue[] = [];
  if (table.length === 0) return { accepted: [], issues: [{ row: 1, field: 'file', message: 'The file is empty.' }], skippedExamples: 0 };
  const headers = table[0].map((header) => header.trim().toLowerCase().replace(/[\s_-]+/g, ''));
  if (table.length < 2) return { accepted: [], issues: [{ row: 1, field: 'file', message: 'Add a data row under the header.' }], skippedExamples: 0 };
  const accepted: T[] = [];
  const seen = new Set<string>();
  let skippedExamples = 0;
  table.slice(1).forEach((raw, index) => {
    const row = index + 2;
    const cells: Record<string, string> = {};
    headers.forEach((header, cell) => {
      cells[header] = unescapeFormula((raw[cell] ?? '').trim());
    });
    if (Object.values(cells).every((value) => value === '')) return;
    if ((cells.id ?? '').toUpperCase() === 'EXAMPLE') {
      skippedExamples += 1;
      return;
    }
    const before = issues.length;
    const item = mapRow(cells, row, issues);
    if (!item || issues.length > before) return;
    const key = JSON.stringify(item);
    if (seen.has(key)) {
      issues.push({ row, field: 'id', message: 'This row repeats one earlier in the file.' });
      return;
    }
    seen.add(key);
    accepted.push(item);
  });
  return { accepted, issues, skippedExamples };
}

function numberOrBlank(value: string | undefined): { value: number | null; invalid: boolean } {
  if (!value || !value.trim()) return { value: null, invalid: false };
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return { value: null, invalid: true };
  return { value: parsed, invalid: false };
}
