import type { SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

export function setSupabaseClient(next: SupabaseClient | null): void {
  client = next;
}

export function getSupabaseClient(): SupabaseClient | null {
  return client;
}
