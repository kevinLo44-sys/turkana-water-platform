import { lineMidpoint } from '../domain/geo';
import type { Asset, AssetStatus, AssetType, LngLat, Zone } from '../types';
import { parseCsv, toCsv, unescapeFormula } from './csv';

const ASSET_TYPES = new Set<AssetType>(['borehole', 'pipe', 'valve', 'meter', 'tank', 'pump']);

const TYPE_ALIASES: Record<string, AssetType> = {
  borehole: 'borehole',
  bh: 'borehole',
  well: 'borehole',
  pipe: 'pipe',
  main: 'pipe',
  pipeline: 'pipe',
  valve: 'valve',
  meter: 'meter',
  watermeter: 'meter',
  water_meter: 'meter',
  tank: 'tank',
  reservoir: 'tank',
  pump: 'pump',
};

const STATUS_ALIASES: Record<string, AssetStatus> = {
  in_service: 'in_service',
  inservice: 'in_service',
  operational: 'in_service',
  active: 'in_service',
  intermittent: 'intermittent',
  out_of_service: 'out_of_service',
  outofservice: 'out_of_service',
  abandoned: 'out_of_service',
  planned: 'planned',
  proposed: 'planned',
};

const CSV_HEADERS = [
  'id',
  'type',
  'name',
  'zoneId',
  'status',
  'longitude',
  'latitude',
  'lineCoordinates',
  'notes',
  'material',
  'diameterMm',
  'depthM',
  'capacityM3',
  'energySource',
  'valveType',
  'serialNumber',
] as const;

export interface ImportResult {
  assets: Asset[];
  errors: string[];
}

export function mergeAssets(existing: Asset[], incoming: Asset[]): { assets: Asset[]; added: number; updated: number } {
  const map = new Map(existing.map((asset) => [asset.id, asset]));
  let added = 0;
  let updated = 0;
  for (const asset of incoming) {
    if (map.has(asset.id)) updated += 1;
    else added += 1;
    map.set(asset.id, asset);
  }
  return { assets: [...map.values()], added, updated };
}

export function assetsToGeoJSON(assets: Asset[]) {
  return {
    type: 'FeatureCollection' as const,
    features: assets.map((asset) => ({
      type: 'Feature' as const,
      id: asset.id,
      geometry: asset.geometry,
      properties: {
        name: asset.name,
        assetType: asset.type,
        zoneId: asset.zoneId,
        status: asset.status,
        notes: asset.notes,
        updatedAt: asset.updatedAt,
        source: 'turkana-water-platform',
        ...asset.attributes,
      },
    })),
  };
}

export function zonesToGeoJSON(zones: Zone[]) {
  return {
    type: 'FeatureCollection' as const,
    features: zones.map((zone) => ({
      type: 'Feature' as const,
      id: zone.id,
      geometry: {
        type: 'Polygon' as const,
        coordinates: [[...zone.polygon, zone.polygon[0]]],
      },
      properties: { name: zone.name, assetType: 'zone', notes: zone.notes },
    })),
  };
}

export function assetsToCsv(assets: Asset[]): string {
  const rows = assets.map((asset) => {
    const point = asset.geometry.type === 'Point' ? asset.geometry.coordinates : lineMidpoint(asset.geometry.coordinates);
    const line = asset.geometry.type === 'LineString' ? asset.geometry.coordinates.map(([lng, lat]) => `${lng} ${lat}`).join('; ') : '';
    const attr = (key: string) => {
      const value = asset.attributes[key];
      return value == null ? '' : value;
    };
    return [
      asset.id,
      asset.type,
      asset.name,
      asset.zoneId,
      asset.status,
      point ? round6(point[0]) : '',
      point ? round6(point[1]) : '',
      line,
      asset.notes,
      attr('material'),
      attr('diameterMm'),
      attr('depthM'),
      attr('capacityM3'),
      attr('energySource'),
      attr('valveType'),
      attr('serialNumber'),
    ];
  });
  return toCsv([...CSV_HEADERS], rows);
}

