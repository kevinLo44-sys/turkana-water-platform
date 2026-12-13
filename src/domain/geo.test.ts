import { describe, expect, it } from 'vitest';
import { haversineMetres, isInTurkana, lineLengthMetres, validateAssetDraft } from './geo';

describe('geo', () => {
  it('measures about 1 km for 0.009 degrees of latitude', () => {
    const distance = haversineMetres([35.597, 3.119], [35.597, 3.128]);
    expect(distance).toBeGreaterThan(990);
    expect(distance).toBeLessThan(1010);
  });

  it('sums a line and treats a point as zero length', () => {
    expect(lineLengthMetres([[35.597, 3.119]])).toBe(0);
    const length = lineLengthMetres([
      [35.597, 3.119],
      [35.597, 3.128],
      [35.597, 3.137],
    ]);
    expect(length).toBeGreaterThan(1980);
    expect(length).toBeLessThan(2020);
  });

  it('recognises Lodwar and rejects London', () => {
    expect(isInTurkana(35.597, 3.119)).toBe(true);
    expect(isInTurkana(-0.12, 51.5)).toBe(false);
  });
});

describe('validateAssetDraft', () => {
  it('requires a name, a zone and enough geometry', () => {
    expect(validateAssetDraft({ type: 'borehole', name: ' ', zoneId: 'z', points: [[35.6, 3.1]] }).ok).toBe(false);
    expect(validateAssetDraft({ type: 'pipe', name: 'Main', zoneId: 'z', points: [[35.6, 3.1]] }).ok).toBe(false);
    expect(validateAssetDraft({ type: 'borehole', name: 'BH1', zoneId: '', points: [[35.6, 3.1]] }).ok).toBe(false);
    const ok = validateAssetDraft({ type: 'borehole', name: 'BH1', zoneId: 'z', points: [[35.6, 3.12]] });
    expect(ok.ok).toBe(true);
  });

  it('warns outside Turkana but still allows the save', () => {
    const result = validateAssetDraft({ type: 'valve', name: 'V1', zoneId: 'z', points: [[-0.1, 51.5]] });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warnings[0]).toMatch(/outside the usual Turkana/);
  });
});
