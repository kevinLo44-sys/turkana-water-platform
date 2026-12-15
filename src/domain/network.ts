import { haversineMetres } from './geo';
import type { LngLat } from '../types';

function toMetres(origin: LngLat, point: LngLat): { x: number; y: number } {
  const latScale = Math.cos((origin[1] * Math.PI) / 180);
  return {
    x: (point[0] - origin[0]) * latScale * 111_320,
    y: (point[1] - origin[1]) * 110_540,
  };
}

function fromMetres(origin: LngLat, local: { x: number; y: number }): LngLat {
  const latScale = Math.cos((origin[1] * Math.PI) / 180);
  return [origin[0] + local.x / (latScale * 111_320), origin[1] + local.y / 110_540];
}

export function snapPoint(point: LngLat, nodes: LngLat[], maxMetres: number): { point: LngLat; snapped: boolean } {
  let best = point;
  let bestDistance = maxMetres;
  for (const node of nodes) {
    const distance = haversineMetres(point, node);
    if (distance <= bestDistance) {
      best = node;
      bestDistance = distance;
    }
  }
  return { point: best, snapped: best !== point };
}

export function snapLineEnds(line: LngLat[], nodes: LngLat[], maxMetres: number): LngLat[] {
  if (line.length === 0) return [];
  const next = line.slice();
  next[0] = snapPoint(next[0], nodes, maxMetres).point;
  if (next.length > 1) next[next.length - 1] = snapPoint(next[next.length - 1], nodes, maxMetres).point;
  return next;
}

function projectSegment(start: LngLat, end: LngLat, target: LngLat): { point: LngLat; distance: number } {
  const localEnd = toMetres(start, end);
  const localTarget = toMetres(start, target);
  const lengthSquared = localEnd.x ** 2 + localEnd.y ** 2;
  const ratio = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, (localTarget.x * localEnd.x + localTarget.y * localEnd.y) / lengthSquared));
  const point = fromMetres(start, { x: localEnd.x * ratio, y: localEnd.y * ratio });
  return { point, distance: haversineMetres(target, point) };
}

/** Split a pipe where the pointer is close to the line. Both pieces share the split point. */
export function splitLine(
  line: LngLat[],
  at: LngLat,
  maxMetres: number,
): { left: LngLat[]; right: LngLat[]; point: LngLat } | null {
  if (line.length < 2) return null;
  let best: { index: number; point: LngLat; distance: number } | null = null;
  for (let index = 0; index < line.length - 1; index += 1) {
    const projected = projectSegment(line[index], line[index + 1], at);
    if (!best || projected.distance < best.distance) best = { index, point: projected.point, distance: projected.distance };
  }
  if (!best || best.distance > maxMetres) return null;
  return {
    left: [...line.slice(0, best.index + 1), best.point],
    right: [best.point, ...line.slice(best.index + 1)],
    point: best.point,
  };
}
