import { NextRequest, NextResponse } from 'next/server';
import Papa from 'papaparse';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

function parseNum(v: any): number {
  const n = parseFloat(String(v || '0').replace(/[$,%\s]/g, ''));
  return Number.isNaN(n) ? 0 : n;
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  if (!file) {
    return NextResponse.json({ error: 'CSV file is required' }, { status: 400 });
  }

  const csvText = await file.text();
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  const { data: trades } = await supabase.from('hr_trades').select('id, name');
  const tradeMap = new Map((trades || []).map((t: any) => [t.name.toLowerCase(), t.id]));

  const effectiveDate = new Date().toISOString().slice(0, 10);
  let updatedJobs = 0;
  let insertedSchedules = 0;

  for (const row of parsed.data) {
    const jobNum = String(row.job_number || '').trim();
    if (!jobNum) continue;

    const { data: job } = await supabase
      .from('jobs')
      .select('id')
      .eq('job_number', jobNum)
      .maybeSingle();

    if (!job?.id) continue;

    const isCert = String(row.is_certified_payroll || row.is_certified || '')
      .trim()
      .toLowerCase();
    const certifiedBool = isCert === 'true' || isCert === 'yes' || isCert === '1';

    await supabase
      .from('jobs')
      .update({
        is_certified: certifiedBool,
        cp_status: certifiedBool ? 'cp_required' : 'not_cp',
        address_county: row.County || row.county || undefined,
        address_state: row.State || row.state || undefined,
        address_zip: row.Zip_Code || row.zip_code || undefined,
      })
      .eq('id', job.id);

    if (row.wage_determination_number || certifiedBool) {
      await supabase.from('hr_job_compliance_profiles').upsert(
        {
          job_id: job.id,
          wage_determination_number: row.wage_determination_number || null,
          notes: row.notes || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'job_id' }
      );
    }

    const tradeRates: Array<[string, number, number]> = [
      ['carpenter', parseNum(row.carpenter_base_rate), parseNum(row.carpenter_fringe_rate)],
      ['laborer', parseNum(row.laborer_base_rate), parseNum(row.laborer_fringe_rate)],
      [
        'skilled craftsman',
        parseNum(row.skilled_craftsman_base_rate),
        parseNum(row.skilled_craftsman_fringe_rate),
      ],
    ];

    for (const [tradeKey, base, fringe] of tradeRates) {
      const tradeId = tradeMap.get(tradeKey);
      if (!tradeId || (base === 0 && fringe === 0)) continue;
      await supabase.from('hr_job_wage_schedules').upsert(
        {
          job_id: job.id,
          trade_id: tradeId,
          base_hourly_rate: base,
          fringe_rate: fringe,
          effective_date: effectiveDate,
          approval_status: 'approved',
        },
        { onConflict: 'job_id,trade_id,effective_date' }
      );
      insertedSchedules++;
    }
    updatedJobs++;
  }

  return NextResponse.json({
    status: 'success',
    updated_jobs: updatedJobs,
    schedules_upserted: insertedSchedules,
  });
}
