import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { generatePoNumber, generatePoNumberWithOrderType } from '@/lib/jobs/poNumber';

function normalizePoItems(rawItems: any[]): any[] {
  return rawItems.map((it: any) => ({
    ...it,
    description: String(it?.description ?? '').trim(),
    quantity: Number(it?.quantity) || 0,
    unitCost: Number(it?.unitCost ?? it?.unitPrice) || 0,
  }));
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth([
    'admin',
    'pm',
    'accounting',
    'warehouse',
    'install_coordinator',
    'estimator',
  ]);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from('job_purchase_orders')
      .select('*')
      .eq('job_id', id)
      .order('created_at', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ purchaseOrders: data || [] });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load purchase orders' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth(['admin', 'pm']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();
    const body = await request.json();

    const items = normalizePoItems(Array.isArray(body.items) ? body.items : []);
    const taxAmount = Number(body.taxAmount) || 0;
    const freightAmount = Number(body.freightAmount) || 0;
    const otherAdjustmentAmount = Number(body.otherAdjustmentAmount) || 0;

    const itemsSubtotal = items.reduce(
      (sum: number, it: any) => sum + (Number(it.unitCost) || 0) * (Number(it.quantity) || 0),
      0
    );
    const computedTotal =
      body.totalCost !== undefined && body.totalCost !== null && body.totalCost !== ''
        ? Number(body.totalCost) || 0
        : itemsSubtotal + taxAmount + freightAmount + otherAdjustmentAmount;

    const vendorName = String(body.vendor || 'Supplier').trim();
    let poNumberVal = body.poNumber ? String(body.poNumber).trim() : '';
    if (!poNumberVal) {
      const [{ data: jobRow }, { data: existingPos }] = await Promise.all([
        supabase.from('jobs').select('job_number').eq('id', id).maybeSingle(),
        supabase.from('job_purchase_orders').select('po_number').eq('job_id', id),
      ]);
      const existingPoNumbers = (existingPos || []).map((p: any) => p.po_number);
      poNumberVal = body.orderType
        ? generatePoNumberWithOrderType(jobRow?.job_number, vendorName, body.orderType, existingPoNumbers)
        : generatePoNumber(jobRow?.job_number, vendorName, existingPoNumbers);
    }

    const payload = {
      job_id: id,
      supplier_id: body.supplierId || null,
      po_number: poNumberVal,
      vendor: vendorName,
      status: body.status || 'draft',
      order_date: body.orderDate || null,
      expected_delivery_date: body.expectedDeliveryDate || null,
      actual_delivery_date: body.actualDeliveryDate || null,
      tracking_number: body.trackingNumber ? String(body.trackingNumber).trim() : null,
      items,
      total_cost: Math.round(computedTotal * 100) / 100,
      notes: body.notes ? String(body.notes).trim() : null,
      created_by: body.createdBy || null,
      order_type: body.orderType ? String(body.orderType).trim() : null,
      change_order_id: body.changeOrderId || null,
      shipping_destination: body.shippingDestination ? String(body.shippingDestination).trim() : null,
      shipping_address: body.shippingAddress ? String(body.shippingAddress).trim() : null,
      job_location_details: body.jobLocationDetails ? String(body.jobLocationDetails).trim() : null,
      call_ahead_contact: body.callAheadContact ? String(body.callAheadContact).trim() : null,
      tax_amount: Math.round(taxAmount * 100) / 100,
      freight_amount: Math.round(freightAmount * 100) / 100,
      other_adjustment_amount: Math.round(otherAdjustmentAmount * 100) / 100,
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      submission_source: body.submissionSource === 'legacy_form' ? 'legacy_form' : 'crm',
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('job_purchase_orders')
      .insert(payload)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ purchaseOrder: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create purchase order' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth(['admin', 'pm']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    if (!body.poId) {
      return NextResponse.json({ error: 'poId is required' }, { status: 400 });
    }

    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body.poNumber !== undefined) updates.po_number = String(body.poNumber).trim();
    if (body.vendor !== undefined) updates.vendor = String(body.vendor).trim();
    if (body.supplierId !== undefined) updates.supplier_id = body.supplierId || null;
    if (body.status !== undefined) updates.status = body.status;
    if (body.orderDate !== undefined) updates.order_date = body.orderDate || null;
    if (body.expectedDeliveryDate !== undefined) {
      updates.expected_delivery_date = body.expectedDeliveryDate || null;
    }
    if (body.actualDeliveryDate !== undefined) {
      updates.actual_delivery_date = body.actualDeliveryDate || null;
    }
    if (body.trackingNumber !== undefined) {
      updates.tracking_number = body.trackingNumber ? String(body.trackingNumber).trim() : null;
    }
    if (body.notes !== undefined) updates.notes = body.notes ? String(body.notes).trim() : null;
    if (body.orderType !== undefined) updates.order_type = body.orderType ? String(body.orderType).trim() : null;
    if (body.changeOrderId !== undefined) updates.change_order_id = body.changeOrderId || null;
    if (body.shippingDestination !== undefined) {
      updates.shipping_destination = body.shippingDestination ? String(body.shippingDestination).trim() : null;
    }
    if (body.shippingAddress !== undefined) {
      updates.shipping_address = body.shippingAddress ? String(body.shippingAddress).trim() : null;
    }
    if (body.jobLocationDetails !== undefined) {
      updates.job_location_details = body.jobLocationDetails ? String(body.jobLocationDetails).trim() : null;
    }
    if (body.callAheadContact !== undefined) {
      updates.call_ahead_contact = body.callAheadContact ? String(body.callAheadContact).trim() : null;
    }
    if (body.taxAmount !== undefined) updates.tax_amount = Math.round((Number(body.taxAmount) || 0) * 100) / 100;
    if (body.freightAmount !== undefined) {
      updates.freight_amount = Math.round((Number(body.freightAmount) || 0) * 100) / 100;
    }
    if (body.otherAdjustmentAmount !== undefined) {
      updates.other_adjustment_amount = Math.round((Number(body.otherAdjustmentAmount) || 0) * 100) / 100;
    }
    if (Array.isArray(body.attachments)) updates.attachments = body.attachments;

    const shouldRecomputeTotal =
      body.totalCost === undefined &&
      (Array.isArray(body.items) ||
        body.taxAmount !== undefined ||
        body.freightAmount !== undefined ||
        body.otherAdjustmentAmount !== undefined);

    if (Array.isArray(body.items)) {
      updates.items = normalizePoItems(body.items);
    }

    if (shouldRecomputeTotal) {
      const { data: existingPo } = await supabase
        .from('job_purchase_orders')
        .select('items, tax_amount, freight_amount, other_adjustment_amount')
        .eq('id', body.poId)
        .eq('job_id', id)
        .maybeSingle();

      const finalItems = updates.items ?? (Array.isArray(existingPo?.items) ? existingPo.items : []);
      const finalTax = updates.tax_amount ?? (Number(existingPo?.tax_amount) || 0);
      const finalFreight = updates.freight_amount ?? (Number(existingPo?.freight_amount) || 0);
      const finalOther = updates.other_adjustment_amount ?? (Number(existingPo?.other_adjustment_amount) || 0);
      const itemsSum = finalItems.reduce(
        (s: number, it: any) => s + (Number(it.unitCost) || 0) * (Number(it.quantity) || 0),
        0
      );
      updates.total_cost = Math.round((itemsSum + finalTax + finalFreight + finalOther) * 100) / 100;
    }
    if (body.totalCost !== undefined) {
      updates.total_cost = Number(body.totalCost) || 0;
    }

    const { data, error } = await supabase
      .from('job_purchase_orders')
      .update(updates)
      .eq('id', body.poId)
      .eq('job_id', id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ purchaseOrder: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update purchase order' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireApiAuth(['admin', 'pm']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const poId = request.nextUrl.searchParams.get('poId');
    if (!poId) {
      return NextResponse.json({ error: 'poId is required' }, { status: 400 });
    }
    const supabase = createServerSupabaseClient();
    const { error } = await supabase
      .from('job_purchase_orders')
      .delete()
      .eq('id', poId)
      .eq('job_id', id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete purchase order' },
      { status: 500 }
    );
  }
}
