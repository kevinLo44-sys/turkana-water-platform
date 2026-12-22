// Gateway-agnostic inbound SMS webhook for the Lodwar sample pilot.
// Documented first for Africa's Talking (application/x-www-form-urlencoded),
// with a generic JSON fallback. Checks SMS_WEBHOOK_SECRET from header or query.
// Stores a hash of the sender and the last three digits only.
// Deploy: supabase functions deploy inbound-sms
// Secrets: SMS_WEBHOOK_SECRET, optional SMS_HASH_SALT. Never put these in git.

type FaultKind = 'leak' | 'burst' | 'no_supply' | 'low_pressure' | 'water_quality' | 'pump_failure' | 'other';

const KEYWORDS: Array<{ kind: FaultKind; phrases: string[] }> = [
  { kind: 'no_supply', phrases: ['hakuna maji', 'no water', 'no supply', 'hakuna'] },
  { kind: 'leak', phrases: ['leakage', 'leak', 'vuja', 'kuvuja'] },
  { kind: 'burst', phrases: ['burst', 'imepasuka', 'pasuka'] },
  { kind: 'pump_failure', phrases: ['pump failure', 'pump', 'pampu'] },
  { kind: 'low_pressure', phrases: ['low pressure', 'shinikizo'] },
  { kind: 'water_quality', phrases: ['water quality', 'maji machafu', 'chlorine'] },
];

const FALLBACK = { latitude: 3.119, longitude: 35.597 };

