import { createServerClient } from '@/lib/hr/supabase';
import { EmployeeJoinedData } from '@/types/payroll';

/**
 * Fetches employees joined with their active payroll rates and fringe benefits
 * from the unified CRM HR tables (`hr_worker_profiles`, `hr_payroll_rates`, `hr_fringe_benefits`).
 */
export async function getJoinedEmployees(): Promise<EmployeeJoinedData[]> {
  try {
    const supabase = createServerClient();

    // 1. Fetch workers from unified hr_worker_profiles
    const { data: employees, error: empErr } = await supabase
      .from('hr_worker_profiles')
      .select('*')
      .order('last_name', { ascending: true });

    if (empErr) {
      console.warn('Could not query hr_worker_profiles table:', empErr.message);
      return [];
    }

    if (!employees || employees.length === 0) {
      return [];
    }

    const workerIds = (employees as any[]).map((e: any) => e.id);

    // 2. Fetch payroll rates from unified hr_payroll_rates
    const { data: rates, error: rateErr } = await supabase
      .from('hr_payroll_rates')
      .select('*')
      .in('worker_id', workerIds)
      .order('effective_date', { ascending: false });

    if (rateErr) {
      console.warn('Could not query hr_payroll_rates table:', rateErr.message);
    }

    // 3. Fetch fringe benefits from unified hr_fringe_benefits
    const { data: benefits, error: benErr } = await supabase
      .from('hr_fringe_benefits')
      .select('*')
      .in('worker_id', workerIds);

    if (benErr) {
      console.warn('Could not query hr_fringe_benefits table:', benErr.message);
    }

    // 4. Join records by worker_id
    const joinedList: EmployeeJoinedData[] = (employees as any[]).map((emp: any) => {
      const empRates = ((rates as any[]) || []).filter((r: any) => r.worker_id === emp.id);
      const currentRate = empRates.length > 0 ? empRates[0] : null;
      const empBenefit =
        ((benefits as any[]) || []).find((b: any) => b.worker_id === emp.id) || null;

      return {
        employee_id: emp.id,
        tsheets_user_id: emp.tsheets_user_id || null,
        first_name: emp.first_name,
        last_name: emp.last_name,
        full_name: `${emp.first_name || ''} ${emp.last_name || ''}`.trim(),
        email: emp.email || null,
        mobile_number: emp.mobile_number || null,
        username: emp.username || null,
        date_of_hire: emp.date_of_hire || null,
        status: emp.status || 'Active',
        current_rate: currentRate
          ? {
              rate_id: currentRate.id,
              base_hourly_rate: Number(currentRate.base_hourly_rate) || 0,
              vacation_rate: Number(currentRate.vacation_rate) || 0,
              holiday_rate: Number(currentRate.holiday_rate) || 0,
              profit_sharing_rate:
                currentRate.profit_sharing_rate !== null &&
                currentRate.profit_sharing_rate !== undefined
                  ? Number(currentRate.profit_sharing_rate)
                  : null,
              profit_share_rate:
                currentRate.profit_sharing_rate !== null &&
                currentRate.profit_sharing_rate !== undefined
                  ? Number(currentRate.profit_sharing_rate)
                  : null,
              pto_rate:
                currentRate.pto_rate !== null && currentRate.pto_rate !== undefined
                  ? Number(currentRate.pto_rate)
                  : Number(
                      (
                        (Number(currentRate.vacation_rate) || 0) +
                        (Number(currentRate.holiday_rate) || 0)
                      ).toFixed(2)
                    ),
              four_zero_one_k_rate: Number(currentRate.four_zero_one_k_rate ?? 0),
              '401k_rate': Number(currentRate.four_zero_one_k_rate ?? 0),
              health_insurance_rate: Number(currentRate.health_insurance_rate || 0),
              effective_date: currentRate.effective_date,
            }
          : null,
        benefits: empBenefit
          ? {
              benefit_id: empBenefit.id,
              has_401k: Boolean(empBenefit.has_401k),
              has_health_insurance: Boolean(empBenefit.has_health_insurance),
            }
          : null,
      };
    });

    return joinedList;
  } catch (err) {
    console.error('getJoinedEmployees error:', err);
    return [];
  }
}
