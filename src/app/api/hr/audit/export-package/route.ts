import { NextRequest, NextResponse } from 'next/server';
import JSZip from 'jszip';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json().catch(() => ({}));
  const roundId = body.round_id ? String(body.round_id) : null;
  const jobId = body.job_id ? String(body.job_id) : null;

  const zip = new JSZip();

  // 1. Audit events
  const { data: events } = await supabase
    .from('hr_immutable_audit_events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);

  zip.file('audit_events.json', JSON.stringify(events || [], null, 2));

  // 2. Payroll round & items if specified
  if (roundId) {
    const { data: round } = await supabase
      .from('hr_payroll_rounds')
      .select('*')
      .eq('id', roundId)
      .maybeSingle();
    const { data: items } = await supabase
      .from('hr_payroll_round_items')
      .select('*')
      .eq('round_id', roundId);

    zip.file('payroll_round.json', JSON.stringify(round || {}, null, 2));
    zip.file('payroll_round_items.json', JSON.stringify(items || [], null, 2));
  }

  // 3. CP Reports ledger
  let cpQuery = supabase.from('hr_cp_reports').select('*').order('generated_at', { ascending: false }).limit(200);
  if (jobId) cpQuery = cpQuery.eq('job_id', jobId);
  if (roundId) cpQuery = cpQuery.eq('payroll_round_id', roundId);
  const { data: cpReports } = await cpQuery;
  zip.file('cp_reports_ledger.json', JSON.stringify(cpReports || [], null, 2));

  // Include any stored portal CSVs
  for (const r of cpReports || []) {
    if (r.csv_export_content) {
      const safeName = `${r.job_number || 'job'}_payroll_${r.payroll_number || 1}.csv`.replace(/[^A-Za-z0-9_.-]/g, '_');
      zip.file(`csv/${safeName}`, r.csv_export_content);
    }
  }

  // 4. Summary README
  zip.file(
    'MANIFEST.txt',
    [
      'Partition Plus CRM - HR & Certified Payroll Compliance Audit Package',
      `Exported At: ${new Date().toISOString()}`,
      `Exported By: ${ctx.user.email || 'HR'}`,
      `Audit Events Count: ${(events || []).length}`,
      `CP Reports Count: ${(cpReports || []).length}`,
    ].join('\n')
  );

  await supabase.from('hr_immutable_audit_events').insert({
    actor_email: ctx.user.email || 'HR',
    actor_role: ctx.profile?.primary_role || 'hr',
    event_category: 'audit_export',
    entity_table: 'hr_cp_reports',
    entity_id: roundId || jobId || 'all',
    action_type: 'export_audit_package',
    after_state: { cp_reports_count: (cpReports || []).length },
  });

  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="PartitionPlus_Compliance_Audit_${new Date().toISOString().slice(0, 10)}.zip"`,
    },
  });
}
