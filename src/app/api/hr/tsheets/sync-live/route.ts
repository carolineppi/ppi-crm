import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';
import { fetchAllMasterJobs } from '@/lib/hr/jobAdapter';
import { extractJobDetails } from '@/lib/hr/tsheetsParser';

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  let accessToken = process.env.TSHEETS_ACCESS_TOKEN || process.env.TSHEETS_API_TOKEN || '';
  if (accessToken.startsWith('Bearer ')) {
    accessToken = accessToken.replace('Bearer ', '').trim();
  }
  if (!accessToken) {
    return NextResponse.json(
      {
        error:
          'TSHEETS_ACCESS_TOKEN (or TSHEETS_API_TOKEN) is not configured in Vercel/environment variables. Add it in Project Settings > Environment Variables, or upload a TSheets PDF/CSV export.',
      },
      { status: 400 }
    );
  }

  const body = await req.json();
  const startDate = String(body.start_date || '').trim();
  const endDate = String(body.end_date || '').trim();

  if (!startDate || !endDate) {
    return NextResponse.json({ error: 'start_date and end_date are required' }, { status: 400 });
  }

  const baseUrl = process.env.TSHEETS_BASE_URL || 'https://rest.tsheets.com/api/v1';
  const headers = { Authorization: `Bearer ${accessToken}` };

  const url = `${baseUrl}/timesheets?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}&supplemental_data=yes`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const errText = await res.text();
    return NextResponse.json(
      { error: `QuickBooks Time API error (${res.status}): ${errText}` },
      { status: 502 }
    );
  }

  const data = await res.json();
  const timesheets = Object.values<any>(data?.results?.timesheets || {});
  const users = data?.supplemental_data?.users || {};
  const jobcodes = data?.supplemental_data?.jobcodes || {};

  const masterJobs = await fetchAllMasterJobs(supabase, { limit: 8000 });
  const masterLookup = new Map<string, any>();
  for (const j of masterJobs) {
    if (j.job_number) masterLookup.set(j.job_number.toUpperCase(), j);
  }

  const empMap = new Map<string, any>();
  for (const ts of timesheets) {
    const u = users[String(ts.user_id)] || {};
    const empName = `${u.first_name || ''} ${u.last_name || ''}`.trim() || `User ${ts.user_id}`;
    const jc = jobcodes[String(ts.jobcode_id)] || {};
    const details = extractJobDetails(jc.name || jc.short_code || '');
    const linked = details.job_code ? masterLookup.get(details.job_code.toUpperCase()) || null : null;
    if (linked?.is_certified) details.is_certified = true;

    const hours = Math.round(((Number(ts.duration) || 0) / 3600) * 100) / 100;
    if (!empMap.has(String(ts.user_id))) {
      empMap.set(String(ts.user_id), {
        employee_name: empName,
        employee_id: String(ts.user_id),
        pay_period_start: startDate,
        pay_period_end: endDate,
        summary: { regular_hours: 0, pto_hours: 0, ot_hours: 0, dt_hours: 0, total_hours: 0 },
        shifts: [],
        analytics: {
          total_shift_hours: 0,
          certified_payroll_hours: 0,
          standard_job_hours: 0,
          warehouse_hours: 0,
          has_certified_work: false,
          shift_count: 0,
        },
        job_breakdown: [],
      });
    }

    const emp = empMap.get(String(ts.user_id));
    emp.shifts.push({
      id: `ts_${ts.id}`,
      date: ts.date,
      date_display: ts.date,
      time_in: ts.start || null,
      time_out: ts.end || null,
      duration: hours,
      job_code: details.job_code,
      job_name: details.job_name,
      general_contractor: details.general_contractor,
      location: details.location,
      is_certified: details.is_certified,
      is_warehouse: details.is_warehouse,
      notes: ts.notes || details.notes,
      raw_text: jc.name || '',
      linked_master_job: linked,
    });
    emp.summary.total_hours = Math.round((emp.summary.total_hours + hours) * 100) / 100;
    emp.analytics.total_shift_hours = emp.summary.total_hours;
    emp.analytics.shift_count += 1;
    if (details.is_certified) {
      emp.analytics.certified_payroll_hours =
        Math.round((emp.analytics.certified_payroll_hours + hours) * 100) / 100;
      emp.analytics.has_certified_work = true;
    }
  }

  const employees = Array.from(empMap.values()).map((emp: any) => {
    const breakdownMap = new Map<string, any>();
    for (const s of emp.shifts) {
      const key = s.job_code || s.raw_text || 'GENERAL';
      if (!breakdownMap.has(key)) {
        breakdownMap.set(key, {
          job_code: s.job_code || 'GENERAL',
          job_name: s.job_name || s.raw_text || 'General',
          is_certified: Boolean(s.is_certified),
          is_warehouse: Boolean(s.is_warehouse),
          total_hours: 0,
          dates_worked: [],
          notes: [],
          shift_count: 0,
          linked_master_job: s.linked_master_job || null,
        });
      }
      const jb = breakdownMap.get(key);
      jb.total_hours = Math.round((jb.total_hours + Number(s.duration || 0)) * 100) / 100;
      jb.shift_count += 1;
      if (s.date && !jb.dates_worked.includes(s.date)) jb.dates_worked.push(s.date);
      if (s.notes && !jb.notes.includes(s.notes)) jb.notes.push(s.notes);
    }
    emp.job_breakdown = Array.from(breakdownMap.values());
    const totalH = Number(emp.summary.total_hours || 0);
    emp.summary.regular_hours = Math.min(totalH, 80);
    emp.summary.ot_hours = Math.max(0, Math.round((totalH - 80) * 100) / 100);
    return emp;
  });
  await supabase.from('hr_raw_timesheet_imports').insert({
    source_type: 'tsheets_live_api',
    file_name: `live_${startDate}_to_${endDate}`,
    record_count: employees.length,
    period_start: startDate,
    period_end: endDate,
    imported_by: ctx.user.email || 'HR',
  });

  return NextResponse.json({
    status: 'success',
    total_employees: employees.length,
    employees,
  });
}
