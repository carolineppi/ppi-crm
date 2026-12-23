import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { syncUserProfileToHrWorker } from '@/lib/hr/syncWorkerProfile';

export async function GET() {
  const { ctx, errorResponse } = await requireApiAuth(['admin']);
  if (errorResponse || !ctx) return errorResponse!;

  const [usersRes, installersRes] = await Promise.all([
    ctx.ssr.from('user_profiles').select('*').order('full_name', { ascending: true }),
    ctx.ssr.from('installers').select('id, name, company_name').order('name', { ascending: true }),
  ]);

  if (usersRes.error) {
    return NextResponse.json({ error: usersRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    users: usersRes.data || [],
    installers: installersRes.data || [],
  });
}

export async function POST(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['admin']);
  if (errorResponse || !ctx) return errorResponse!;

  const body = await request.json();
  const email = String(body.email || '').trim().toLowerCase();
  const fullName = String(body.fullName || '').trim();
  const roles = Array.isArray(body.roles) && body.roles.length > 0 ? body.roles : ['estimator'];
  const primaryRole = body.primaryRole || roles[0];

  if (!email || !fullName) {
    return NextResponse.json({ error: 'email and fullName are required' }, { status: 400 });
  }

  // Optional: create Supabase Auth user with password (great for Field Installers without Google)
  let authUserId: string | null = null;
  if (body.password && String(body.password).length >= 6) {
    const service = createServerSupabaseClient();
    const { data: createdAuth, error: authErr } = await service.auth.admin.createUser({
      email,
      password: String(body.password),
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (authErr && !authErr.message.toLowerCase().includes('already')) {
      return NextResponse.json({ error: authErr.message }, { status: 400 });
    }
    authUserId = createdAuth?.user?.id || null;
  }

  const { data, error } = await ctx.ssr
    .from('user_profiles')
    .upsert(
      {
        email,
        full_name: fullName,
        primary_role: primaryRole,
        roles,
        allowed_pages: Array.isArray(body.allowedPages) ? body.allowedPages : null,
        installer_id: body.installerId || null,
        is_active: body.isActive !== undefined ? Boolean(body.isActive) : true,
        ...(authUserId ? { auth_user_id: authUserId } : {}),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'email' }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await syncUserProfileToHrWorker(createServerSupabaseClient(), data);

  return NextResponse.json({ user: data });
}

export async function PATCH(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['admin']);
  if (errorResponse || !ctx) return errorResponse!;

  const body = await request.json();
  if (!body.id) {
    return NextResponse.json({ error: 'id is required' }, { status: 400 });
  }

  const updates: Record<string, any> = { updated_at: new Date().toISOString() };
  if (body.fullName !== undefined) updates.full_name = String(body.fullName).trim();
  if (Array.isArray(body.roles) && body.roles.length > 0) {
    updates.roles = body.roles;
    updates.primary_role = body.primaryRole || body.roles[0];
  } else if (body.primaryRole !== undefined) {
    updates.primary_role = body.primaryRole;
  }
  if (body.allowedPages !== undefined) updates.allowed_pages = body.allowedPages;
  if (body.installerId !== undefined) updates.installer_id = body.installerId || null;
  if (body.isActive !== undefined) updates.is_active = Boolean(body.isActive);

  if (body.password !== undefined && body.password !== '') {
    const newPassword = String(body.password);
    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    const service = createServerSupabaseClient();
    const { data: profile, error: profErr } = await service
      .from('user_profiles')
      .select('id, email, full_name, auth_user_id')
      .eq('id', body.id)
      .single();

    if (profErr || !profile) {
      return NextResponse.json({ error: 'User profile not found.' }, { status: 404 });
    }

    if (profile.auth_user_id) {
      const { error: updAuthErr } = await service.auth.admin.updateUserById(
        profile.auth_user_id,
        { password: newPassword, email_confirm: true }
      );
      if (updAuthErr) {
        return NextResponse.json({ error: updAuthErr.message }, { status: 400 });
      }
    } else {
      const { data: createdAuth, error: createAuthErr } = await service.auth.admin.createUser({
        email: profile.email,
        password: newPassword,
        email_confirm: true,
        user_metadata: { full_name: profile.full_name },
      });

      if (createdAuth?.user?.id) {
        updates.auth_user_id = createdAuth.user.id;
      } else if (createAuthErr && createAuthErr.message.toLowerCase().includes('already')) {
        const { data: listRes, error: listErr } = await service.auth.admin.listUsers({
          page: 1,
          perPage: 1000,
        });
        if (listErr) {
          return NextResponse.json({ error: listErr.message }, { status: 500 });
        }
        const existingAuth = (listRes?.users || []).find(
          (u) => (u.email || '').toLowerCase() === (profile.email || '').toLowerCase()
        );
        if (!existingAuth) {
          return NextResponse.json(
            { error: 'Auth account already exists but could not be located.' },
            { status: 400 }
          );
        }
        const { error: updAuthErr } = await service.auth.admin.updateUserById(
          existingAuth.id,
          { password: newPassword, email_confirm: true }
        );
        if (updAuthErr) {
          return NextResponse.json({ error: updAuthErr.message }, { status: 400 });
        }
        updates.auth_user_id = existingAuth.id;
      } else if (createAuthErr) {
        return NextResponse.json({ error: createAuthErr.message }, { status: 400 });
      }
    }
  }

  const { data, error } = await ctx.ssr
    .from('user_profiles')
    .update(updates)
    .eq('id', body.id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (
    body.fullName !== undefined ||
    body.isActive !== undefined ||
    body.installerId !== undefined
  ) {
    await syncUserProfileToHrWorker(createServerSupabaseClient(), data);
  }

  return NextResponse.json({ user: data });
}
