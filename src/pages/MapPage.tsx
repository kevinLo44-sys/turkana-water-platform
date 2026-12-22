import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AssetMap, type MapLayers } from '../components/AssetMap';
import { PumpStatusForm } from '../components/PumpStatusForm';
import { Field, Pill } from '../components/ui';
import { db } from '../db/db';
import { importAssets, removeAsset, saveAsset } from '../db/actions';
import { lineLengthMetres, validateAssetDraft } from '../domain/geo';
import { DEFAULT_TILE_TEMPLATE } from '../domain/tiles';
import { OfflineMapPanel } from '../components/OfflineMapPanel';
import { useRole } from '../hooks/useRole';
import { useTitle } from '../hooks/useTitle';
import { rememberEdit, undoLastEdit } from '../db/history';
import { snapLineEnds, splitLine } from '../domain/network';
import { useTelemetry } from '../telemetry/useTelemetry';
import { assetsToCsv, assetsToGeoJSON, importAssetsFromText } from '../io/transfer';
import { isPumpAsset, PUMP_STATUS_COLOUR, PUMP_STATUS_LABEL } from '../domain/pumps';
import { ASSET_COLOUR, ASSET_STATUS_LABEL, ASSET_TYPE_LABEL, ATTRIBUTE_FIELDS, ATTRIBUTE_LABELS } from '../labels';
import { downloadText, readTextFile } from '../lib/download';
import { formatAttribute, formatLength, zoneName } from '../lib/format';
import { readPosition } from '../lib/geoLocate';
import { createId } from '../lib/id';
import type { Asset, AssetStatus, AssetType, LngLat, PumpStatus } from '../types';

const LAYER_KEY = 'twp-layers';
const DEFAULT_LAYERS: MapLayers = {
  zones: true,
  pipes: true,
  boreholes: true,
  pumps: true,
  tanks: true,
  valves: true,
  meters: true,
  hydrants: true,
  kiosks: true,
  sensors: true,
};

interface AssetDraft {
  id: string;
  type: AssetType;
  name: string;
  zoneId: string;
  status: AssetStatus;
  points: LngLat[];
  lat: string;
  lng: string;
  notes: string;
  attributes: Record<string, string>;
}

function loadLayers(): MapLayers {
  try {
    const raw = localStorage.getItem(LAYER_KEY);
    return raw ? { ...DEFAULT_LAYERS, ...(JSON.parse(raw) as Partial<MapLayers>) } : DEFAULT_LAYERS;
  } catch {
    return DEFAULT_LAYERS;
  }
}

function toDraft(asset: Asset): AssetDraft {
  const points = asset.geometry.type === 'Point' ? [asset.geometry.coordinates] : asset.geometry.coordinates;
  const attributes: Record<string, string> = {};
  for (const [key, value] of Object.entries(asset.attributes)) {
    if (key === 'lengthM' || value == null) continue;
    attributes[key] = String(value);
  }
  const first = points[0];
  return {
    id: asset.id,
    type: asset.type,
    name: asset.name,
    zoneId: asset.zoneId,
    status: asset.status,
    points,
    lat: first ? String(first[1]) : '',
    lng: first ? String(first[0]) : '',
    notes: asset.notes,
    attributes,
  };
}

function fromDraft(draft: AssetDraft): Asset {
  const attributes: Asset['attributes'] = {};
  for (const field of ATTRIBUTE_FIELDS[draft.type]) {
    const raw = (draft.attributes[field.key] ?? '').trim();
    if (!raw) continue;
    if (field.numeric) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) attributes[field.key] = parsed;
    } else attributes[field.key] = raw;
  }
  if (draft.type === 'pipe') attributes.lengthM = Math.round(lineLengthMetres(draft.points));
  return {
    id: draft.id,
    type: draft.type,
    name: draft.name.trim(),
    zoneId: draft.zoneId,
    status: draft.status,
    geometry: draft.type === 'pipe' ? { type: 'LineString', coordinates: draft.points } : { type: 'Point', coordinates: draft.points[0] },
    attributes,
    notes: draft.notes.trim(),
    updatedAt: new Date().toISOString(),
  };
}

