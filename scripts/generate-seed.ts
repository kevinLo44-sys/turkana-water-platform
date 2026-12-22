import { writeFileSync } from 'node:fs';
import { buildSampleData } from '../src/sample/lodwar';

const MANAGER = '11111111-1111-4111-8111-111111111111';
const FIELD1 = '22222222-2222-4222-8222-222222222222';
const FIELD2 = '33333333-3333-4333-8333-333333333333';
const STAMP = '2026-12-13T06:00:00.000Z';

function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function text(value: string | null | undefined): string {
  if (value == null) return 'null';
  return quote(value);
}

function num(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return 'null';
  return String(value);
}

function json(value: unknown): string {
  return `${quote(JSON.stringify(value))}::jsonb`;
}

function user(id: string, email: string, role: 'manager' | 'field_staff'): string {
  return `
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
) values (
  '00000000-0000-0000-0000-000000000000',
  '${id}',
  'authenticated',
  'authenticated',
  '${email}',
  extensions.crypt('sample-password', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"role":"${role}"}'::jsonb,
  now(),
  now(),
  '',
  '',
  '',
  ''
);

insert into auth.identities (
  id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
) values (
  '${id}',
  '${id}',
  jsonb_build_object('sub', '${id}', 'email', '${email}', 'email_verified', true),
  'email',
  '${email}',
  now(),
  now(),
  now()
);
`;
}

const data = buildSampleData();
const lines: string[] = [];
lines.push('-- Generated from src/sample/lodwar.ts. Sample data only. Do not add real TUWASCO records.');
lines.push('begin;');
lines.push(user(MANAGER, 'manager@sample.invalid', 'manager'));
lines.push(user(FIELD1, 'field1@sample.invalid', 'field_staff'));
lines.push(user(FIELD2, 'field2@sample.invalid', 'field_staff'));
lines.push(`update public.profiles set role = 'manager' where id = '${MANAGER}';`);

for (const zone of data.zones) {
  lines.push(
    `insert into public.zones (id, name, polygon, notes, created_by, updated_at) values (${text(zone.id)}, ${text(zone.name)}, ${json(zone.polygon)}, ${text(zone.notes)}, '${MANAGER}', ${text(zone.updatedAt ?? STAMP)});`,
  );
}

for (const asset of data.assets) {
  lines.push(
    `insert into public.assets (id, type, name, zone_id, status, geometry, attributes, notes, created_by, updated_at) values (${text(asset.id)}, ${text(asset.type)}, ${text(asset.name)}, ${text(asset.zoneId)}, ${text(asset.status)}, ${json(asset.geometry)}, ${json(asset.attributes)}, ${text(asset.notes)}, '${MANAGER}', ${text(asset.updatedAt)});`,
  );
}

for (const fault of data.faults) {
  lines.push(
    `insert into public.faults (id, kind, description, priority, status, asset_id, zone_id, latitude, longitude, photo_path, crew, reported_at, closed_at, close_notes, field_notes, created_by, updated_at) values (${text(fault.id)}, ${text(fault.kind)}, ${text(fault.description)}, ${text(fault.priority)}, ${text(fault.status)}, ${text(fault.assetId)}, ${text(fault.zoneId)}, ${num(fault.latitude)}, ${num(fault.longitude)}, null, ${text(fault.crew)}, ${text(fault.reportedAt)}, ${text(fault.closedAt)}, ${text(fault.closeNotes)}, ${text(fault.fieldNotes)}, '${MANAGER}', ${text(fault.updatedAt)});`,
  );
}

for (const log of data.productionLogs) {
  lines.push(
    `insert into public.production_logs (id, source_id, log_date, meter_reading_m3, volume_m3, pump_hours, water_level_m, energy_source, notes, created_by, updated_at) values (${text(log.id)}, ${text(log.sourceId)}, ${text(log.date)}, ${num(log.meterReadingM3)}, ${num(log.volumeM3)}, ${num(log.pumpHours)}, ${num(log.waterLevelM)}, ${text(log.energySource)}, ${text(log.notes)}, '${MANAGER}', ${text(log.updatedAt)});`,
  );
}

for (const balance of data.balances) {
  lines.push(
    `insert into public.monthly_balances (id, month, zone_id, system_input_m3, billed_authorised_m3, notes, created_by, updated_at) values (${text(balance.id)}, ${text(balance.month)}, ${text(balance.zoneId)}, ${num(balance.systemInputM3)}, ${num(balance.billedAuthorisedM3)}, ${text(balance.notes)}, '${MANAGER}', ${text(balance.updatedAt)});`,
  );
}

for (const permit of data.permits) {
  lines.push(
    `insert into public.permits (id, source_id, permit_number, holder, permitted_daily_m3, issued_date, expiry_date, notes, created_by, updated_at) values (${text(permit.id)}, ${text(permit.sourceId)}, ${text(permit.permitNumber)}, ${text(permit.holder)}, ${num(permit.permittedDailyM3)}, ${text(permit.issuedDate)}, ${text(permit.expiryDate)}, ${text(permit.notes)}, '${MANAGER}', ${text(permit.updatedAt)});`,
  );
}

for (const row of data.pumpStatuses) {
  lines.push(
    `insert into public.pump_statuses (id, asset_id, status, panel_notes, hours_run_today, last_checked_by, last_checked_at, status_since, source, notes, created_by, updated_at) values (${text(row.id)}, ${text(row.assetId)}, ${text(row.status)}, ${text(row.panelNotes)}, ${num(row.hoursRunToday)}, ${text(row.lastCheckedBy)}, ${text(row.lastCheckedAt)}, ${text(row.statusSince)}, ${text(row.source)}, ${text(row.notes)}, '${MANAGER}', ${text(row.updatedAt)});`,
  );
}

for (const row of data.smsReports) {
  lines.push(
    `insert into public.sms_reports (id, reference, body, keyword, location_text, zone_id, asset_id, latitude, longitude, sender_hash, sender_last3, received_at, status, fault_id, review_notes, created_by, updated_at) values (${text(row.id)}, ${text(row.reference)}, ${text(row.body)}, ${text(row.keyword)}, ${text(row.locationText)}, ${text(row.zoneId)}, ${text(row.assetId)}, ${num(row.latitude)}, ${num(row.longitude)}, ${text(row.senderHash)}, ${text(row.senderLast3)}, ${text(row.receivedAt)}, ${text(row.status)}, ${text(row.faultId)}, ${text(row.reviewNotes)}, '${MANAGER}', ${text(row.updatedAt)});`,
  );
}

for (const row of data.payments) {
  lines.push(
    `insert into public.payments (id, asset_id, zone_id, mpesa_code, amount_kes, paid_on, purpose, notes, created_by, updated_at) values (${text(row.id)}, ${text(row.assetId)}, ${text(row.zoneId)}, ${text(row.mpesaCode)}, ${num(row.amountKes)}, ${text(row.paidOn)}, ${text(row.purpose)}, ${text(row.notes)}, '${MANAGER}', ${text(row.updatedAt)});`,
  );
}

lines.push('commit;');
lines.push('');
writeFileSync(new URL('../supabase/seed.sql', import.meta.url), `${lines.join('\n')}\n`);
console.log(`Wrote supabase/seed.sql (${data.assets.length} assets, ${data.faults.length} faults, ${data.productionLogs.length} readings).`);
