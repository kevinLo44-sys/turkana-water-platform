import { TILE_REQUEST_GAP_MS, formatTileUrl, type TileCoord } from '../domain/tiles';

export const TILE_CACHE = 'lodwar-tiles';

export async function countCachedTiles(): Promise<number> {
  if (!('caches' in globalThis)) return 0;
  const cache = await caches.open(TILE_CACHE);
  const keys = await cache.keys();
  return keys.length;
}

export async function clearCachedTiles(): Promise<void> {
  if (!('caches' in globalThis)) return;
  await caches.delete(TILE_CACHE);
}

export async function readCachedTile(url: string): Promise<Blob | null> {
  if (!('caches' in globalThis)) return null;
  const cache = await caches.open(TILE_CACHE);
  const match = await cache.match(url);
  if (!match) return null;
  const blob = await match.blob();
  return blob.size > 0 ? blob : null;
}

export async function prefetchTiles(
  template: string,
  tiles: TileCoord[],
  options: { gapMs?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void },
): Promise<{ saved: number; failed: number; stopped: boolean }> {
  const cache = await caches.open(TILE_CACHE);
  const gap = options.gapMs ?? TILE_REQUEST_GAP_MS;
  let saved = 0;
  let failed = 0;
  for (let index = 0; index < tiles.length; index += 1) {
    if (options.signal?.aborted) return { saved, failed, stopped: true };
    const url = formatTileUrl(template, tiles[index]);
    const existing = await cache.match(url);
    const existingBlob = existing ? await existing.blob() : null;
    if (existingBlob && existingBlob.size > 0) {
      saved += 1;
    } else {
      try {
        const response = await fetch(url, { signal: options.signal });
        const copy = response.clone();
        const blob = await response.blob();
        if (!response.ok || blob.size === 0) failed += 1;
        else {
          await cache.put(url, copy);
          saved += 1;
        }
      } catch {
        if (options.signal?.aborted) return { saved, failed, stopped: true };
        failed += 1;
      }
      if (gap > 0 && index < tiles.length - 1) await delay(gap, options.signal);
    }
    options.onProgress?.(index + 1, tiles.length);
  }
  return { saved, failed, stopped: false };
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
