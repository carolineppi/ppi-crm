import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const supabase = createBrowserSupabaseClient();

export function createServerClient() {
  return createServerSupabaseClient();
}
