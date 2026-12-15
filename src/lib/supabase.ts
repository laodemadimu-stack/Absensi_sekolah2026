import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('YOUR_PROJECT_REF') &&
    !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Memetakan input login seperti "Admin@admin" menjadi "admin@admin.local"
 * agar kompatibel dengan format email Supabase Auth sementara pengguna tetap
 * mengetik "Admin@admin" di antarmuka.
 */
export function mapLoginIdentifierToEmail(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  const lower = trimmed.toLowerCase();
  if (lower === 'admin@admin') {
    return 'admin@admin.local';
  }

  if (lower.includes('@')) {
    const [localPart, domainPart] = lower.split('@');
    if (domainPart && !domainPart.includes('.')) {
      return `${localPart}@${domainPart}.local`;
    }
    return lower;
  }

  return `${lower}@sekolah.local`;
}
