import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_TILE_TEMPLATE,
  TILE_USAGE_NOTE,
  TILE_ZOOM_MAX,
  estimateDownload,
  lodwarTiles,
  validateTileTemplate,
} from '../domain/tiles';
import { formatBytes } from '../lib/format';
import { clearCachedTiles, countCachedTiles, prefetchTiles } from '../map/tileCache';

export function OfflineMapPanel({ tileUrl, onTileUrl }: { tileUrl: string; onTileUrl: (url: string) => void }) {
  const [draft, setDraft] = useState(tileUrl);
  const [maxZoom, setMaxZoom] = useState<number>(TILE_ZOOM_MAX);
  const [cached, setCached] = useState<number | null>(null);
  const [progress, setProgress] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tiles = lodwarTiles(maxZoom);
  const estimate = estimateDownload(tiles.length);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    void countCachedTiles().then(setCached);
  }, [progress]);

  async function download() {
    const check = validateTileTemplate(draft);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError('');
    onTileUrl(draft.trim());
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setProgress(`Starting ${tiles.length} tiles…`);
    const result = await prefetchTiles(draft.trim(), tiles, {
      signal: controller.signal,
      onProgress: (done, total) => setProgress(`${done} of ${total}`),
    });
    setBusy(false);
    setProgress(result.failed ? `Saved ${result.saved}. ${result.failed} could not be fetched.` : `Saved ${result.saved} tiles on this device.`);
    setCached(await countCachedTiles());
  }

  return (
    <section className="offline-maps" aria-label="Offline maps">
      <p className="hint">{TILE_USAGE_NOTE}</p>
      <label className="field">
        <span>Tile server address</span>
        <input value={draft} onChange={(event) => setDraft(event.target.value)} spellCheck={false} aria-describedby="tile-url-hint" />
      </label>
      <p id="tile-url-hint" className="hint">
        Default is {DEFAULT_TILE_TEMPLATE}. Keep {'{z}'}, {'{x}'} and {'{y}'}.
      </p>
      <label className="field">
        <span>Detail</span>
        <select value={maxZoom} onChange={(event) => setMaxZoom(Number(event.target.value))}>
          <option value={13}>Zoom 13 only — streets</option>
          <option value={14}>Zoom 13–14</option>
          <option value={15}>Zoom 13–15 — field detail</option>
        </select>
      </label>
      <p>
        About <strong>{estimate.tiles}</strong> tiles, roughly <strong>{formatBytes(estimate.bytes)}</strong>. The app waits a quarter of a second between new requests.
        {cached != null ? ` ${cached} tiles are already on this device.` : ''}
      </p>
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void download()}>
          {busy ? 'Downloading…' : 'Download Lodwar tiles'}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => {
            void clearCachedTiles().then(async () => {
              setCached(await countCachedTiles());
              setProgress('Cleared the saved tiles on this device.');
            });
          }}
        >
          Clear saved tiles
        </button>
      </div>
      {progress ? <p role="status">{progress}</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </section>
  );
}