function normaliseText(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function digitsOnly(phone: string): string {
  return phone.replace(/\D/g, '');
}

function senderLast3(phone: string): string {
  const digits = digitsOnly(phone);
  return digits.length >= 3 ? digits.slice(-3) : digits.padStart(3, '0');
}

async function hashSender(phone: string, salt: string): Promise<string> {
  const payload = new TextEncoder().encode(`${salt}:${digitsOnly(phone)}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function makeReference(seed: string): string {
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

function parseBody(text: string): { keyword: FaultKind | null; locationText: string } {
  const normalised = normaliseText(text);
  for (const entry of KEYWORDS) {
    const hit = entry.phrases.find((phrase) => normalised === phrase || normalised.startsWith(`${phrase} `) || normalised.includes(` ${phrase} `) || normalised.endsWith(` ${phrase}`));
    if (!hit) continue;
    return { keyword: entry.kind, locationText: normalised.replace(hit, ' ').replace(/\s+/g, ' ').trim() };
  }
  return { keyword: null, locationText: normalised };
}

function score(query: string, name: string): number {
  const q = normaliseText(query);
  const n = normaliseText(name);
  if (!q || !n) return 0;
  if (q === n) return 100;
  if (n.includes(q) || q.includes(n)) return 90;
  const overlap = q.split(' ').filter((token) => n.split(' ').some((part) => part === token || (token.length >= 4 && (part.startsWith(token) || token.startsWith(part))))).length;
  if (overlap > 0) return 70 + overlap * 5;
  const compactQ = q.replace(/\s/g, '');
  const compactN = n.replace(/\s/g, '');
  const distance = levenshtein(compactQ, compactN);
  const limit = Math.max(1, Math.floor(Math.min(compactQ.length, compactN.length) / 4));
  return distance <= limit ? 65 - distance : 0;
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

function corsHeaders(): HeadersInit {
  return { 'content-type': 'application/json' };
}

async function readInbound(request: Request): Promise<{ from: string; text: string; id: string | null; receivedAt: string | null }> {
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const body = await request.json() as Record<string, unknown>;
    return {
      from: String(body.from ?? body.phone ?? body.sender ?? ''),
      text: String(body.text ?? body.message ?? body.body ?? ''),
      id: body.id == null ? null : String(body.id),
      receivedAt: body.receivedAt == null && body.date == null ? null : String(body.receivedAt ?? body.date),
    };
  }
  const raw = await request.text();
  const params = new URLSearchParams(raw);
  return {
    from: params.get('from') || params.get('phoneNumber') || '',
    text: params.get('text') || params.get('message') || '',
    id: params.get('id') || params.get('linkId'),
    receivedAt: params.get('date'),
  };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders() });
  if (request.method !== 'POST') return new Response('Use POST', { status: 405 });

  const url = new URL(request.url);
  const provided = request.headers.get('x-sms-secret') || url.searchParams.get('secret') || '';
  const expected = Deno.env.get('SMS_WEBHOOK_SECRET') ?? '';
  if (!expected || provided !== expected) return new Response('Unknown SMS secret', { status: 401 });

  const inbound = await readInbound(request);
  if (!inbound.from || !inbound.text.trim()) {
    return new Response(JSON.stringify({ error: 'Send from and text' }), { status: 400, headers: corsHeaders() });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const headers = {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    'content-type': 'application/json',
  };

  const [zonesResponse, assetsResponse] = await Promise.all([
    fetch(`${supabaseUrl}/rest/v1/zones?select=id,name,polygon&deleted_at=is.null`, { headers }),
    fetch(`${supabaseUrl}/rest/v1/assets?select=id,name,zone_id,geometry&deleted_at=is.null`, { headers }),
  ]);
  const zones = await zonesResponse.json() as Array<{ id: string; name: string; polygon: number[][] }>;
  const assets = await assetsResponse.json() as Array<{ id: string; name: string; zone_id: string; geometry: { type: string; coordinates: number[] | number[][] } }>;

  const parsed = parseBody(inbound.text);
  let zoneId: string | null = null;
  let assetId: string | null = null;
  let latitude = FALLBACK.latitude;
  let longitude = FALLBACK.longitude;
  let best = 0;
  for (const asset of assets) {
    const value = Math.max(score(parsed.locationText, asset.name), score(parsed.locationText, asset.id.replace(/-/g, ' ')));
    if (value < 60 || value < best) continue;
    best = value;
    assetId = asset.id;
    zoneId = asset.zone_id;
    const coords = asset.geometry?.coordinates;
    if (asset.geometry?.type === 'Point' && Array.isArray(coords) && typeof coords[0] === 'number') {
      longitude = coords[0] as number;
      latitude = coords[1] as number;
    }
  }
  for (const zone of zones) {
    const value = Math.max(score(parsed.locationText, zone.name), score(parsed.locationText, zone.id.replace(/^zone-/, '')));
    if (value < 60 || value < best) continue;
    best = value;
    zoneId = zone.id;
    assetId = null;
    if (Array.isArray(zone.polygon) && zone.polygon.length) {
      longitude = zone.polygon.reduce((sum, point) => sum + Number(point[0]), 0) / zone.polygon.length;
      latitude = zone.polygon.reduce((sum, point) => sum + Number(point[1]), 0) / zone.polygon.length;
    }
  }

  const now = inbound.receivedAt && !Number.isNaN(Date.parse(inbound.receivedAt)) ? new Date(inbound.receivedAt).toISOString() : new Date().toISOString();
  const reference = makeReference(`${inbound.id ?? ''}-${inbound.from}-${inbound.text}-${now}`);
  const salt = Deno.env.get('SMS_HASH_SALT') || 'sample-sms-salt';
  const row = {
    id: inbound.id ? `sms-${inbound.id}` : `sms-${reference.toLowerCase()}`,
    reference,
    body: inbound.text.trim(),
    keyword: parsed.keyword,
    location_text: parsed.locationText,
    zone_id: zoneId,
    asset_id: assetId,
    latitude,
    longitude,
    sender_hash: await hashSender(inbound.from, salt),
    sender_last3: senderLast3(inbound.from),
    received_at: now,
    status: 'pending',
    review_notes: 'Inbound SMS. Sender stored as a hash. Sample project only.',
    updated_at: now,
  };

  const stored = await fetch(`${supabaseUrl}/rest/v1/sms_reports`, {
    method: 'POST',
    headers: { ...headers, prefer: 'return=minimal' },
    body: JSON.stringify(row),
  });
  if (!stored.ok) return new Response('rejected', { status: 502 });

  const reply = `TUWASCO sample: received ${reference}. A manager will review this report.`;
  return new Response(JSON.stringify({ reference, reply, senderLast3: row.sender_last3 }), { status: 201, headers: corsHeaders() });
});
