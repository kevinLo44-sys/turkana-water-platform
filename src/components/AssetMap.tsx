import { useEffect, useRef } from 'react';
import { CircleMarker, MapContainer, Polygon, Polyline, Tooltip, useMap, useMapEvents, ZoomControl } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ASSET_COLOUR } from '../labels';
import { createCachedTileLayer } from '../map/cachedTileLayer';
import { NetworkDraw } from './NetworkDraw';
import type { Asset, AssetType, LngLat, SmsReport, Zone } from '../types';

export interface MapLayers {
  zones: boolean;
  pipes: boolean;
  boreholes: boolean;
  pumps: boolean;
  tanks: boolean;
  valves: boolean;
  meters: boolean;
  hydrants: boolean;
  kiosks: boolean;
  sensors: boolean;
}

function layerKey(type: AssetType): keyof MapLayers {
  if (type === 'borehole') return 'boreholes';
  if (type === 'pipe') return 'pipes';
  if (type === 'pump') return 'pumps';
  if (type === 'tank') return 'tanks';
  if (type === 'valve') return 'valves';
  if (type === 'hydrant') return 'hydrants';
  if (type === 'kiosk') return 'kiosks';
  if (type === 'sensor') return 'sensors';
  return 'meters';
}

function badgeColour(badge: string | undefined, fallback: string): string {
  if (!badge) return fallback;
  if (badge.includes('Critical')) return '#9f1239';
  if (badge.includes('Stale')) return '#6d7471';
  if (badge.includes('Low') || badge.includes('High')) return '#b45309';
  if (badge.includes('Normal')) return '#1f7a4d';
  return fallback;
}

function toLatLng(point: LngLat): [number, number] {
  return [point[1], point[0]];
}

function FitOnce({ assets }: { assets: Asset[] }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || assets.length === 0) return;
    const points: [number, number][] = [];
    for (const asset of assets) {
      const coords = asset.geometry.type === 'Point' ? [asset.geometry.coordinates] : asset.geometry.coordinates;
      for (const coord of coords) points.push(toLatLng(coord));
    }
    if (points.length === 0) return;
    map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 15 });
    done.current = true;
  }, [assets, map]);
  return null;
}

function FlyTo({ focus }: { focus: { point: LngLat; token: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (!focus) return;
    map.flyTo(toLatLng(focus.point), Math.max(map.getZoom(), 16));
  }, [focus, map]);
  return null;
}

function ResizeMap() {
  const map = useMap();
  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 150);
    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [map]);
  return null;
}

function CachedTiles({ url, onTileProblem }: { url: string; onTileProblem: (problem: boolean) => void }) {
  const map = useMap();
  useEffect(() => {
    const layer = createCachedTileLayer(url);
    layer.on('tileerror', () => onTileProblem(true));
    layer.on('tileload', () => onTileProblem(false));
    layer.addTo(map);
    return () => {
      map.removeLayer(layer);
    };
  }, [map, url, onTileProblem]);
  return null;
}

function ClickCatcher({ onMapClick }: { onMapClick: (point: LngLat) => void }) {
  useMapEvents({
    click(event) {
      onMapClick([event.latlng.lng, event.latlng.lat]);
    },
  });
  return null;
}

