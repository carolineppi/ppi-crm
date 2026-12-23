import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';
import { getDefaultToolsForRoles } from '@/lib/hr/auth';

export async function GET() {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const { data, error } = await supabase
    .from('user_profiles')
    .select('id, email, full_name, primary_role, roles, is_active')
    .order('full_name', { ascending: true });

  if (error) {
    return NextResponse.json({ status: 'error', users: [], error: error.message }, { status: 500 });
  }

  const users = (data || []).map((u: any) => {
    const roles: string[] = Array.isArray(u.roles) && u.roles.length > 0
      ? u.roles
      : u.primary_role
        ? [u.primary_role]
        : ['hr'];
    const role = roles.includes('admin')
      ? 'admin'
      : roles.includes('hr')
        ? 'hr'
        : roles.includes('accounting')
          ? 'accounting'
          : roles.includes('installer')
            ? 'installer'
            : u.primary_role || 'hr';
    const isAdmin = roles.includes('admin');
    return {
      id: u.id,
      name: u.full_name || u.email || 'User',
      email: u.email || '',
      role,
      roleTitle: roles.join(', ').toUpperCase(),
      avatarColor: isAdmin ? 'bg-[#142543] text-white' : 'bg-[#b84d94] text-white',
      avatarIcon: isAdmin ? '🛡️' : '👤',
      description: '',
      canManageUsers: isAdmin,
      allowedTools: getDefaultToolsForRoles(roles),
      is_active: u.is_active !== false,
    };
  });

  return NextResponse.json({ status: 'success', users });
}
