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
});
