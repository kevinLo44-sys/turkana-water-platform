/** Lodwar service area: the four sample zones, with a small margin. */
export const LODWAR_BOUNDS = {
  west: 35.55,
  south: 3.08,
  east: 35.64,
  north: 3.17,
} as const;

export const TILE_ZOOM_MIN = 13;
export const TILE_ZOOM_MAX = 15;
export const MAX_PREFETCH_TILES = 400;
/** Typical compressed PNG size, used only for the estimate shown before download. */
export const ASSUMED_TILE_BYTES = 18_000;
export const TILE_REQUEST_GAP_MS = 250;

export const DEFAULT_TILE_TEMPLATE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const TILE_USAGE_NOTE =
  'OpenStreetMap’s public tile servers are for light browsing, not bulk download. This fetches only the Lodwar service area at a few zoom levels, and it waits between requests. For anything larger, paste the address of a tile server you are allowed to cache.';

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export interface LngLatBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export function lonToTileX(lon: number, zoom: number): number {
  const n = 2 ** zoom;
  return Math.floor(((lon + 180) / 360) * n);
}

export function latToTileY(lat: number, zoom: number): number {
  const radians = (lat * Math.PI) / 180;
  const n = 2 ** zoom;
  return Math.floor(((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * n);
}

export function tilesInBounds(bounds: LngLatBounds, minZoom: number, maxZoom: number): TileCoord[] {
  if (maxZoom < minZoom || maxZoom > 19 || minZoom < 0) return [];
  const tiles: TileCoord[] = [];
  for (let z = minZoom; z <= maxZoom; z += 1) {
    const xMin = Math.min(lonToTileX(bounds.west, z), lonToTileX(bounds.east, z));
    const xMax = Math.max(lonToTileX(bounds.west, z), lonToTileX(bounds.east, z));
    const yMin = Math.min(latToTileY(bounds.north, z), latToTileY(bounds.south, z));
    const yMax = Math.max(latToTileY(bounds.north, z), latToTileY(bounds.south, z));
    for (let x = xMin; x <= xMax; x += 1) {
      for (let y = yMin; y <= yMax; y += 1) tiles.push({ z, x, y });
    }
  }
  return tiles;
}

export function lodwarTiles(maxZoom: number): TileCoord[] {
  const capped = Math.min(TILE_ZOOM_MAX, Math.max(TILE_ZOOM_MIN, maxZoom));
  return tilesInBounds(LODWAR_BOUNDS, TILE_ZOOM_MIN, capped);
}

export function estimateDownload(tileCount: number, bytesPerTile = ASSUMED_TILE_BYTES): { tiles: number; bytes: number } {
  const tiles = Math.max(0, Math.floor(tileCount));
  return { tiles, bytes: tiles * bytesPerTile };
}

export function validateTileTemplate(template: string): { ok: true } | { ok: false; message: string } {
  const value = template.trim();
  if (!value.startsWith('https://')) return { ok: false, message: 'The tile address must start with https://.' };
  if (!value.includes('{z}') || !value.includes('{x}') || !value.includes('{y}')) {
    return { ok: false, message: 'The tile address must include {z}, {x} and {y}.' };
  }
  if (value.length > 300) return { ok: false, message: 'That tile address is too long.' };
  return { ok: true };
}

export function formatTileUrl(template: string, tile: TileCoord): string {
  return template.trim().replaceAll('{z}', String(tile.z)).replaceAll('{x}', String(tile.x)).replaceAll('{y}', String(tile.y));
}

export function tileAttribution(template: string): string {
  if (template.includes('openstreetmap.org')) return '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  return 'Tiles from the server configured on this device';
}
