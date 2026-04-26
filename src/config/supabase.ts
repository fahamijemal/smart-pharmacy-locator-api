import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';

// ─── Anon Client (respects RLS) ───────────────────────────────────────────────
// Use for operations that should respect Row Level Security
export const supabaseAnon: SupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_ANON_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// ─── Service Role Client (bypasses RLS) ──────────────────────────────────────
// Use ONLY for server-side admin operations; NEVER expose to clients
export const supabaseAdmin: SupabaseClient = createClient(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// Default export is the service role client for backend use
export const supabase = supabaseAdmin;
