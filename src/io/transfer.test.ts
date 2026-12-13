import { describe, expect, it } from 'vitest';
import type { Asset } from '../types';
import { parseBackup, safePhoto, serialiseBackup } from './backup';
import { assetsToCsv, assetsToGeoJSON, importAssetsFromText, mergeAssets } from './transfer';

const point: Asset = {
  id: 'valve-1',
  type: 'valve',
  name: '=sluice',
  zoneId: 'zone-central',
  status: 'in_service',
  geometry: { type: 'Point', coordinates: [35.596, 3.117] },
  attributes: { valveType: 'sluice', diameterMm: 150 },
  notes: 'Packing gland, "north" side',
  updatedAt: '2026-12-13T00:00:00Z',
};

const line: Asset = {
  id: 'pipe-1',
  type: 'pipe',
  name: 'Rising main',
  zoneId: 'zone-kanamkemer',
  status: 'intermittent',
  geometry: {
    type: 'LineString',
    coordinates: [
      [35.589, 3.1015],
      [35.596, 3.117],
    ],
  },
  attributes: { material: 'uPVC', diameterMm: 160 },
  notes: '',
  updatedAt: '2026-12-13T00:00:00Z',
};

describe('GeoJSON and CSV transfer', () => {
  it('round-trips a point and a line through GeoJSON', () => {
    const text = JSON.stringify(assetsToGeoJSON([point, line]));
    const imported = importAssetsFromText(text, () => 'new-id', '2026-12-14T00:00:00Z');
    expect(imported.errors).toEqual([]);
    expect(imported.assets.map((asset) => asset.id)).toEqual(['valve-1', 'pipe-1']);
    expect(imported.assets[0].geometry).toEqual(point.geometry);
    expect(imported.assets[0].name).toBe('=sluice');
    expect(imported.assets[0].attributes.diameterMm).toBe(150);
    expect(imported.assets[1].geometry).toEqual(line.geometry);
    expect(imported.assets[1].type).toBe('pipe');
  });

  it('round-trips CSV, including commas, quotes and formula text', () => {
    const text = assetsToCsv([point, line]);
    expect(text.startsWith('id,type,name')).toBe(true);
    expect(text).toContain(`'=sluice`);
    const imported = importAssetsFromText(text, () => 'new-id', '2026-12-14T00:00:00Z');
    expect(imported.errors).toEqual([]);
    expect(imported.assets[0].name).toBe('=sluice');
    expect(imported.assets[0].notes).toBe('Packing gland, "north" side');
    expect(imported.assets[0].geometry).toEqual({ type: 'Point', coordinates: [35.596, 3.117] });
    expect(imported.assets[1].geometry.type).toBe('LineString');
    if (imported.assets[1].geometry.type === 'LineString') {
      expect(imported.assets[1].geometry.coordinates).toEqual(line.geometry.coordinates);
    }
  });

  it('skips polygons and reports a missing type', () => {
    const text = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[35, 3], [36, 3], [36, 4], [35, 3]]] }, properties: { name: 'Zone' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [35.5, 3.1] }, properties: { name: 'Mystery' } },
      ],
    });
    const imported = importAssetsFromText(text, () => 'made-id');
    expect(imported.assets).toHaveLength(0);
    expect(imported.errors).toHaveLength(2);
  });

  it('merges imported assets by id', () => {
    const merged = mergeAssets([point], [{ ...point, name: 'Sluice valve' }, line]);
    expect(merged.added).toBe(1);
    expect(merged.updated).toBe(1);
    expect(merged.assets).toHaveLength(2);
    expect(merged.assets.find((asset) => asset.id === 'valve-1')?.name).toBe('Sluice valve');
  });

  it('refuses to treat a backup as a map import', () => {
    const text = serialiseBackup({ zones: [], assets: [point], faults: [], productionLogs: [], balances: [], permits: [] });
    const imported = importAssetsFromText(text, () => 'x');
    expect(imported.assets).toEqual([]);
    expect(imported.errors[0]).toMatch(/backup/);
    expect(parseBackup(text).assets[0].id).toBe('valve-1');
  });
});

describe('photos in backups', () => {
  it('keeps a modest JPEG data URL and drops anything else', () => {
    expect(safePhoto('data:image/jpeg;base64,aaaa')).toMatch(/^data:image\/jpeg/);
    expect(safePhoto('data:image/svg+xml;base64,aaaa')).toBeNull();
    expect(safePhoto('data:image/jpeg;base64,' + 'a'.repeat(1_500_001))).toBeNull();
  });
});
