import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RemoteRow, SyncRemote } from './remote';

export function createSupabaseClient(url: string, anonKey: string): SupabaseClient {
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    },
  });
}

export function createSupabaseRemote(client: SupabaseClient): SyncRemote {
  return {
    async getUserId() {
      const { data, error } = await client.auth.getUser();
      if (error || !data.user) throw new Error(error?.message ?? 'Sign in required');
      return data.user.id;
    },
    async fetchChanges(table, since) {
      let query = client.from(table).select('*').order('updated_at', { ascending: true });
      if (since) query = query.gt('updated_at', since);
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return (data ?? []) as RemoteRow[];
    },
    async fetchOne(table, id) {
      const { data, error } = await client.from(table).select('*').eq('id', id).maybeSingle();
      if (error) throw new Error(error.message);
      return (data as RemoteRow | null) ?? null;
    },
    async upsert(table, row) {
      const { error } = await client.from(table).upsert(row);
      if (error) throw new Error(error.message);
    },
    async uploadPhoto(path, bytes) {
      const { error } = await client.storage.from('fault-photos').upload(path, bytes, {
        contentType: 'image/jpeg',
        upsert: true,
      });
      if (error) throw new Error(error.message);
    },
    async downloadPhoto(path) {
      const { data, error } = await client.storage.from('fault-photos').download(path);
      if (error || !data) return null;
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}
