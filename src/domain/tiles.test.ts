import { describe, expect, it } from 'vitest';
import {
  ASSUMED_TILE_BYTES,
  DEFAULT_TILE_TEMPLATE,
  LODWAR_BOUNDS,
  MAX_PREFETCH_TILES,
  estimateDownload,
  formatTileUrl,
  latToTileY,
  lodwarTiles,
  lonToTileX,
  tilesInBounds,
  validateTileTemplate,
} from './tiles';

describe('slippy map tiles', () => {
  it('places the origin at tile 1,1 at zoom 1', () => {
    expect(lonToTileX(0, 1)).toBe(1);
    expect(latToTileY(0, 1)).toBe(1);
  });

  it('builds every tile inside a bounds box', () => {
    const tiles = tilesInBounds({ west: 0, south: 0, east: 0, north: 0 }, 1, 1);
    expect(tiles).toEqual([{ z: 1, x: 1, y: 1 }]);
  });

  it('keeps the Lodwar prefetch small', () => {
    const tiles = lodwarTiles(15);
    expect(tiles.length).toBeGreaterThan(20);
    expect(tiles.length).toBeLessThanOrEqual(MAX_PREFETCH_TILES);
    expect(tiles.every((tile) => tile.z >= 13 && tile.z <= 15)).toBe(true);
    expect(LODWAR_BOUNDS.south).toBeLessThan(3.12);
    expect(LODWAR_BOUNDS.north).toBeGreaterThan(3.12);
  });

  it('zooming out reduces the download', () => {
    expect(lodwarTiles(13).length).toBeLessThan(lodwarTiles(15).length);
  });

  it('estimates size from an assumed tile weight', () => {
    expect(estimateDownload(10)).toEqual({ tiles: 10, bytes: 10 * ASSUMED_TILE_BYTES });
    expect(estimateDownload(-3).tiles).toBe(0);
  });

  it('fills a tile address and rejects ones we should not call', () => {
    expect(formatTileUrl(DEFAULT_TILE_TEMPLATE, { z: 15, x: 20000, y: 16000 })).toBe(
      'https://tile.openstreetmap.org/15/20000/16000.png',
    );
    expect(validateTileTemplate(DEFAULT_TILE_TEMPLATE).ok).toBe(true);
    expect(validateTileTemplate('http://tile.openstreetmap.org/{z}/{x}/{y}.png').ok).toBe(false);
    expect(validateTileTemplate('https://example.com/tiles/{z}/{x}.png').ok).toBe(false);
  });
});
