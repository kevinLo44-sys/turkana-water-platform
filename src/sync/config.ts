export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function readSupabaseConfig(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): SupabaseConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim() ?? '';
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
  if (!url || !anonKey) return null;
  return { url, anonKey };
}