export function detectAssetFile(text: string): 'geojson' | 'csv' | 'backup' | 'unknown' {
  const trimmed = text.trim();
  if (!trimmed) return 'unknown';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const data = JSON.parse(trimmed) as { format?: string; type?: string };
      if (data.format === 'turkana-water-backup') return 'backup';
      if (data.type === 'FeatureCollection' || data.type === 'Feature') return 'geojson';
    } catch {
      return 'unknown';
    }
    return 'unknown';
  }
  return trimmed.includes(',') ? 'csv' : 'unknown';
}

export function importAssetsFromText(text: string, createId: () => string, now = new Date().toISOString()): ImportResult {
  const kind = detectAssetFile(text);
  if (kind === 'backup') return { assets: [], errors: ['This is a full backup. Import it from Data tools, not as a map layer.'] };
  if (kind === 'geojson') return importGeoJSON(text, createId, now);
  if (kind === 'csv') return importCsv(text, createId, now);
  return { assets: [], errors: ['Use a GeoJSON feature collection or a CSV file.'] };
}

function importGeoJSON(text: string, createId: () => string, now: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { assets: [], errors: ['That GeoJSON could not be read.'] };
  }
  const features = featuresOf(data);
  if (!features) return { assets: [], errors: ['GeoJSON needs a FeatureCollection.'] };
  const assets: Asset[] = [];
  const errors: string[] = [];
  features.forEach((feature, index) => {
    const label = `Feature ${index + 1}`;
    if (!feature || typeof feature !== 'object') {
      errors.push(`${label} was skipped.`);
      return;
    }
    const record = feature as { id?: unknown; geometry?: unknown; properties?: unknown };
    const geometry = record.geometry as { type?: string } | null;
    if (geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon') {
      errors.push(`${label} is a polygon and was skipped. Export zones separately.`);
      return;
    }
    const asset = assetFromGeometry(record.id, geometry, record.properties, createId, now, label);
    if ('error' in asset) errors.push(asset.error);
    else assets.push(asset);
  });
  return { assets, errors };
}

function importCsv(text: string, createId: () => string, now: string): ImportResult {
  const table = parseCsv(text);
  if (table.length < 2) return { assets: [], errors: ['The CSV needs a header row and at least one asset.'] };
  const headers = table[0].map((header) => header.trim().toLowerCase().replace(/[\s_-]+/g, ''));
  const assets: Asset[] = [];
  const errors: string[] = [];
  table.slice(1).forEach((row, index) => {
    const label = `Row ${index + 2}`;
    const values = Object.fromEntries(headers.map((header, cell) => [header, unescapeFormula((row[cell] ?? '').trim())]));
    const line = parseLine(values.linecoordinates || values.coordinates || values.wkt || '');
    const lng = numberOrNull(values.longitude || values.lng || values.lon || '');
    const lat = numberOrNull(values.latitude || values.lat || '');
    let geometry: { type: string; coordinates: unknown } | null = null;
    if (line && line.length >= 2) geometry = { type: 'LineString', coordinates: line };
    else if (line && line.length === 1) geometry = { type: 'Point', coordinates: line[0] };
    else if (lng != null && lat != null) geometry = { type: 'Point', coordinates: [lng, lat] };
    const properties = {
      name: values.name,
      assetType: values.assettype || values.type,
      zoneId: values.zoneid || values.zone,
      status: values.status,
      notes: values.notes,
      material: values.material,
      diameterMm: values.diametermm || values.diameter,
      depthM: values.depthm || values.depth,
      capacityM3: values.capacitym3 || values.capacity,
      energySource: values.energysource || values.energy,
      valveType: values.valvetype,
      serialNumber: values.serialnumber || values.serial,
    };
    const asset = assetFromGeometry(values.id, geometry, properties, createId, now, label);
    if ('error' in asset) errors.push(asset.error);
    else assets.push(asset);
  });
  return { assets, errors };
}

function featuresOf(data: unknown): unknown[] | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as { type?: string; features?: unknown; geometry?: unknown };
  if (record.type === 'FeatureCollection' && Array.isArray(record.features)) return record.features;
  if (record.type === 'Feature') return [data];
  return null;
}