export function MapPage() {
  const assets = useLiveQuery(() => db.assets.toArray(), []);
  const zones = useLiveQuery(() => db.zones.toArray(), []);
  const pumpStatuses = useLiveQuery(() => db.pumpStatuses.toArray(), []);
  const smsReports = useLiveQuery(() => db.smsReports.toArray(), []);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [layers, setLayers] = useState<MapLayers>(loadLayers);
  const [view, setView] = useState<'map' | 'list'>('map');
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [pick, setPick] = useState(false);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [tileProblem, setTileProblem] = useState(false);
  const [focus, setFocus] = useState<{ point: LngLat; token: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tileUrl, setTileUrl] = useState(() => {
    try {
      return localStorage.getItem('twp-tile-template') || DEFAULT_TILE_TEMPLATE;
    } catch {
      return DEFAULT_TILE_TEMPLATE;
    }
  });
  const [offlineMaps, setOfflineMaps] = useState(false);
  const [role] = useRole();
  useTitle('Map');
  const { views } = useTelemetry(assets);
  const badges = Object.fromEntries(views.map((view) => {
    const value = view.latest ? `${view.latest.value} ${view.latest.unit}` : 'no reading';
    const state = view.state === 'ok' ? 'Normal' : view.state === 'low' ? 'Low' : view.state === 'high' ? 'High' : view.state === 'critical' ? 'Critical' : 'Stale';
    return [view.sensor.assetId, `${view.sensor.name}: ${value} · ${state}. Simulated sample.`];
  }));
  const [editing, setEditing] = useState(false);
  const [splitAt, setSplitAt] = useState<LngLat | null>(null);

  const selectedId = params.get('asset');
  const selected = assets?.find((asset) => asset.id === selectedId) ?? null;
  const skipMapClick = useRef(false);

  function select(id: string | null) {
    const next = new URLSearchParams(params);
    if (id) next.set('asset', id);
    else next.delete('asset');
    setParams(next, { replace: true });
  }

  function toggleLayer(key: keyof MapLayers) {
    setLayers((current) => {
      const next = { ...current, [key]: !current[key] };
      localStorage.setItem(LAYER_KEY, JSON.stringify(next));
      return next;
    });
  }

  function startCreate(type: AssetType) {
    setDraft({
      id: createId('asset'),
      type,
      name: '',
      zoneId: zones?.[0]?.id ?? 'zone-central',
      status: 'in_service',
      points: [],
      lat: '',
      lng: '',
      notes: '',
      attributes: {},
    });
    setChoosing(false);
    setPick(type === 'pipe');
    setView('map');
    setError('');
  }

  async function onGps() {
    try {
      const position = await readPosition();
      const point: LngLat = [position.longitude, position.latitude];
      setDraft((current) => {
        if (!current) return current;
        const lat = position.latitude.toFixed(6);
        const lng = position.longitude.toFixed(6);
        return current.type === 'pipe'
          ? { ...current, points: [...current.points, point], lat, lng }
          : { ...current, points: [point], lat, lng };
      });
      setFocus({ point, token: Date.now() });
      setMessage(`Location set, accurate to about ${Math.round(position.accuracy)} m.`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Location was not available.');
    }
  }

  async function onSave() {
    if (!draft) return;
    const check = validateAssetDraft(draft);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const asset = fromDraft(draft);
      const previous = (assets ?? []).find((item) => item.id === asset.id) ?? null;
      if (asset.type === 'pipe' && asset.geometry.type === 'LineString') {
        const nodes = (assets ?? [])
          .filter((item) => item.id !== asset.id && item.geometry.type === 'Point')
          .map((item) => item.geometry.coordinates as LngLat);
        asset.geometry = { type: 'LineString', coordinates: snapLineEnds(asset.geometry.coordinates, nodes, 25) };
      }
      await saveAsset(asset);
      if (role === 'manager') {
        await rememberEdit({
          assetId: asset.id,
          action: previous ? 'update' : 'create',
          before: previous,
          after: asset,
        });
      }
      setDraft(null);
      setPick(false);
      select(asset.id);
      setMessage(check.warnings[0] ? `Saved on this device. ${check.warnings[0]}` : 'Saved on this device.');
    } catch {
      setError('Could not save the asset.');
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(asset: Asset) {
    if (!window.confirm(`Remove ${asset.name} from this device?`)) return;
    if (role !== 'manager') return;
    const result = await removeAsset(asset.id);
    if (result.ok) await rememberEdit({ assetId: asset.id, action: 'delete', before: asset, after: null });
    setMessage(result.ok ? 'Asset removed from this device.' : result.message);
    if (result.ok) select(null);
  }

  async function onImport(file: File) {
    const text = await readTextFile(file);
    const imported = importAssetsFromText(text, () => createId('asset'));
    if (imported.assets.length) await importAssets(imported.assets);
    const skipped = imported.errors.length ? ` ${imported.errors.length} skipped.` : '';
    setMessage(imported.assets.length ? `Imported ${imported.assets.length} assets.${skipped}` : imported.errors[0] ?? 'Nothing to import.');
  }

  const filtered = useMemo(() => {
    const list = assets ?? [];
    const needle = query.trim().toLowerCase();
    return list
      .filter((asset) => !needle || asset.name.toLowerCase().includes(needle) || asset.type.includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
  }, [assets, query]);

  if (!assets || !zones || !pumpStatuses || !smsReports) return <p className="muted map-loading">Loading the map…</p>;

  const pumpColours = Object.fromEntries(
    pumpStatuses
      .filter((row) => {
        const asset = assets.find((item) => item.id === row.assetId);
        return asset && (asset.type === 'pump' || asset.type === 'borehole');
      })
      .map((row) => [row.assetId, PUMP_STATUS_COLOUR[row.status]]),
  );
  const pendingSms = smsReports.filter((report) => report.status === 'pending');
  const selectedPump = selected ? pumpStatuses.find((row) => row.assetId === selected.id) ?? null : null;

  const sheet = choosing ? (
    <div>
      <div className="sheet-head">
        <h2>Add an asset</h2>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setChoosing(false)}>
          Close
        </button>
      </div>
      <div className="type-grid">
        {(Object.keys(ASSET_TYPE_LABEL) as AssetType[]).map((type) => (
          <button key={type} type="button" className="type-btn" onClick={() => startCreate(type)}>
            <i style={{ background: ASSET_COLOUR[type] }} />
            {ASSET_TYPE_LABEL[type]}
          </button>
        ))}
      </div>
    </div>
  ) : draft ? (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSave();
      }}
    >
      <div className="sheet-head">
        <h2>{assets.some((asset) => asset.id === draft.id) ? 'Edit asset' : 'New asset'}</h2>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onClick={() => {
            setDraft(null);
            setPick(false);
          }}
        >
          Cancel
        </button>
      </div>
      <div className="form-grid">
        <Field label="Name" wide>
          <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required />
        </Field>
        <Field label="Type">
          <select
            value={draft.type}
            onChange={(event) => setDraft({ ...draft, type: event.target.value as AssetType, attributes: {}, points: event.target.value === 'pipe' ? draft.points : draft.points.slice(0, 1) })}
          >
            {(Object.keys(ASSET_TYPE_LABEL) as AssetType[]).map((type) => (
              <option key={type} value={type}>
                {ASSET_TYPE_LABEL[type]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Zone">
          <select value={draft.zoneId} onChange={(event) => setDraft({ ...draft, zoneId: event.target.value })}>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" wide>
          <select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as AssetStatus })}>
            {(Object.keys(ASSET_STATUS_LABEL) as AssetStatus[]).map((status) => (
              <option key={status} value={status}>
                {ASSET_STATUS_LABEL[status]}
              </option>
            ))}
          </select>
        </Field>
        {ATTRIBUTE_FIELDS[draft.type].map((field) => (
          <Field key={field.key} label={field.label}>
            <input
              inputMode={field.numeric ? 'decimal' : 'text'}
              placeholder={field.placeholder}
              value={draft.attributes[field.key] ?? ''}
              onChange={(event) => setDraft({ ...draft, attributes: { ...draft.attributes, [field.key]: event.target.value } })}
            />
          </Field>
        ))}
        <Field label="Notes" wide>
          <textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
        </Field>
      </div>
      <div className="row">
        <button type="button" className="btn btn-ghost" onClick={() => void onGps()}>
          Use GPS
        </button>
        <button type="button" className={pick ? 'btn btn-primary' : 'btn btn-ghost'} onClick={() => { setPick((value) => !value); setView('map'); }}>
          {pick ? 'Stop tapping the map' : 'Tap the map'}
        </button>
        {draft.type === 'pipe' ? (
          <button type="button" className="btn btn-ghost" onClick={() => setDraft({ ...draft, points: draft.points.slice(0, -1) })} disabled={draft.points.length === 0}>
            Undo point
          </button>
        ) : null}
      </div>
      {draft.type === 'pipe' ? (
        <Field label="Vertices" wide>
          <textarea
            data-testid="pipe-vertices"
            value={draft.points.map((point) => `${point[0]} ${point[1]}`).join('; ')}
            onChange={(event) => {
              const points = event.target.value
                .split(';')
                .map((pair) => pair.trim().split(/\s+/).map(Number))
                .filter((pair) => pair.length >= 2 && pair.every((value) => Number.isFinite(value)))
                .map((pair) => [pair[0], pair[1]] as LngLat);
              setDraft({ ...draft, points });
            }}
          />
        </Field>
      ) : null}
      {draft.type === 'pipe' ? (
        <p className="hint">
          {draft.points.length} points · {formatLength(lineLengthMetres(draft.points))}
          {pick ? ' Tap the map to add the next point.' : ''}
        </p>
      ) : (
        <div className="form-grid">
          <Field label="Latitude">
            <input
              inputMode="decimal"
              value={draft.lat}
              onChange={(event) => {
                const lat = event.target.value;
                const latitude = Number(lat);
                const longitude = Number(draft.lng);
                const points = Number.isFinite(latitude) && Number.isFinite(longitude) ? ([[longitude, latitude]] as LngLat[]) : [];
                setDraft({ ...draft, lat, points });
              }}
            />
          </Field>
          <Field label="Longitude">
            <input
              inputMode="decimal"
              value={draft.lng}
              onChange={(event) => {
                const lng = event.target.value;
                const latitude = Number(draft.lat);
                const longitude = Number(lng);
                const points = Number.isFinite(latitude) && Number.isFinite(longitude) ? ([[longitude, latitude]] as LngLat[]) : [];
                setDraft({ ...draft, lng, points });
              }}
            />
          </Field>
        </div>
      )}
      {error ? <p className="error">{error}</p> : null}
      <button className="btn btn-primary" type="submit" disabled={busy}>
        Save on this device
      </button>
    </form>
  ) : selected ? (
    <AssetDetail
      asset={selected}
      zone={zoneName(zones, selected.zoneId)}
      onClose={() => select(null)}
      onEdit={role === 'manager' ? () => {
        setDraft(toDraft(selected));
        setPick(false);
        setChoosing(false);
      } : undefined}
      onDelete={role === 'manager' ? () => void onDelete(selected) : undefined}
      onFault={() => navigate(`/faults?asset=${selected.id}`)}
      pumpStatus={selectedPump}
      onPumpSaved={setMessage}
    />
  ) : null;

  return (
    <div className="map-page" data-testid="map">
      <div className="map-toolbar">
        <div className="layer-row" role="group" aria-label="Map layers">
          {(
            [
              ['zones', 'Zones', '#0f5c58'],
              ['pipes', 'Pipes', ASSET_COLOUR.pipe],
              ['boreholes', 'Boreholes', ASSET_COLOUR.borehole],
              ['pumps', 'Pumps', ASSET_COLOUR.pump],
              ['tanks', 'Tanks', ASSET_COLOUR.tank],
              ['valves', 'Valves', ASSET_COLOUR.valve],
              ['meters', 'Meters', ASSET_COLOUR.meter],
              ['kiosks', 'Kiosks', ASSET_COLOUR.kiosk],
            ] as const
          ).map(([key, label, colour]) => (
            <button key={key} type="button" className={layers[key] ? 'chip on' : 'chip'} aria-pressed={layers[key]} onClick={() => toggleLayer(key)}>
              <i style={{ background: colour }} /> {label}
            </button>
          ))}
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => void onGps().then(() => setView('map'))}>
            Locate
          </button>
          {role === 'manager' ? (
            <button type="button" className="btn btn-primary btn-small" onClick={() => { setChoosing(true); setDraft(null); }}>
              Add asset
            </button>
          ) : null}
          {role === 'manager' ? (
            <button type="button" className={editing ? 'btn btn-primary btn-small' : 'btn btn-ghost btn-small'} data-testid="edit-network" aria-pressed={editing} onClick={() => setEditing((value) => !value)}>
              {editing ? 'Stop editing' : 'Edit network'}
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setOfflineMaps((open) => !open)}>
            Offline maps
          </button>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setView(view === 'map' ? 'list' : 'map')}>
            {view === 'map' ? 'List' : 'Map'}
          </button>
          <details className="tools">
            <summary>Tools</summary>
            <div className="tools-menu">
              <button type="button" onClick={() => downloadText('turkana-water-assets.geojson', JSON.stringify(assetsToGeoJSON(assets), null, 2), 'application/geo+json')}>
                Export GeoJSON
              </button>
              <button type="button" onClick={() => downloadText('turkana-water-assets.csv', assetsToCsv(assets), 'text/csv')}>
                Export CSV
              </button>
              <button type="button" onClick={() => fileRef.current?.click()}>
                Import GeoJSON or CSV
              </button>
            </div>
          </details>
          <input
            ref={fileRef}
            hidden
            type="file"
            accept=".geojson,.json,.csv,text/csv,application/geo+json,application/json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void onImport(file);
            }}
          />
        </div>
        {offlineMaps ? (
          <OfflineMapPanel
            tileUrl={tileUrl}
            onTileUrl={(next) => {
              setTileUrl(next);
              localStorage.setItem('twp-tile-template', next);
            }}
          />
        ) : null}
        {tileProblem ? <p className="hint">Map tiles are unavailable. Download the Lodwar area while you have a signal, or use the asset list. GPS does not need a signal.</p> : null}
        {pick ? <p className="hint">Tap the map to place {draft?.type === 'pipe' ? 'the next point' : 'this asset'}.</p> : null}
        {editing ? (
          <div className="row" data-testid="network-tools">
            <button type="button" className="btn btn-ghost btn-small" data-testid="add-valve" onClick={() => startCreate('valve')}>Add valve</button>
            <button type="button" className="btn btn-ghost btn-small" data-testid="add-pipe" onClick={() => startCreate('pipe')}>Add pipe</button>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => {
                void undoLastEdit().then(async (edit) => {
                  if (!edit) {
                    setMessage('Nothing to undo.');
                    return;
                  }
                  if (edit.before) await saveAsset(edit.before);
                  else await removeAsset(edit.assetId);
                  setMessage('Undid the last network edit.');
                });
              }}
            >
              Undo
            </button>
            {selected?.type === 'pipe' && selected.geometry.type === 'LineString' && splitAt ? (
              <button
                type="button"
                className="btn btn-ghost btn-small"
                data-testid="split-pipe"
                onClick={() => {
                  const split = splitLine(selected.geometry.type === 'LineString' ? selected.geometry.coordinates : [], splitAt, 40);
                  if (!split) {
                    setError('Tap closer to the pipe to split it.');
                    return;
                  }
                  const now = new Date().toISOString();
                  const updated: Asset = { ...selected, geometry: { type: 'LineString', coordinates: split.left }, updatedAt: now };
                  const created: Asset = {
                    ...selected,
                    id: createId('pipe'),
                    name: `${selected.name} (split)`,
                    geometry: { type: 'LineString', coordinates: split.right },
                    updatedAt: now,
                  };
                  void saveAsset(updated)
                    .then(() => saveAsset(created))
                    .then(() => rememberEdit({ assetId: selected.id, action: 'split', before: selected, after: updated }))
                    .then(() => setMessage('Pipe split into two. Both pieces meet at the split.'));
                }}
              >
                Split pipe here
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {view === 'map' ? (
        <div className="map-canvas">
          <AssetMap
            zones={zones}
            assets={assets}
            layers={layers}
            selectedId={draft ? null : selectedId}
            draftPoints={draft?.points ?? []}
            focus={focus}
            tileUrl={tileUrl}
            editing={editing}
            badges={badges}
            pumpColours={pumpColours}
            pendingSms={pendingSms}
            onSelectSms={(id) => navigate(role === 'manager' ? `/sms?id=${id}` : '/map')}
            nodes={(assets ?? []).flatMap((asset) => (asset.geometry.type === 'Point' ? [asset.geometry.coordinates] : []))}
            onDrawn={(kind, points) => {
              const first = points[0];
              setDraft({
                id: createId(kind === 'line' ? 'pipe' : 'asset'),
                type: kind === 'line' ? 'pipe' : 'valve',
                name: '',
                zoneId: zones?.[0]?.id ?? 'zone-central',
                status: 'in_service',
                points,
                lat: first ? first[1].toFixed(6) : '',
                lng: first ? first[0].toFixed(6) : '',
                notes: '',
                attributes: {},
              });
              setView('map');
              setMessage(kind === 'line' ? 'Pipe drawn. Name it, then save. Ends snap to nearby nodes.' : 'Point placed. Choose the asset type, then save.');
            }}
            onSelect={(id) => {
              skipMapClick.current = true;
              if (!draft) select(id);
            }}
            onMapClick={(point) => {
              if (editing) setSplitAt(point);
              if (skipMapClick.current) {
                skipMapClick.current = false;
                return;
              }
              if (!draft || !pick) {
                if (!draft) select(null);
                return;
              }
              setDraft((current) => {
                if (!current) return current;
                const lat = point[1].toFixed(6);
                const lng = point[0].toFixed(6);
                return current.type === 'pipe'
                  ? { ...current, points: [...current.points, point], lat, lng }
                  : { ...current, points: [point], lat, lng };
              });
            }}
            onTileProblem={setTileProblem}
          />
        </div>
      ) : (
        <div className="asset-scroll">
          <Field label="Search assets">
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or type" />
          </Field>
          <ul className="plain-list">
            {filtered.map((asset) => (
              <li key={asset.id}>
                <button type="button" className="list-button" onClick={() => select(asset.id)}>
                  <strong>{asset.name}</strong>
                  <span>
                    {ASSET_TYPE_LABEL[asset.type]} · {zoneName(zones, asset.zoneId)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {sheet ? <aside className={view === 'map' ? 'sheet' : 'sheet sheet-inline'}>{sheet}</aside> : null}
      {message ? <p className="toast" role="status">{message}</p> : null}
    </div>
  );
}

function AssetDetail({
  asset,
  zone,
  onClose,
  onEdit,
  onDelete,
  onFault,
  pumpStatus,
  onPumpSaved,
}: {
  asset: Asset;
  zone: string;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onFault: () => void;
  pumpStatus: PumpStatus | null;
  onPumpSaved: (message: string) => void;
}) {
  const point = asset.geometry.type === 'Point' ? asset.geometry.coordinates : null;
  return (
    <div>
      <div className="sheet-head">
        <h2>{asset.name}</h2>
        <button type="button" className="btn btn-ghost btn-small" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="pill-row">
        <Pill tone="info">{ASSET_TYPE_LABEL[asset.type]}</Pill>
        <Pill tone={asset.status === 'out_of_service' ? 'critical' : asset.status === 'in_service' ? 'ok' : 'warning'}>{ASSET_STATUS_LABEL[asset.status]}</Pill>
        {pumpStatus ? <Pill tone={pumpStatus.status === 'running' ? 'ok' : pumpStatus.status === 'low_power' ? 'warning' : 'critical'}>{PUMP_STATUS_LABEL[pumpStatus.status]}</Pill> : null}
      </p>
      {pumpStatus?.source === 'simulated' ? <p className="hint">Simulated sample pump status.</p> : null}
      <dl className="facts">
        <div>
          <dt>Zone</dt>
          <dd>{zone}</dd>
        </div>
        {point ? (
          <div>
            <dt>Location</dt>
            <dd>
              {point[1].toFixed(5)}, {point[0].toFixed(5)}
            </dd>
          </div>
        ) : (
          <div>
            <dt>Length</dt>
            <dd>{formatLength(lineLengthMetres(asset.geometry.type === 'LineString' ? asset.geometry.coordinates : []))}</dd>
          </div>
        )}
        {Object.entries(asset.attributes)
          .filter(([, value]) => value != null && value !== '')
          .map(([key, value]) => (
            <div key={key}>
              <dt>{ATTRIBUTE_LABELS[key] ?? key}</dt>
              <dd>{formatAttribute(key, value)}</dd>
            </div>
          ))}
      </dl>
      {asset.notes ? <p>{asset.notes}</p> : null}
      {isPumpAsset(asset) ? <PumpStatusForm asset={asset} current={pumpStatus} onSaved={onPumpSaved} /> : null}
      <div className="row">
        {onEdit ? (
          <button type="button" className="btn btn-primary" onClick={onEdit}>
            Edit
          </button>
        ) : null}
        <button type="button" className="btn btn-ghost" onClick={onFault}>
          Report a fault
        </button>
        {onDelete ? (
          <button type="button" className="btn btn-danger" onClick={onDelete}>
            Delete
          </button>
        ) : null}
      </div>
    </div>
  );
}
