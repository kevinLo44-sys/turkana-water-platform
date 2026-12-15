import { describe, expect, it } from 'vitest';
import { snapLineEnds, snapPoint, splitLine } from './network';
import type { LngLat } from '../types';

const node: LngLat = [35.6, 3.12];
const nearby: LngLat = [35.60005, 3.12002];
const far: LngLat = [35.61, 3.13];

describe('snap', () => {
  it('pulls a pipe end onto a node that is within the snap distance', () => {
    const snapped = snapPoint(nearby, [node], 30);
    expect(snapped.snapped).toBe(true);
    expect(snapped.point).toEqual(node);
  });

  it('leaves a point alone when every node is farther than the snap distance', () => {
    const snapped = snapPoint(far, [node], 20);
    expect(snapped.snapped).toBe(false);
    expect(snapped.point).toEqual(far);
  });

  it('snaps only the two ends of a line', () => {
    const middle: LngLat = [35.605, 3.125];
    const line = snapLineEnds([nearby, middle, far], [node], 30);
    expect(line[0]).toEqual(node);
    expect(line[1]).toEqual(middle);
    expect(line[2]).toEqual(far);
  });
});

describe('splitLine', () => {
  const line: LngLat[] = [
    [35.6, 3.12],
    [35.602, 3.12],
  ];

  it('splits a pipe at the closest point on the line', () => {
    const split = splitLine(line, [35.601, 3.12001], 20);
    expect(split).not.toBeNull();
    expect(split?.left[0]).toEqual(line[0]);
    expect(split?.right.at(-1)).toEqual(line[1]);
    expect(split?.left.at(-1)).toEqual(split?.right[0]);
    expect(split?.point[0]).toBeGreaterThan(35.6005);
    expect(split?.point[0]).toBeLessThan(35.6015);
  });

  it('refuses a split when the pointer is far from the pipe', () => {
    expect(splitLine(line, [35.601, 3.13], 20)).toBeNull();
  });
});
