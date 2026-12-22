import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

const url = process.env.SUPABASE_URL || process.env.API_URL || '';
const anonKey = process.env.SUPABASE_ANON_KEY || process.env.ANON_KEY || '';

if (process.env.CI && (!url || !anonKey)) {
  throw new Error('RLS tests need SUPABASE_URL and SUPABASE_ANON_KEY. Start local Supabase first.');
}

const live = Boolean(url && anonKey);

describe.skipIf(!live)('row level security', () => {
  it('gives an anonymous request none of the sample faults', async () => {
    const anon = createClient(url, anonKey, { auth: { persistSession: false } });
    const { data, error } = await anon.from('faults').select('id').eq('id', 'fault-burst-kanamkemer');
    const ids = (data ?? []).map((row) => row.id);
    expect(ids).not.toContain('fault-burst-kanamkemer');
    if (!error) expect(data ?? []).toEqual([]);
  });

  it('stops field staff editing a fault they did not create', async () => {
    const owner = createClient(url, anonKey, { auth: { persistSession: false } });
    const other = createClient(url, anonKey, { auth: { persistSession: false } });
    const ownerSignIn = await owner.auth.signInWithPassword({ email: 'field2@sample.invalid', password: 'sample-password' });
    const otherSignIn = await other.auth.signInWithPassword({ email: 'field1@sample.invalid', password: 'sample-password' });
    expect(ownerSignIn.error).toBeNull();
    expect(otherSignIn.error).toBeNull();

    const id = `fault-rls-${Date.now()}`;
    const inserted = await owner.from('faults').insert({
      id,
      kind: 'leak',
      description: 'Sample leak for the row-level check',
      priority: 'low',
      status: 'open',
      latitude: 3.12,
      longitude: 35.6,
      reported_at: '2026-12-15T08:00:00.000Z',
      updated_at: '2026-12-15T08:00:00.000Z',
    }).select('id');
    expect(inserted.error).toBeNull();
    expect(inserted.data?.length).toBe(1);

    const edited = await other.from('faults').update({ description: 'Changed by someone else' }).eq('id', id).select('id');
    expect(edited.data ?? []).toEqual([]);

    const reread = await owner.from('faults').select('description').eq('id', id).single();
    expect(reread.data?.description).toBe('Sample leak for the row-level check');
  });

  it('lets field staff add and update a pump status record', async () => {
    const field = createClient(url, anonKey, { auth: { persistSession: false } });
    const signedIn = await field.auth.signInWithPassword({ email: 'field1@sample.invalid', password: 'sample-password' });
    expect(signedIn.error).toBeNull();
    const id = `pump-status-rls-${Date.now()}`;
    const inserted = await field.from('pump_statuses').insert({
      id,
      asset_id: 'pump-central',
      status: 'low_power',
      panel_notes: 'Sample RLS check',
      status_since: '2026-12-22T08:00:00.000Z',
      source: 'manual',
      updated_at: '2026-12-22T08:00:00.000Z',
    }).select('id');
    expect(inserted.error).toBeNull();
    const edited = await field.from('pump_statuses').update({ status: 'running', updated_at: '2026-12-22T09:00:00.000Z' }).eq('id', id).select('status');
    expect(edited.error).toBeNull();
    expect(edited.data?.[0]?.status).toBe('running');
  });

  it('lets field staff log a payment and stops them reviewing SMS reports', async () => {
    const field = createClient(url, anonKey, { auth: { persistSession: false } });
    const signedIn = await field.auth.signInWithPassword({ email: 'field2@sample.invalid', password: 'sample-password' });
    expect(signedIn.error).toBeNull();
    const payId = `pay-rls-${Date.now()}`;
    const code = `RLS${String(Date.now()).slice(-7)}`.slice(0, 10).toUpperCase();
    const inserted = await field.from('payments').insert({
      id: payId,
      asset_id: 'kiosk-central',
      zone_id: 'zone-central',
      mpesa_code: code.padEnd(10, '0'),
      amount_kes: 50,
      paid_on: '2026-12-22',
      purpose: 'water_sales',
      notes: 'Sample RLS payment',
      updated_at: '2026-12-22T08:00:00.000Z',
    }).select('id');
    expect(inserted.error).toBeNull();

    const sms = await field.from('sms_reports').update({ status: 'rejected' }).eq('id', 'sms-sample-napetet').select('id');
    expect(sms.data ?? []).toEqual([]);
  });

  it('lets a manager review a sample SMS report', async () => {
    const manager = createClient(url, anonKey, { auth: { persistSession: false } });
    const signedIn = await manager.auth.signInWithPassword({ email: 'manager@sample.invalid', password: 'sample-password' });
    expect(signedIn.error).toBeNull();
    const visible = await manager.from('sms_reports').select('id, sender_last3, sender_hash').eq('id', 'sms-sample-napetet').single();
    expect(visible.error).toBeNull();
    expect(visible.data?.sender_last3).toBe('111');
    expect(String(visible.data?.sender_hash ?? '')).not.toMatch(/2547/);
  });
});
