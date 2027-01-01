import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import {
  DEFAULT_AIRTABLE_BASES,
  getAirtableToken,
  runAirtableSync,
  SYNC_TABLE_ORDER,
} from '@/lib/airtable/syncEngine';

export async function GET() {
  const { errorResponse } = await requireApiAuth(['admin']);
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServerSupabaseClient();
    const { data: runs } = await supabase
      .from('airtable_sync_runs')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(20);

    return NextResponse.json({
      hasToken: Boolean(getAirtableToken()),
      bases: DEFAULT_AIRTABLE_BASES,
      availableTables: SYNC_TABLE_ORDER,
      runs: runs || [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load Airtable sync status' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['admin']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => ({}));
    const mode =
      body.mode === 'full' || body.mode === 'dry_run' ? body.mode : 'incremental';
    const sinceHours = Number(body.sinceHours) > 0 ? Number(body.sinceHours) : 36;
    const tables = Array.isArray(body.tables) && body.tables.length > 0 ? body.tables : undefined;

    const result = await runAirtableSync({
      mode,
      sinceHours,
      tables,
      triggeredBy: ctx.profile.full_name || ctx.profile.email || 'admin',
    });

    if (result.status === 'failed' && result.error) {
      return NextResponse.json(result, { status: 400 });
    }
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Airtable sync failed' },
      { status: 500 }
    );
  }
}
