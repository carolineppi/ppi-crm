import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth/rbac';
import {
  computeDeterministicPayroll,
  PayrollCalculationInput,
} from '@/lib/hr/payrollEngine';

export async function POST(req: NextRequest) {
  const { ctx, errorResponse } = await requireApiAuth(['hr', 'admin', 'accounting']);
  if (errorResponse || !ctx) return errorResponse!;

  const body = (await req.json()) as PayrollCalculationInput;
  const result = computeDeterministicPayroll(body);
  return NextResponse.json(result);
}
