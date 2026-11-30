import { NextRequest, NextResponse } from 'next/server';
import Papa from 'papaparse';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

function parseNum(v: any): number {
  if (v === null || v === undefined) return 0;
  const cleaned = String(v).replace(/[$,%\s]/g, '');
  const n = parseFloat(cleaned);
  return Number.isNaN(n) ? 0 : n;
}

function parseBool(v: any): boolean {
  const s = String(v || '').trim().toLowerCase();
  return s === 'true' || s === 'yes' || s === '1' || s === 'y';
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

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return NextResponse.json({ error: 'Failed to parse CSV', details: parsed.errors }, { status: 400 });
  }

  const { data: existingWorkers } = await supabase
    .from('hr_worker_profiles')
    .select('id, first_name, last_name, tsheets_user_id');

  const existingByName = new Map<string, string>();
  const existingByTsheets = new Map<number, string>();
  for (const w of existingWorkers || []) {
    const full = `${w.first_name} ${w.last_name}`.trim().toLowerCase();
    if (full) existingByName.set(full, w.id);
    if (w.tsheets_user_id) existingByTsheets.set(Number(w.tsheets_user_id), w.id);
  }

  let created = 0;
  let updated = 0;

  for (const row of parsed.data) {
    const fullName = (row.employee_name || row.Employee_Name || row.Name || '').trim();
    const firstName = (row.first_name || fullName.split(/\s+/)[0] || '').trim();
    const lastName = (row.last_name || fullName.split(/\s+/).slice(1).join(' ') || '').trim();
    if (!firstName) continue;

    const tsheetsId = row.tsheets_user_id ? parseInt(row.tsheets_user_id, 10) : null;
    const keyName = `${firstName} ${lastName}`.trim().toLowerCase();
    let workerId = (tsheetsId ? existingByTsheets.get(tsheetsId) : undefined) || existingByName.get(keyName);

    if (!workerId) {
      const { data: inserted } = await supabase
        .from('hr_worker_profiles')
        .insert({
          first_name: firstName,
          last_name: lastName,
          worker_type: 'in_house',
          is_payroll_enabled: true,
          tsheets_user_id: tsheetsId || null,
          notes: row.notes || null,
        })
        .select('id')
        .single();
      workerId = inserted?.id;
      if (workerId) created++;
    } else {
      if (tsheetsId) {
        await supabase
          .from('hr_worker_profiles')
          .update({ tsheets_user_id: tsheetsId, updated_at: new Date().toISOString() })
          .eq('id', workerId);
      }
      updated++;
    }

    if (!workerId) continue;

    const baseRate = parseNum(row.in_house_base_rate ?? row.Base_Hourly_Rate);
    const ptoRate = parseNum(row.pto_rate ?? row.Vacation_Rate);
    const holidayRate = parseNum(row.holiday_rate ?? row.Holiday_Rate);
    const profitShare = parseNum(row.profit_share_rate ?? row.Profit_Sharing);
    const k401Rate = parseNum(row.k401_rate);
    const healthRate = parseNum(row.health_insurance_rate);

    await supabase.from('hr_payroll_rates').insert({
      worker_id: workerId,
      base_hourly_rate: baseRate,
      pto_rate: ptoRate,
      vacation_rate: ptoRate,
      holiday_rate: holidayRate,
      profit_sharing_rate: profitShare,
      four_zero_one_k_rate: k401Rate,
      health_insurance_rate: healthRate,
      effective_date: new Date().toISOString().slice(0, 10),
      created_by: ctx.profile?.id || null,
    });

    await supabase.from('hr_fringe_benefits').upsert(
      {
        worker_id: workerId,
        has_401k: parseBool(row.enrolled_401k ?? row.Has_401K),
        has_health_insurance: parseBool(row.enrolled_health ?? row.Has_Health_Ins),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'worker_id' }
    );
  }

  return NextResponse.json({
    status: 'success',
    created,
    updated,
    total_processed: created + updated,
  });
}
