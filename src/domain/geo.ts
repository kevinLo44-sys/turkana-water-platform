import type { AssetType, LngLat } from '../types';

const EARTH_RADIUS_M = 6371000;

export function haversineMetres(a: LngLat, b: LngLat): number {
  const φ1 = (a[1] * Math.PI) / 180;
  const φ2 = (b[1] * Math.PI) / 180;
  const Δφ = ((b[1] - a[1]) * Math.PI) / 180;
  const Δλ = ((b[0] - a[0]) * Math.PI) / 180;
  const h = Math.sin(Δφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineLengthMetres(coordinates: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < coordinates.length; i += 1) total += haversineMetres(coordinates[i - 1], coordinates[i]);
  return total;
}

export function lineMidpoint(coordinates: LngLat[]): LngLat | null {
  if (coordinates.length === 0) return null;
  const lng = coordinates.reduce((sum, point) => sum + point[0], 0) / coordinates.length;
  const lat = coordinates.reduce((sum, point) => sum + point[1], 0) / coordinates.length;
  return [lng, lat];
}

/** Rough Turkana County box, used as a soft warning rather than a hard block. */
export function isInTurkana(lng: number, lat: number): boolean {
  return lat >= 1.4 && lat <= 5 && lng >= 34.5 && lng <= 36.8;
}

export function validateAssetDraft(draft: {
  type: AssetType;
  name: string;
  zoneId: string;
  points: LngLat[];
}): { ok: true; warnings: string[] } | { ok: false; message: string } {
  if (!draft.name.trim()) return { ok: false, message: 'Enter a name.' };
  if (!draft.zoneId) return { ok: false, message: 'Choose a zone.' };
  if (draft.type === 'pipe' && draft.points.length < 2) return { ok: false, message: 'A pipe needs at least two points.' };
  if (draft.type !== 'pipe' && draft.points.length < 1) {
    return { ok: false, message: 'Set a location with GPS or by tapping the map.' };
  }
  for (const [lng, lat] of draft.points) {
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return { ok: false, message: 'The coordinates are not a real location.' };
    }
  }
  const warnings: string[] = [];
  if (draft.points.some(([lng, lat]) => !isInTurkana(lng, lat))) {
    warnings.push('That location is outside the usual Turkana area.');
  }
  return { ok: true, warnings };
}
