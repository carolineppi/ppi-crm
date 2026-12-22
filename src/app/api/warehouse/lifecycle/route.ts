import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { encodeWarehouseMeta, parseWarehouseMetaFromRow } from '@/lib/warehouse/poLifecycle';

export async function POST(request: NextRequest) {
  const { errorResponse } = await requireApiAuth(['warehouse', 'pm', 'admin']);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const poId = String(body.poId || '').trim();
    const action = String(body.action || '').trim(); // 'dispatch' | 'return'

    if (!poId) {
      return NextResponse.json({ error: 'poId is required' }, { status: 400 });
    }
    if (action !== 'dispatch' && action !== 'return') {
      return NextResponse.json({ error: 'Invalid action (must be dispatch or return)' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient();
    const { data: po, error: poErr } = await supabase
      .from('job_purchase_orders')
      .select('id, job_id, status, notes, warehouse_metadata')
      .eq('id', poId)
      .single();

    if (poErr || !po) {
      return NextResponse.json({ error: 'Purchase order not found' }, { status: 404 });
    }

    const { meta: existingMeta } = parseWarehouseMetaFromRow(po);
    const nextMeta = { ...existingMeta };

    if (action === 'dispatch') {
      const dispatchDate = String(body.dispatchDate || '').trim();
      if (!dispatchDate) {
        return NextResponse.json({ error: 'Dispatch date is required' }, { status: 400 });
      }
      nextMeta.stage = 'dispatched';
      nextMeta.dispatchDate = dispatchDate;
      nextMeta.dispatchNotes = body.dispatchNotes ? String(body.dispatchNotes).trim() : null;
    } else if (action === 'return') {
      const returnDate = String(body.returnDate || '').trim();
      const returnReason = String(body.returnReason || '').trim();
      if (!returnDate) {
        return NextResponse.json({ error: 'Date returned is required' }, { status: 400 });
      }
      if (!returnReason) {
        return NextResponse.json({ error: 'Reason returned is required' }, { status: 400 });
      }
      nextMeta.stage = 'returned';
      nextMeta.returnDate = returnDate;
      nextMeta.returnReason = returnReason;
      nextMeta.returnPhotos = Array.isArray(body.returnPhotos) ? body.returnPhotos : [];
    }

    const updatedNotes = encodeWarehouseMeta(nextMeta, po.notes);
    const { data: updatedPo, error: updErr } = await supabase
      .from('job_purchase_orders')
      .update({
        notes: updatedNotes,
        warehouse_metadata: nextMeta,
        warehouse_stage: nextMeta.stage || null,
        dispatch_date:
          nextMeta.dispatchDate && /^\d{4}-\d{2}-\d{2}/.test(nextMeta.dispatchDate)
            ? nextMeta.dispatchDate.slice(0, 10)
            : null,
        return_date:
          nextMeta.returnDate && /^\d{4}-\d{2}-\d{2}/.test(nextMeta.returnDate)
            ? nextMeta.returnDate.slice(0, 10)
            : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', poId)
      .select()
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    // Update job's overall warehouse status when material is dispatched
    if (action === 'dispatch' && po.job_id) {
      await supabase
        .from('jobs')
        .update({
          warehouse_status: 'loaded_out',
          material_loaded_at: new Date().toISOString(),
        })
        .eq('id', po.job_id);
    }

    return NextResponse.json({ purchaseOrder: updatedPo, meta: nextMeta });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update PO lifecycle' },
      { status: 500 }
    );
  }
}
