import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css';
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import type { LngLat } from '../types';
import { snapLineEnds } from '../domain/network';

type PmMap = L.Map & {
  pm: {
    addControls: (options: object) => void;
    setGlobalOptions: (options: object) => void;
    removeControls: () => void;
  };
};

/** Leaflet-Geoman is loaded only while a manager is editing the network. */
export function NetworkDraw({
  enabled,
  nodes,
  onDrawn,
}: {
  enabled: boolean;
  nodes: LngLat[];
  onDrawn: (kind: 'point' | 'line', points: LngLat[]) => void;
}) {
  const map = useMap();
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const pmMap = map as PmMap;
    void import('@geoman-io/leaflet-geoman-free').then(() => {
      if (cancelled) return;
      pmMap.pm.setGlobalOptions({ snappable: true, snapDistance: 20 });
      pmMap.pm.addControls({
        position: 'topleft',
        drawMarker: true,
        drawPolyline: true,
        drawPolygon: false,
        drawCircle: false,
        drawCircleMarker: false,
        drawRectangle: false,
        drawText: false,
        editMode: true,
        dragMode: true,
        cutPolygon: false,
        removalMode: false,
        rotateMode: false,
      });
      const onCreate = (event: { shape: string; layer: L.Layer }) => {
        const layer = event.layer as L.Marker | L.Polyline;
        const raw = 'getLatLngs' in layer
          ? (layer.getLatLngs() as L.LatLng[]).flat().map((point) => [point.lng, point.lat] as LngLat)
          : [[(layer as L.Marker).getLatLng().lng, (layer as L.Marker).getLatLng().lat] as LngLat];
        map.removeLayer(layer);
        const points = event.shape === 'Line' ? snapLineEnds(raw, nodes, 25) : raw;
        onDrawn(event.shape === 'Line' ? 'line' : 'point', points);
      };
      map.on('pm:create', onCreate);
    });
    return () => {
      cancelled = true;
      map.off('pm:create');
      if (pmMap.pm) pmMap.pm.removeControls();
    };
  }, [enabled, map, nodes, onDrawn]);
  return null;
}
