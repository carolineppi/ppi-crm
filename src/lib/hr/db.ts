import { SupabaseClient } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * Returns a Supabase client for HR API routes.
 * Uses Service Role key when configured (e.g. Vercel prod) and falls back
 * to the authenticated user-scoped SSR client so RLS policies work seamlessly locally.
 */
export function getHrDbClient(ctx: { ssr: SupabaseClient }): SupabaseClient {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return createServerSupabaseClient();
  }
  return ctx.ssr;
}
