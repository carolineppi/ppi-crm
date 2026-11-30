import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import { getHrDbClient } from '@/lib/hr/db';

function csvEscape(v: any): string {
  const s = String(v ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;
  const supabase = getHrDbClient(ctx);

  const body = await req.json();
  const roundId = body.round_id ? String(body.round_id) : null;

  let items: any[] = Array.isArray(body.items) ? body.items : [];
  if (roundId && items.length === 0) {
    const { data, error } = await supabase
      .from('hr_payroll_round_items')
      .select('*')
      .eq('round_id', roundId)
      .order('employee_name', { ascending: true });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    items = data || [];
  }

  const { data: mappings } = await supabase
    .from('hr_earning_code_mappings')
    .select('internal_code, connectpay_code')
    .eq('is_active', true);

  const codeMap = new Map<string, string>(
    (mappings || []).map((m: any) => [String(m.internal_code).toUpperCase(), m.connectpay_code])
  );

  const headers = [
    'Employee Name',
    'Worker Type',
    'Subcontractor Company',
    'Job Number',
    'Job Name',
    'Trade',
    'Pay Code',
    'ConnectPay Earning Code',
    'Hours Worked',
    'Drive Time Hours',
    'Effective Pay Rate',
    'Gross Pay',
    'Subcontractor Balance',
    'Certified Payroll',
    'Notes',
  ];

  const lines = [headers.map(csvEscape).join(',')];

  for (const item of items) {
    const rawCode = String(item.pay_code || 'REG').toUpperCase();
    const mappedCode = codeMap.get(rawCode) || rawCode;
    lines.push(
      [
        item.employee_name,
        item.worker_type || 'in_house',
        item.subcontractor_company || '',
        item.job_number || '',
        item.job_name || '',
        item.trade_name || 'Carpenter',
        rawCode,
        mappedCode,
        Number(item.hours_worked || 0).toFixed(2),
        Number(item.drive_time_hours || 0).toFixed(2),
        Number(item.effective_pay_rate || item.base_rate || 0).toFixed(2),
        Number(item.gross_pay || 0).toFixed(2),
        item.subcontractor_fee_balance != null
          ? Number(item.subcontractor_fee_balance).toFixed(2)
          : '',
        item.is_certified ? 'YES' : 'NO',
        item.notes || '',
      ]
        .map(csvEscape)
        .join(',')
    );
  }

  const csvContent = lines.join('\n');
  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ConnectPay_Export_${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
