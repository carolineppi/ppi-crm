import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getPmInitials } from '@/lib/jobs/createJobFromBid';

export async function POST(request: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth([
    'admin',
    'calendar_manager',
    'estimator',
    'pm',
    'accounting',
    'warehouse',
    'install_coordinator',
    'installer',
    'hr',
    'online',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const supabase = createServerSupabaseClient();
    const body = await request.json();
    const type = String(body?.type || '').trim();

    if (type === 'won_job' || type === 'black_box_job') {
      const isBlackBox = type === 'black_box_job';
      const projectName = String(body.projectName || '').trim();
      if (!projectName) {
        return NextResponse.json({ error: 'Job Name is required' }, { status: 400 });
      }

      const yr = String(new Date().getFullYear()).slice(-2);
      const initials = getPmInitials(body.estimatorName || body.projectManager || ctx.profile.full_name);
      const { count } = await supabase
        .from('jobs')
        .select('id', { count: 'exact', head: true });
      const seq = String((count || 0) + 1001).slice(-4);
      const jobNumber = body.jobNumber
        ? String(body.jobNumber).trim()
        : `${yr}-${seq}${initials}`;

      const payload: Record<string, any> = {
        job_number: jobNumber,
        project_name: projectName,
        customer_id: body.customerId || null,
        client_company: body.customerName ? String(body.customerName).trim() : null,
        estimator_name: body.estimatorName ? String(body.estimatorName).trim() : null,
        project_manager: body.projectManager ? String(body.projectManager).trim() : null,
        quote_amount: Number(body.contractAmount) || 0,
        poc_first_name: body.pocFirstName ? String(body.pocFirstName).trim() : null,
        poc_last_name: body.pocLastName ? String(body.pocLastName).trim() : null,
        poc_title: body.pocTitle ? String(body.pocTitle).trim() : null,
        poc_mailing_address: body.pocMailingAddress ? String(body.pocMailingAddress).trim() : null,
        client_name: [body.pocFirstName, body.pocLastName].filter(Boolean).join(' ').trim() || body.contactInfo || null,
        client_email: body.pocEmail ? String(body.pocEmail).trim() : null,
        client_phone: body.pocPhone ? String(body.pocPhone).trim() : null,
        address_street: body.street ? String(body.street).trim() : null,
        address_city: body.city ? String(body.city).trim() : null,
        address_state: body.state ? String(body.state).trim() : null,
        address_zip: body.zip ? String(body.zip).trim() : null,
        scope_of_work: body.sections ? String(body.sections).trim() : null,
        is_certified: Boolean(body.isCertified),
        is_bond: Boolean(body.isBond),
        is_union: Boolean(body.isUnion),
        ccip_ocip: body.ccipOcip ? String(body.ccipOcip).trim() : null,
        tax_status: body.taxStatus ? String(body.taxStatus).trim() : null,
        billing_system: body.billingSystem ? String(body.billingSystem).trim() : null,
        carpenter_hourly_rate: body.carpenterHourlyRate ? Number(body.carpenterHourlyRate) : null,
        labor_hourly_rate: body.laborHourlyRate ? Number(body.laborHourlyRate) : null,
        customer_job_number: body.customerJobNumber ? String(body.customerJobNumber).trim() : null,
        bill_to_name: body.billToName ? String(body.billToName).trim() : null,
        estimator_notes: body.notes ? String(body.notes).trim() : null,
        notes: body.notes ? String(body.notes).trim() : null,
        contract_url: body.contractUrl || null,
        contract_filename: body.contractFilename || null,
        job_detail_sheet_url: body.detailSheetUrl || null,
        job_detail_sheet_filename: body.detailSheetFilename || null,
        miscellaneous_attachments: Array.isArray(body.attachments) ? body.attachments : [],
        historical_estimated_cost: body.costs ? Number(body.costs) : null,
        contract_status: isBlackBox ? 'Black Box' : (body.contractStatus ? String(body.contractStatus).trim() : 'Contract Received'),
        status: 'active',
        is_black_box: isBlackBox,
        authorized_by: body.authorizedBy ? String(body.authorizedBy).trim() : null,
        source: 'IR',
        won_confirmed_by: ctx.profile.full_name || ctx.profile.email,
        won_confirmed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await supabase
        .from('jobs')
        .insert(payload)
        .select('id, job_number, project_name')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ job: data });
    }

    if (type === 'add_line_item') {
      const jobId = String(body.jobId || '').trim();
      const scopeItem = String(body.scopeItem || '').trim();
      if (!jobId || !scopeItem) {
        return NextResponse.json({ error: 'Job and Scope Item are required' }, { status: 400 });
      }

      const { data: jobRow, error: jobErr } = await supabase
        .from('jobs')
        .select('id, scope_items')
        .eq('id', jobId)
        .single();
      if (jobErr || !jobRow) {
        return NextResponse.json({ error: 'Job not found' }, { status: 404 });
      }

      const materialCost = Number(body.materialCost) || 0;
      const freightCost = Number(body.freightCost) || 0;
      const taxCost = Number(body.taxCost) || 0;
      const laborCost = Number(body.laborCost) || 0;
      const sellPrice = Number(body.sellPrice) || 0;
      const section = String(body.section || '').trim();
      const supplier = String(body.supplier || '').trim();

      const existingScopeItems = Array.isArray(jobRow.scope_items) ? jobRow.scope_items : [];
      const newItem = {
        id: `li-${Date.now()}`,
        scope_item: scopeItem,
        section,
        supplier,
        material_cost: materialCost,
        freight_cost: freightCost,
        tax_cost: taxCost,
        labor_cost: laborCost,
        sell_price: sellPrice,
      };
      const updatedScopeItems = [...existingScopeItems, newItem];

      const { error: updErr } = await supabase
        .from('jobs')
        .update({ scope_items: updatedScopeItems, updated_at: new Date().toISOString() })
        .eq('id', jobId);
      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

      await supabase.from('job_sov_items').insert({
        job_id: jobId,
        item_number: String(updatedScopeItems.length),
        description: section ? `${scopeItem} - ${section}` : scopeItem,
        scheduled_value: sellPrice,
        scope_item: scopeItem,
        section: section || null,
        supplier: supplier || null,
        material_cost: materialCost,
        freight_cost: freightCost,
        tax_cost: taxCost,
        labor_cost: laborCost,
        sell_price: sellPrice,
        source: 'legacy_form',
        sort_order: updatedScopeItems.length,
      });

      return NextResponse.json({ item: newItem });
    }

    return NextResponse.json({ error: 'Unsupported legacy form type' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Submission failed' },
      { status: 500 }
    );
  }
}