function assetFromGeometry(
  id: unknown,
  geometry: { type?: string; coordinates?: unknown } | null,
  properties: unknown,
  createId: () => string,
  now: string,
  label: string,
): Asset | { error: string } {
  const props = properties && typeof properties === 'object' ? (properties as Record<string, unknown>) : {};
  const type = normaliseType(props.assetType ?? props.type ?? props.asset_type);
  if (!geometry || (geometry.type !== 'Point' && geometry.type !== 'LineString')) {
    return { error: `${label} needs point or line geometry.` };
  }
  const coordinates = normaliseCoordinates(geometry.type, geometry.coordinates);
  if (!coordinates) return { error: `${label} has coordinates that are not numbers.` };
  const inferred = type ?? (geometry.type === 'LineString' ? 'pipe' : null);
  if (!inferred) return { error: `${label} needs a type such as borehole, pipe, valve, meter, tank or pump.` };
  const name = text(props.name ?? props.Name) || 'Imported asset';
  const attributes: Record<string, string | number | null> = {};
  for (const [key, value] of Object.entries(props)) {
    if (['name', 'Name', 'assetType', 'type', 'asset_type', 'zoneId', 'zone', 'zone_id', 'status', 'notes', 'source', 'updatedAt', 'id'].includes(key)) {
      continue;
    }
    if (typeof value === 'number' && Number.isFinite(value)) attributes[key] = value;
    else if (typeof value === 'string' && value.trim()) attributes[key] = unescapeFormula(value.trim());
  }
  for (const key of ['diameterMm', 'depthM', 'capacityM3'] as const) {
    if (typeof attributes[key] === 'string') {
      const parsed = numberOrNull(attributes[key] as string);
      if (parsed != null) attributes[key] = parsed;
    }
  }
  return {
    id: text(id) || text(props.id) || createId(),
    type: inferred,
    name,
    zoneId: text(props.zoneId ?? props.zone ?? props.zone_id) || 'zone-central',
    status: normaliseStatus(props.status),
    geometry: geometry.type === 'Point' ? { type: 'Point', coordinates: coordinates[0] } : { type: 'LineString', coordinates },
    attributes,
    notes: text(props.notes),
    updatedAt: now,
  };
}

function normaliseCoordinates(type: string, value: unknown): LngLat[] | null {
  if (type === 'Point') {
    const point = asLngLat(value);
    return point ? [point] : null;
  }
  if (!Array.isArray(value) || value.length < 2) return null;
  const line = value.map((position) => asLngLat(position));
  if (line.some((position) => position == null)) return null;
  return line as LngLat[];
}

function asLngLat(value: unknown): LngLat | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lng = Number(value[0]);
  const lat = Number(value[1]);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [lng, lat];
}

function normaliseType(value: unknown): AssetType | null {
  const key = text(value).toLowerCase().replace(/[\s-]+/g, '_');
  if (ASSET_TYPES.has(key as AssetType)) return key as AssetType;
  return TYPE_ALIASES[key] ?? TYPE_ALIASES[key.replace(/_/g, '')] ?? null;
}

function normaliseStatus(value: unknown): AssetStatus {
  const key = text(value).toLowerCase().replace(/[\s-]+/g, '_');
  return STATUS_ALIASES[key] ?? 'in_service';
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';
}

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseLine(value: string): LngLat[] | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const wkt = /^(POINT|LINESTRING)\s*\((.+)\)$/i.exec(trimmed);
  const body = wkt ? wkt[2] : trimmed;
  const parts = body.split(/[;|]/).flatMap((part) => (part.includes(',') && !part.includes(' ') ? [part] : part.split(',')));
  const points = parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const numbers = part.split(/[\s,]+/).map(Number);
      if (numbers.length < 2 || numbers.some((item) => !Number.isFinite(item))) return null;
      return [numbers[0], numbers[1]] as LngLat;
    });
  if (points.length === 0 || points.some((point) => point == null)) return null;
  return points as LngLat[];
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
