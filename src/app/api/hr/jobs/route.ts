import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';
import {
  fetchAllMasterJobs,
  LIGHTWEIGHT_HR_JOB_COLUMNS,
  mapCrmJobToMasterJob,
} from '@/lib/hr/jobAdapter';

export async function GET(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const certifiedOnly = req.nextUrl.searchParams.get('certifiedOnly') === 'true';
  const activeOnly = req.nextUrl.searchParams.get('activeOnly') === 'true';
  const search = (req.nextUrl.searchParams.get('search') || '').trim().toLowerCase();
  const limitParam = parseInt(req.nextUrl.searchParams.get('limit') || '0', 10);

  // If search is provided, query directly with ilike for fast server-side filtering
  if (search) {
    let q = supabase
      .from('jobs')
      .select(LIGHTWEIGHT_HR_JOB_COLUMNS)
      .or(
        `job_number.ilike.%${search}%,project_name.ilike.%${search}%,address_county.ilike.%${search}%,client_company.ilike.%${search}%`
      )
      .order('is_historical_import', { ascending: true })
      .order('job_number', { ascending: false })
      .limit(limitParam > 0 ? limitParam : 250);

    if (certifiedOnly) q = q.eq('is_certified', true);
    if (activeOnly) q = q.eq('is_historical_import', false);

    const { data, error } = await q;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    const jobs = (data || []).map(mapCrmJobToMasterJob);
    return NextResponse.json({ jobs, total: jobs.length });
  }

  const jobs = await fetchAllMasterJobs(supabase, {
    certifiedOnly,
    activeOnly,
    limit: limitParam > 0 ? limitParam : 50000,
  });

  // Attach compliance profiles in chunked batches (no 500-job cap)
  const complianceMap = new Map<string, any>();
  if (jobs.length > 0 && (certifiedOnly || activeOnly)) {
    const chunkSize = 400;
    const chunks: string[][] = [];
    for (let i = 0; i < jobs.length; i += chunkSize) {
      chunks.push(jobs.slice(i, i + chunkSize).map((j) => j.id));
    }
    const results = await Promise.all(
      chunks.map((ids) =>
        supabase
          .from('hr_job_compliance_profiles')
          .select(
            'job_id, wage_determination_number, required_form, jurisdiction, reporting_method, reporting_portal'
          )
          .in('job_id', ids)
      )
    );
    for (const r of results) {
      for (const p of r.data || []) {
        complianceMap.set(p.job_id, p);
      }
    }
  }

  const enriched = jobs.map((j) => ({
    ...j,
    compliance_profile: complianceMap.get(j.id) || null,
  }));

  return NextResponse.json({ jobs: enriched, total: enriched.length });
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const jobNumber = String(body.job_number || '').trim();
  const projectName = String(body.job_name || body.project_name || '').trim();

  if (!jobNumber || !projectName) {
    return NextResponse.json(
      { error: 'job_number and job_name are required' },
      { status: 400 }
    );
  }

  const isCertified = Boolean(body.is_certified);

  // Check if job_number already exists in public.jobs (case-insensitive)
  const { data: existing } = await supabase
    .from('jobs')
    .select('id')
    .ilike('job_number', jobNumber)
    .limit(1)
    .maybeSingle();

  let jobId = existing?.id;

  if (jobId) {
    const { error: updErr } = await supabase
      .from('jobs')
      .update({
        project_name: projectName,
        address_street: body.address || body.address_street || null,
        address_county: body.county || body.address_county || null,
        address_state: body.state || body.address_state || null,
        address_zip: body.zip_code || body.address_zip || null,
        is_certified: isCertified,
        cp_status: isCertified ? 'cp_required' : body.cp_status || 'not_cp',
        is_active: body.is_active ?? true,
        determination_notes: body.determination_notes || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }
  } else {
    const { data: created, error: insErr } = await supabase
      .from('jobs')
      .insert({
        job_number: jobNumber,
        project_name: projectName,
        client_company: body.general_contractor || body.client_company || null,
        address_street: body.address || body.address_street || null,
        address_county: body.county || body.address_county || null,
        address_state: body.state || body.address_state || null,
        address_zip: body.zip_code || body.address_zip || null,
        is_certified: isCertified,
        cp_status: isCertified ? 'cp_required' : 'not_cp',
        is_active: true,
        is_historical_import: Boolean(body.is_historical_import),
        status: 'in_progress',
      })
      .select('id')
      .single();

    if (insErr || !created) {
      return NextResponse.json({ error: insErr?.message || 'Failed to create job' }, { status: 500 });
    }
    jobId = created.id;
  }

  if (isCertified || body.wage_determination_number || body.required_form) {
    await supabase.from('hr_job_compliance_profiles').upsert(
      {
        job_id: jobId,
        jurisdiction: body.jurisdiction || 'Federal',
        wage_determination_number: body.wage_determination_number || null,
        required_form: body.required_form || 'WH-347',
        reporting_method: body.reporting_method || 'portal',
        reporting_portal: body.reporting_portal || null,
        determined_by: ctx.user.email || 'HR',
        determined_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'job_id' }
    );
  }

  const { data: finalRow } = await supabase
    .from('jobs')
    .select(LIGHTWEIGHT_HR_JOB_COLUMNS)
    .eq('id', jobId)
    .single();

  return NextResponse.json({ job: mapCrmJobToMasterJob(finalRow) }, { status: 201 });
}
