export type FieldFormType =
  | 'field_report'
  | 'delivery_report'
  | 'field_measurement'
  | 'cc_purchase'
  | 'pm_cc_purchase';

export interface FormAttachment {
  filename: string;
  url: string;
  size?: number;
  contentType?: string;
}

export const FORM_TYPE_LABELS: Record<FieldFormType, string> = {
  field_report: 'Field Report',
  delivery_report: 'Delivery Report',
  field_measurement: 'Field Measurement',
  cc_purchase: 'Installer CC Purchase',
  pm_cc_purchase: 'CC Purchase (PM / Staff)',
};

export const DELIVERY_STATUS_OPTIONS = [
  'Complete',
  'Incomplete / Partial',
  'Refused / Issue',
] as const;

export const CC_PURCHASE_CATEGORIES = [
  'Material / Hardware',
  'Tools & Equipment',
  'Vehicle Related',
  'Travel / Lodging',
  'Meals / Crew',
  'Jobsite Consumables',
  'Other',
] as const;

export const PM_CC_CATEGORIES = [
  'Job Expense',
  'Office Supplies',
  'Meals & Entertainment',
  'Travel / Lodging',
  'Software / Subscriptions',
  'Vehicle / Fuel',
  'Tools & Equipment',
  'Other',
] as const;

export const JOB_EXPENSE_SUBCATEGORIES = [
  'Material / Hardware',
  'Freight / Shipping',
  'Subcontractor / Labor',
  'Equipment Rental',
  'Jobsite Supplies',
  'Permits / Testing',
  'Other Job Expense',
] as const;

export interface PublicFormOptions {
  jobs: Array<{
    id: string;
    job_number: string | null;
    project_name: string;
  }>;
  tickets: Array<{
    id: string;
    job_id: string;
    job_number: string | null;
    project_name: string;
    ticket_type: string;
    date: string | null;
  }>;
  people: Array<{
    id: string;
    name: string;
  }>;
}
