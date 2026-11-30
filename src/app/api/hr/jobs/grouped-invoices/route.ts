import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';
import { LIGHTWEIGHT_HR_JOB_COLUMNS, mapCrmJobToMasterJob } from '@/lib/hr/jobAdapter';

export async function GET() {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting', 'pm']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const [{ data: invoices, error: invErr }, { data: cpJobs, error: jobsErr }] = await Promise.all([
    supabase
      .from('hr_subcontractor_invoices')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('jobs')
      .select(LIGHTWEIGHT_HR_JOB_COLUMNS)
      .or('is_certified.eq.true,is_historical_import.eq.false')
      .order('is_historical_import', { ascending: true })
      .order('job_number', { ascending: false })
      .limit(500),
  ]);

  if (invErr) {
    return NextResponse.json({ error: invErr.message }, { status: 500 });
  }
  if (jobsErr) {
    return NextResponse.json({ error: jobsErr.message }, { status: 500 });
  }

  const jobMap = new Map<string, any>();
  const jobByNumber = new Map<string, any>();

  for (const rawJob of cpJobs || []) {
    const mapped = mapCrmJobToMasterJob(rawJob);
    jobMap.set(mapped.id, {
      ...mapped,
      invoices: [],
      total_invoiced: 0,
      pending_count: 0,
      approved_count: 0,
    });
    if (mapped.job_number) {
      jobByNumber.set(mapped.job_number.toUpperCase(), mapped.id);
    }
  }

  const unassignedInvoices: any[] = [];
  for (const inv of invoices || []) {
    const targetId =
      (inv.job_id && jobMap.has(inv.job_id) ? inv.job_id : null) ||
      (inv.job_number ? jobByNumber.get(String(inv.job_number).toUpperCase()) : null);

    if (targetId && jobMap.has(targetId)) {
      const grp = jobMap.get(targetId);
      grp.invoices.push(inv);
      grp.total_invoiced += Number(inv.amount || 0);
      if (inv.status === 'pending') grp.pending_count += 1;
      if (inv.status === 'approved') grp.approved_count += 1;
    } else {
      unassignedInvoices.push(inv);
    }
  }

  const grouped = Array.from(jobMap.values()).filter(
    (j) => j.is_certified || j.invoices.length > 0
  );

  return NextResponse.json({
    jobs: grouped,
    unassigned_invoices: unassignedInvoices,
  });
}
