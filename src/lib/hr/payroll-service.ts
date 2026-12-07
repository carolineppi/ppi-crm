import { createServerClient } from '@/lib/hr/supabase';
import { EmployeeJoinedData } from '@/types/payroll';

/**
 * Fetches employees joined with their active payroll rates and fringe benefits.
 * Can be called from Server Components or API Route Handlers.
 */
export async function getJoinedEmployees(): Promise<EmployeeJoinedData[]> {
  try {
    const supabase = createServerClient();

    // 1. Fetch employees
    const { data: employees, error: empErr } = await supabase
      .from('employees')
      .select('*')
      .order('last_name', { ascending: true });

    if (empErr) {
      console.warn('Could not query employees table (may need SQL schema execution):', empErr.message);
      return [];
    }

    if (!employees || employees.length === 0) {
      return [];
    }

    const employeeIds = (employees as any[]).map((e: any) => e.employee_id);

    // 2. Fetch payroll rates
    const { data: rates, error: rateErr } = await supabase
      .from('payroll_rates')
      .select('*')
      .in('employee_id', employeeIds)
      .order('effective_date', { ascending: false });

    if (rateErr) {
      console.warn('Could not query payroll_rates table:', rateErr.message);
    }

    // 3. Fetch fringe benefits
    const { data: benefits, error: benErr } = await supabase
      .from('fringe_benefits')
      .select('*')
      .in('employee_id', employeeIds);

    if (benErr) {
      console.warn('Could not query fringe_benefits table:', benErr.message);
    }

    // 4. Join records by employee_id
    const joinedList: EmployeeJoinedData[] = (employees as any[]).map((emp: any) => {
      // Find the most recent effective rate for this employee
      const empRates = ((rates as any[]) || []).filter((r: any) => r.employee_id === emp.employee_id);
      const currentRate = empRates.length > 0 ? empRates[0] : null;

      // Find fringe benefits record
      const empBenefit = ((benefits as any[]) || []).find((b: any) => b.employee_id === emp.employee_id) || null;

      return {
        employee_id: emp.employee_id,
        tsheets_user_id: emp.tsheets_user_id || null,
        first_name: emp.first_name,
        last_name: emp.last_name,
        full_name: `${emp.first_name} ${emp.last_name}`.trim(),
        email: emp.email || null,
        mobile_number: emp.mobile_number || null,
        username: emp.username || null,
        date_of_hire: emp.date_of_hire || null,
        status: emp.status || 'Active',
        current_rate: currentRate
          ? {
              rate_id: currentRate.rate_id,
              base_hourly_rate: Number(currentRate.base_hourly_rate) || 0,
              vacation_rate: Number(currentRate.vacation_rate) || 0,
              holiday_rate: Number(currentRate.holiday_rate) || 0,
              profit_sharing_rate:
                currentRate.profit_sharing_rate !== null && currentRate.profit_sharing_rate !== undefined
                  ? Number(currentRate.profit_sharing_rate)
                  : null,
              profit_share_rate:
                currentRate.profit_share_rate !== null && currentRate.profit_share_rate !== undefined
                  ? Number(currentRate.profit_share_rate)
                  : currentRate.profit_sharing_rate !== null && currentRate.profit_sharing_rate !== undefined
                  ? Number(currentRate.profit_sharing_rate)
                  : null,
              pto_rate:
                currentRate.pto_rate !== null && currentRate.pto_rate !== undefined
                  ? Number(currentRate.pto_rate)
                  : Number(((Number(currentRate.vacation_rate) || 0) + (Number(currentRate.holiday_rate) || 0)).toFixed(2)),
              four_zero_one_k_rate: Number(currentRate.four_zero_one_k_rate ?? currentRate['401k_rate'] ?? 0),
              '401k_rate': Number(currentRate['401k_rate'] ?? currentRate.four_zero_one_k_rate ?? 0),
              health_insurance_rate: Number(currentRate.health_insurance_rate || 0),
              effective_date: currentRate.effective_date,
            }
          : null,
        benefits: empBenefit
          ? {
              benefit_id: empBenefit.benefit_id,
              has_401k: Boolean(empBenefit.has_401k),
              has_health_insurance: Boolean(empBenefit.has_health_insurance),
            }
          : null,
      };
    });

    return joinedList;
  } catch (err) {
    console.error('getJoinedEmployees server action error:', err);
    return [];
  }
}
