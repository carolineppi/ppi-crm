import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function GET() {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const { data, error } = await supabase
    .from('hr_trades')
    .select('id, name, description, created_at')
    .order('name', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ trades: data || [] });
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const name = String(body.name || '').trim();
  const description = body.description ? String(body.description).trim() : null;

  if (!name) {
    return NextResponse.json({ error: 'Trade name is required' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('hr_trades')
    .insert({ name, description })
    .select('id, name, description, created_at')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ trade: data }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const id = String(body.id || '').trim();
  const name = String(body.name || '').trim();
  const description = body.description !== undefined ? String(body.description || '').trim() : undefined;

  if (!id || !name) {
    return NextResponse.json({ error: 'id and name are required' }, { status: 400 });
  }

  const updates: Record<string, any> = { name };
  if (description !== undefined) updates.description = description;

  const { data, error } = await supabase
    .from('hr_trades')
    .update(updates)
    .eq('id', id)
    .select('id, name, description, created_at')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ trade: data });
}

export async function DELETE(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'id query param is required' }, { status: 400 });
  }

  const { error } = await supabase.from('hr_trades').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
