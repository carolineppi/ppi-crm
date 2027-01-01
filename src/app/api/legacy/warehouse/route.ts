import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { parseWarehouseMetaFromRow } from '@/lib/warehouse/poLifecycle';

export async function GET(request: NextRequest) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
    'accounting',
    'warehouse',
    'install_coordinator',
    'hr',
    'online',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServerSupabaseClient();
    const stage = (request.nextUrl.searchParams.get('stage') || 'expected').toLowerCase();
    const search = (request.nextUrl.searchParams.get('search') || '').trim().toLowerCase();

    const { data, error } = await supabase
      .from('job_purchase_orders')
      .select(
        '*, job:jobs(id, job_number, project_name, client_company, project_manager)'
      )
      .order('created_at', { ascending: false })
      .limit(300);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const { data: usersData } = await supabase
      .from('user_profiles')
      .select('full_name, email')
      .eq('is_active', true);

    const emailMap: Record<string, string> = {};
    (usersData || []).forEach((u: any) => {
      if (u.full_name && u.email) {
        emailMap[String(u.full_name).trim().toLowerCase()] = u.email;
      }
    });

    const normalized = (data || []).map((po: any) => {
      const jobObj = Array.isArray(po.job) ? po.job[0] : po.job;
      const pmName = jobObj?.project_manager || po.created_by || '';
      const pmEmail = pmName ? emailMap[String(pmName).trim().toLowerCase()] || '' : '';
      const { meta } = parseWarehouseMetaFromRow(po);
      const isReturned =
        po.warehouse_stage === 'returned' || Boolean(po.return_date) || meta.stage === 'returned';
      const isDispatched =
        !isReturned &&
        (po.warehouse_stage === 'dispatched' ||
          String(po.material_dispatched || '').toLowerCase() === 'yes' ||
          Boolean(po.dispatch_date) ||
          meta.stage === 'dispatched');
      const isReceived =
        !isReturned &&
        !isDispatched &&
        (po.warehouse_stage === 'received' ||
          po.status === 'received' ||
          Boolean(po.date_received) ||
          meta.stage === 'received');

      let bucket: 'expected' | 'received' | 'dispatched' | 'returned' = 'expected';
      if (isReturned) bucket = 'returned';
      else if (isDispatched) bucket = 'dispatched';
      else if (isReceived) bucket = 'received';

      return {
        ...po,
        job: jobObj || null,
        pm_email: pmEmail,
        wh_meta: meta,
        bucket,
      };
    });

    const filtered = normalized.filter((po: any) => {
      if (po.bucket !== stage) return false;
      if (search) {
        const hay = [
          po.po_number,
          po.vendor,
          po.job?.job_number,
          po.job?.project_name,
          po.job?.client_company,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    return NextResponse.json({ items: filtered });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load warehouse material' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'warehouse',
    'pm',
    'install_coordinator',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const poId = String(body.poId || '').trim();
    if (!poId) {
      return NextResponse.json({ error: 'poId is required' }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from('job_purchase_orders')
      .select('warehouse_metadata, status, warehouse_stage')
      .eq('id', poId)
      .single();

    const prevMeta =
      existing?.warehouse_metadata && typeof existing.warehouse_metadata === 'object'
        ? existing.warehouse_metadata
        : {};

    const nextMeta: Record<string, any> = {
      ...prevMeta,
      ...(body.piecesReceived !== undefined ? { piecesReceived: body.piecesReceived } : {}),
      ...(body.receivingNotes !== undefined ? { receivingNotes: body.receivingNotes } : {}),
      ...(body.dispatchNotes !== undefined ? { dispatchNotes: body.dispatchNotes } : {}),
      ...(body.returnReason !== undefined ? { returnReason: body.returnReason } : {}),
      ...(body.dateReceived !== undefined ? { dateReceived: body.dateReceived } : {}),
      ...(body.dispatchDate !== undefined ? { dispatchDate: body.dispatchDate } : {}),
      ...(body.returnDate !== undefined ? { returnDate: body.returnDate } : {}),
      ...(Array.isArray(body.returnPhotos) ? { returnPhotos: body.returnPhotos } : {}),
      ...(Array.isArray(body.receivedPhotos) ? { receivedPhotos: body.receivedPhotos } : {}),
      ...(Array.isArray(body.dispatchPhotos) ? { dispatchPhotos: body.dispatchPhotos } : {}),
    };

    const updates: Record<string, any> = {
      warehouse_metadata: nextMeta,
      updated_at: new Date().toISOString(),
    };

    if (body.problemsWithMaterial !== undefined) {
      updates.problems_with_material = body.problemsWithMaterial || null;
    }
    if (body.dateReceived !== undefined) {
      updates.date_received = body.dateReceived || null;
      if (body.dateReceived) updates.actual_delivery_date = body.dateReceived;
    }
    if (body.dispatchDate !== undefined) {
      updates.dispatch_date = body.dispatchDate || null;
    }
    if (body.returnDate !== undefined) {
      updates.return_date = body.returnDate || null;
    }
    if (body.materialDispatched !== undefined) {
      updates.material_dispatched = body.materialDispatched || null;
      if (String(body.materialDispatched).toLowerCase() === 'yes') {
        updates.warehouse_stage = 'dispatched';
        nextMeta.stage = 'dispatched';
      }
    }
    if (body.materialStatus !== undefined) {
      const ms = String(body.materialStatus);
      if (ms === 'Fully Received') {
        updates.status = 'received';
        if (updates.warehouse_stage !== 'dispatched' && !body.returnDate) {
          updates.warehouse_stage = 'received';
          nextMeta.stage = 'received';
        }
      } else if (ms === 'Partially Received') {
        updates.status = 'partial';
      } else if (ms === 'Returned') {
        updates.warehouse_stage = 'returned';
        nextMeta.stage = 'returned';
      } else {
        updates.status = 'ordered';
      }
    }
    if (body.returnDate) {
      updates.warehouse_stage = 'returned';
      nextMeta.stage = 'returned';
    }

    const { data, error } = await supabase
      .from('job_purchase_orders')
      .update(updates)
      .eq('id', poId)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ item: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update warehouse material' },
      { status: 500 }
    );
  }
}
