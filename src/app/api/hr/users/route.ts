import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET() {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const { data, error } = await supabase
    .from('user_profiles')
    .select('id, email, full_name, role, is_active')
    .order('full_name', { ascending: true });

  if (error) {
    return NextResponse.json({ status: 'error', users: [], error: error.message }, { status: 500 });
  }

  const users = (data || []).map((u: any) => ({
    id: u.id,
    name: u.full_name || u.email || 'User',
    email: u.email || '',
    role: u.role || 'hr',
    roleTitle: String(u.role || 'HR').toUpperCase(),
    avatarColor: u.role === 'admin' ? '#142543' : '#b84d94',
    avatarIcon: u.role === 'admin' ? '🛡️' : '👩‍💼',
    description: '',
    canManageUsers: u.role === 'admin',
    allowedTools: [],
  }));

  return NextResponse.json({ status: 'success', users });
}
