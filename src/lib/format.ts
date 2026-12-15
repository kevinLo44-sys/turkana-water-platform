import { parseISODate } from '../domain/dates';
import type { Zone } from '../types';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatNumber(value: number, digits = 1): string {
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
}

export function formatM3(value: number): string {
  const digits = Number.isInteger(value) ? 0 : 1;
  return `${formatNumber(value, digits)} m³`;
}

export function formatPercent(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${formatNumber(value, 1)}%`;
}

export function formatLength(metres: number): string {
  if (!Number.isFinite(metres)) return '—';
  if (metres >= 1000) return `${formatNumber(metres / 1000, 2)} km`;
  return `${Math.round(metres)} m`;
}

export function formatHours(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${formatNumber(value, 1)} h`;
}

export function formatDate(iso: string): string {
  const date = parseISODate(iso.slice(0, 10));
  if (!date) return iso;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Africa/Nairobi',
  }).format(date);
}

export function formatDuration(hours: number | null): string {
  if (hours == null || !Number.isFinite(hours)) return '—';
  if (hours < 48) return `${formatNumber(hours, 1)} hours`;
  return `${formatNumber(hours / 24, 1)} days`;
}

export function formatMonth(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  if (!year || !mon) return month;
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, mon - 1, 1)));
}

export function formatAttribute(key: string, value: string | number | null): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'string') return value;
  if (key === 'depthM') return `${formatNumber(value, 1)} m`;
  if (key === 'diameterMm') return `${formatNumber(value, 0)} mm`;
  if (key === 'testedYieldM3h') return `${formatNumber(value, 1)} m³/h`;
  if (key === 'capacityM3') return `${formatNumber(value, 0)} m³`;
  if (key === 'dutyKw') return `${formatNumber(value, 1)} kW`;
  if (key === 'lengthM') return formatLength(value);
  if (key === 'commissionedYear') return String(Math.round(value));
  return formatNumber(value, 1);
}

export function zoneName(zones: Zone[], id: string | null | undefined): string {
  if (!id) return 'Whole system';
  return zones.find((zone) => zone.id === id)?.name ?? 'Unknown zone';
}

export function parseOptionalNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}
