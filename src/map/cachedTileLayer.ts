import L from 'leaflet';
import { tileAttribution } from '../domain/tiles';
import { readCachedTile } from './tileCache';

/** Leaflet tiles that prefer the on-device cache, then the network. */
export function createCachedTileLayer(urlTemplate: string): L.TileLayer {
  const Layer = L.TileLayer.extend({
    createTile(this: L.TileLayer, coords: L.Coords, done: (error: Error | undefined, tile: HTMLElement) => void) {
      const image = document.createElement('img');
      image.alt = '';
      const url = this.getTileUrl(coords);
      void showTile(image, url)
        .then(() => done(undefined, image))
        .catch(() => done(new Error('Tile unavailable'), image));
      return image;
    },
  }) as { new (url: string, options?: L.TileLayerOptions): L.TileLayer };
  const layer = new Layer(urlTemplate, {
    attribution: tileAttribution(urlTemplate),
    detectRetina: false,
    updateWhenIdle: true,
    maxZoom: 19,
    keepBuffer: 2,
  });
  releaseTileBlobs(layer);
  return layer;
}

async function showTile(image: HTMLImageElement, url: string): Promise<void> {
  const cached = await readCachedTile(url);
  if (cached) {
    await assignBlob(image, cached);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('Tile request failed'));
    image.src = url;
  });
}

function assignBlob(image: HTMLImageElement, blob: Blob): Promise<void> {
  const objectUrl = URL.createObjectURL(blob);
  image.dataset.blobUrl = objectUrl;
  return new Promise((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Tile could not be drawn'));
    };
    image.src = objectUrl;
  });
}

export function releaseTileBlobs(layer: L.TileLayer): void {
  layer.on('tileunload', (event) => {
    const tile = event.tile as HTMLImageElement;
    if (tile.dataset.blobUrl) URL.revokeObjectURL(tile.dataset.blobUrl);
  });
}
