import { describe, expect, it } from 'vitest';
import { readSupabaseConfig } from './config';

describe('readSupabaseConfig', () => {
  it('stays offline when either value is missing', () => {
    expect(readSupabaseConfig({})).toBeNull();
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: 'https://example.supabase.co' })).toBeNull();
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: '  ', VITE_SUPABASE_ANON_KEY: 'anon' })).toBeNull();
  });

  it('returns both values when they are set', () => {
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: ' https://example.supabase.co ', VITE_SUPABASE_ANON_KEY: ' anon ' })).toEqual({
      url: 'https://example.supabase.co',
      anonKey: 'anon',
    });
  });
});
