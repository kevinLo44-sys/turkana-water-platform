import type { Asset, FaultKind, LngLat, Zone } from '../types';

export const SAMPLE_SMS_SALT = 'sample-sms-salt';
export const LODWAR_FALLBACK: { latitude: number; longitude: number } = { latitude: 3.119, longitude: 35.597 };

const KEYWORDS: Array<{ kind: FaultKind; phrases: string[] }> = [
  { kind: 'no_supply', phrases: ['hakuna maji', 'no water', 'no supply', 'hakuna'] },
  { kind: 'leak', phrases: ['leakage', 'leak', 'vuja', 'kuvuja'] },
  { kind: 'burst', phrases: ['burst', 'imepasuka', 'pasuka'] },
  { kind: 'pump_failure', phrases: ['pump failure', 'pump', 'pampu'] },
  { kind: 'low_pressure', phrases: ['low pressure', 'shinikizo'] },
  { kind: 'water_quality', phrases: ['water quality', 'maji machafu', 'chlorine'] },
];

export interface ParsedSms {
  keyword: FaultKind | null;
  locationText: string;
  remainder: string;
}

export interface SmsPlaceMatch {
  zoneId: string | null;
  assetId: string | null;
  latitude: number;
  longitude: number;
  label: string;
}

export interface InboundSms {
  from: string;
  text: string;
  id: string | null;
  receivedAt: string | null;
}

export function normaliseText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function digitsOnly(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function senderLast3(phone: string): string {
  const digits = digitsOnly(phone);
  if (digits.length >= 3) return digits.slice(-3);
  return digits.padStart(3, '0');
}

export async function hashSender(phone: string, salt = SAMPLE_SMS_SALT): Promise<string> {
  const payload = new TextEncoder().encode(`${salt}:${digitsOnly(phone)}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function makeSmsReference(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let value = hash >>> 0;
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[value % alphabet.length];
    value = Math.imul(value, 16777619) >>> 0;
  }
  return `SMS-${out}`;
}

export function parseSmsBody(text: string): ParsedSms {
  const normalised = normaliseText(text);
  let keyword: FaultKind | null = null;
  let consumed = '';
  for (const entry of KEYWORDS) {
    const hit = entry.phrases.find((phrase) => normalised === phrase || normalised.startsWith(`${phrase} `) || normalised.includes(` ${phrase} `) || normalised.endsWith(` ${phrase}`));
    if (!hit) continue;
    keyword = entry.kind;
    consumed = hit;
    break;
  }
  const locationText = consumed ? normalised.replace(consumed, ' ').replace(/\s+/g, ' ').trim() : normalised;
  return { keyword, locationText, remainder: locationText };
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j += 1) {
    let previous = rows[0];
    rows[0] = j;
    for (let i = 1; i <= a.length; i += 1) {
      const current = rows[i];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i] = Math.min(rows[i] + 1, rows[i - 1] + 1, previous + cost);
      previous = current;
    }
  }
  return rows[a.length];
}

function tokenScore(query: string, name: string): number {
  const q = normaliseText(query);
  const n = normaliseText(name);
  if (!q || !n) return 0;
  if (q === n) return 100;
  if (n.includes(q) || q.includes(n)) return 90;
  const qTokens = q.split(' ');
  const nTokens = n.split(' ');
  const overlap = qTokens.filter((token) => nTokens.some((part) => part === token || (token.length >= 4 && (part.startsWith(token) || token.startsWith(part))))).length;
  if (overlap > 0) return 70 + overlap * 5;
  const distance = levenshtein(q.replace(/\s/g, ''), n.replace(/\s/g, ''));
  const limit = Math.max(1, Math.floor(Math.min(q.length, n.length) / 4));
  if (distance <= limit) return 65 - distance;
  return 0;
}

function pointOf(asset: Asset): LngLat | null {
  if (asset.geometry.type === 'Point') return asset.geometry.coordinates;
  return asset.geometry.coordinates[0] ?? null;
}

function zoneCentre(zone: Zone): LngLat {
  if (zone.polygon.length === 0) return [LODWAR_FALLBACK.longitude, LODWAR_FALLBACK.latitude];
  const lng = zone.polygon.reduce((sum, point) => sum + point[0], 0) / zone.polygon.length;
  const lat = zone.polygon.reduce((sum, point) => sum + point[1], 0) / zone.polygon.length;
  return [lng, lat];
}

export function matchSmsPlace(locationText: string, zones: Zone[], assets: Asset[]): SmsPlaceMatch {
  const query = normaliseText(locationText);
  if (!query) {
    return { zoneId: null, assetId: null, ...LODWAR_FALLBACK, label: 'Lodwar' };
  }

  let bestAsset: { asset: Asset; score: number } | null = null;
  for (const asset of assets) {
    const score = Math.max(tokenScore(query, asset.name), tokenScore(query, asset.id.replace(/-/g, ' ')));
    if (score >= 60 && (!bestAsset || score > bestAsset.score)) bestAsset = { asset, score };
  }

  let bestZone: { zone: Zone; score: number } | null = null;
  for (const zone of zones) {
    const score = Math.max(tokenScore(query, zone.name), tokenScore(query, zone.id.replace(/^zone-/, '')));
    if (score >= 60 && (!bestZone || score > bestZone.score)) bestZone = { zone, score };
  }

  if (bestAsset && (!bestZone || bestAsset.score >= bestZone.score)) {
    const point = pointOf(bestAsset.asset);
    return {
      zoneId: bestAsset.asset.zoneId,
      assetId: bestAsset.asset.id,
      longitude: point?.[0] ?? LODWAR_FALLBACK.longitude,
      latitude: point?.[1] ?? LODWAR_FALLBACK.latitude,
      label: bestAsset.asset.name,
    };
  }
  if (bestZone) {
    const centre = zoneCentre(bestZone.zone);
    return {
      zoneId: bestZone.zone.id,
      assetId: null,
      longitude: centre[0],
      latitude: centre[1],
      label: bestZone.zone.name,
    };
  }
  return { zoneId: null, assetId: null, ...LODWAR_FALLBACK, label: locationText || 'Lodwar' };
}

export function parseAfricasTalkingPayload(input: URLSearchParams | Record<string, string>): InboundSms {
  const read = (key: string) => (input instanceof URLSearchParams ? input.get(key) : input[key]) ?? '';
  return {
    from: read('from') || read('phoneNumber'),
    text: read('text') || read('message'),
    id: read('id') || read('linkId') || null,
    receivedAt: read('date') || null,
  };
}

export function parseGenericSmsPayload(body: Record<string, unknown>): InboundSms {
  return {
    from: String(body.from ?? body.phone ?? body.sender ?? ''),
    text: String(body.text ?? body.message ?? body.body ?? ''),
    id: body.id == null ? null : String(body.id),
    receivedAt: body.receivedAt == null && body.date == null ? null : String(body.receivedAt ?? body.date),
  };
}

export function smsReply(reference: string): string {
  return `TUWASCO sample: received ${reference}. A manager will review this report.`;
}

export function priorityForKind(kind: FaultKind | null): 'low' | 'medium' | 'high' | 'critical' {
  if (kind === 'burst' || kind === 'no_supply') return 'high';
  if (kind === 'leak' || kind === 'pump_failure') return 'medium';
  return 'low';
}
