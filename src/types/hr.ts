export interface EmployeeJoinedData {
  employee_id: string;
  user_profile_id?: string | null;
  installer_id?: string | null;
  tsheets_user_id?: number | null;
  first_name: string;
  last_name: string;
  full_name: string;
  email?: string | null;
  mobile_number?: string | null;
  username?: string | null;
  worker_type?: 'in_house' | 'subcontractor' | string;
  subcontractor_company?: string | null;
  is_payroll_enabled?: boolean;
  date_of_hire: string | null;
  status: string;
  current_rate: {
    rate_id: string;
    base_hourly_rate: number;
    vacation_rate: number;
    holiday_rate: number;
    profit_sharing_rate: number | null;
    profit_share_rate?: number | null;
    pto_rate?: number | null;
    four_zero_one_k_rate?: number | null;
    '401k_rate'?: number | null;
    health_insurance_rate?: number | null;
    effective_date: string;
  } | null;
  benefits: {
    benefit_id: string;
    has_401k: boolean;
    has_health_insurance: boolean;
  } | null;
}

export interface EmployeeAuditLog {
  log_id: string;
  employee_id: string;
  change_category: 'payroll_rate' | 'fringe_benefits' | 'employee_profile' | 'status';
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  changed_by: string;
  changed_at: string;
  notes?: string | null;
}

export interface EmployeeJobHistory {
  timesheet_id: string;
  work_date: string;
  job_number: string;
  job_name: string;
  trade_name: string;
  hours_worked: number;
  gross_pay: number;
  applied_base_rate: number;
  applied_fringe_rate: number;
  is_certified_payroll: boolean;
}

export interface EmployeeDetailsSummary {
  employee: EmployeeJoinedData;
  rate_history: {
    rate_id: string;
    base_hourly_rate: number;
    vacation_rate: number;
    holiday_rate: number;
    profit_sharing_rate: number | null;
    profit_share_rate?: number | null;
    pto_rate?: number | null;
    four_zero_one_k_rate?: number | null;
    '401k_rate'?: number | null;
    health_insurance_rate?: number | null;
    effective_date: string;
  }[];
  audit_logs: EmployeeAuditLog[];
  recent_jobs: EmployeeJobHistory[];
  last_paid_date: string | null;
  last_paid_amount: number | null;
  total_historical_hours: number;
  total_historical_gross: number;
}
