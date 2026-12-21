import { NextResponse } from 'next/server';
import { getCurrentUserContext } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET() {
  const ctx = await getCurrentUserContext({ ignoreViewAs: true });
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from('user_profiles')
      .select('id, full_name, email, primary_role')
      .eq('is_active', true)
      .order('full_name', { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const users = (data || []).map((u: any) => ({
      id: u.id,
      fullName: u.full_name || u.email,
      email: u.email,
      primaryRole: u.primary_role,
    }));

    return NextResponse.json({ users });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load chat users' },
      { status: 500 }
    );
  }
}