export function AssetMap({
  zones,
  assets,
  layers,
  selectedId,
  draftPoints,
  focus,
  tileUrl,
  editing = false,
  nodes = [],
  onDrawn,
  onSelect,
  onMapClick,
  onTileProblem,
  badges = {},
  pumpColours = {},
  pendingSms = [],
  onSelectSms,
}: {
  zones: Zone[];
  assets: Asset[];
  layers: MapLayers;
  selectedId: string | null;
  draftPoints: LngLat[];
  focus: { point: LngLat; token: number } | null;
  tileUrl: string;
  editing?: boolean;
  nodes?: LngLat[];
  onDrawn?: (kind: 'point' | 'line', points: LngLat[]) => void;
  onSelect: (id: string) => void;
  onMapClick: (point: LngLat) => void;
  onTileProblem: (problem: boolean) => void;
  badges?: Record<string, string>;
  pumpColours?: Record<string, string>;
  pendingSms?: SmsReport[];
  onSelectSms?: (id: string) => void;
}) {
  const lines = assets.filter((asset) => asset.type === 'pipe' && layers.pipes);
  const points = assets.filter((asset) => asset.type !== 'pipe' && layers[layerKey(asset.type)]);
  const ordered = [...lines.filter((asset) => asset.id !== selectedId), ...lines.filter((asset) => asset.id === selectedId)];

  return (
    <MapContainer
      center={[3.119, 35.597]}
      zoom={13}
      zoomControl={false}
      maxBounds={[
        [-4.5, 30],
        [6, 42],
      ]}
      maxBoundsViscosity={0.5}
      minZoom={6}
    >
      <ZoomControl position="topright" />
      <CachedTiles url={tileUrl} onTileProblem={onTileProblem} />
      <FitOnce assets={assets} />
      <FlyTo focus={focus} />
      <ResizeMap />
      <ClickCatcher onMapClick={onMapClick} />
      {editing && onDrawn ? <NetworkDraw enabled nodes={nodes} onDrawn={onDrawn} /> : null}
      {layers.zones
        ? zones.map((zone) => (
            <Polygon
              key={zone.id}
              positions={zone.polygon.map(toLatLng)}
              pathOptions={{ color: '#0f5c58', weight: 1, fillColor: '#0f5c58', fillOpacity: 0.06, dashArray: '4 4' }}
            >
              <Tooltip>{zone.name}</Tooltip>
            </Polygon>
          ))
        : null}
      {ordered.map((asset) =>
        asset.geometry.type === 'LineString' ? (
          <Polyline
            key={asset.id}
            positions={asset.geometry.coordinates.map(toLatLng)}
            pathOptions={{
              color: asset.status === 'out_of_service' ? '#6d7471' : badgeColour(badges[asset.id], ASSET_COLOUR.pipe),
              weight: asset.id === selectedId ? 7 : 4,
              opacity: 0.95,
              dashArray: asset.status === 'out_of_service' ? '6 5' : undefined,
            }}
            eventHandlers={{
              click: (event) => {
                L.DomEvent.stopPropagation(event.originalEvent);
                onSelect(asset.id);
              },
            }}
          >
            <Tooltip>{badges[asset.id] ?? asset.name}</Tooltip>
          </Polyline>
        ) : null,
      )}
      {points.map((asset) =>
        asset.geometry.type === 'Point' ? (
          <CircleMarker
            key={asset.id}
            center={toLatLng(asset.geometry.coordinates)}
            radius={asset.id === selectedId ? 11 : 7}
            pathOptions={{
              color: '#fffdf8',
              weight: asset.id === selectedId ? 3 : 2,
              fillColor: pumpColours[asset.id] ?? badgeColour(badges[asset.id], asset.status === 'out_of_service' ? '#6d7471' : ASSET_COLOUR[asset.type]),
              fillOpacity: 1,
            }}
            eventHandlers={{
              click: (event) => {
                L.DomEvent.stopPropagation(event.originalEvent);
                onSelect(asset.id);
              },
            }}
          >
            <Tooltip>{pumpColours[asset.id] ? `${asset.name} · pump status` : (badges[asset.id] ?? asset.name)}</Tooltip>
          </CircleMarker>
        ) : null,
      )}
      {pendingSms.map((report) => (
        <CircleMarker
          key={report.id}
          center={[report.latitude, report.longitude]}
          radius={9}
          pathOptions={{ color: '#fffdf8', weight: 2, fillColor: '#9f1239', fillOpacity: 0.9, dashArray: '2 3' }}
          eventHandlers={{
            click: (event) => {
              L.DomEvent.stopPropagation(event.originalEvent);
              onSelectSms?.(report.id);
            },
          }}
        >
          <Tooltip>{`Pending SMS ${report.reference}: ${report.body}`}</Tooltip>
        </CircleMarker>
      ))}
      {draftPoints.length >= 2 ? (
        <Polyline positions={draftPoints.map(toLatLng)} pathOptions={{ color: '#b85a24', weight: 4, dashArray: '2 6' }} />
      ) : null}
      {draftPoints.map((point, index) => (
        <CircleMarker
          key={`${point[0]}-${point[1]}-${index}`}
          center={toLatLng(point)}
          radius={6}
          pathOptions={{ color: '#fffdf8', weight: 2, fillColor: '#b85a24', fillOpacity: 1 }}
        />
      ))}
    </MapContainer>
  );
}
