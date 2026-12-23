import type { UserRole as CrmUserRole } from '@/lib/auth/roles';

export type UserRole = CrmUserRole;

export type AppToolId =
  | 'invoices'
  | 'job_cp_reports'
  | 'contract_intake'
  | 'tsheets_sync'
  | 'saved_rounds'
  | 'audit_vault'
  | 'master_directory'
  | 'employee_payroll'
  | 'accounting_queue'
  | 'settings';

export interface ToolDefinition {
  id: AppToolId;
  name: string;
  category: string;
  icon: string;
  description: string;
}

export const ALL_TOOLS: ToolDefinition[] = [
  {
    id: 'invoices',
    name: 'Invoice Processing & Job Matcher',
    category: 'Billing & Invoicing',
    icon: '🧾',
    description: 'Auto-detect project codes, resolve handwriting, link contractor piece-rate invoices.',
  },
  {
    id: 'job_cp_reports',
    name: 'Job Certified Payroll Forms & Invoices',
    category: 'Certified Payroll & Compliance',
    icon: '📋',
    description: 'Group approved invoices by job, verify calculated prevailing wages, and fill out WH-347, PA LLC-25, and VA DOLI forms.',
  },
  {
    id: 'contract_intake',
    name: 'Contract & Project Intake Assistant',
    category: 'Contracts & Compliance',
    icon: '📄',
    description: 'AI Prevailing wage scanner, Davis-Bacon clause extraction, DOL wage schedules.',
  },
  {
    id: 'tsheets_sync',
    name: 'TSheets Timecard Sync & ConnectPay Batch',
    category: 'Payroll & Timecards',
    icon: '⏱️',
    description: 'Timecard shifts, certified job splitting, overtime, and ConnectPay batch export.',
  },
  {
    id: 'saved_rounds',
    name: 'Saved Payroll Rounds & Batches Archive',
    category: 'Audit & Records',
    icon: '🗂️',
    description: 'Multi-year historical payroll archive, closeout boxes, and past round line items.',
  },
  {
    id: 'audit_vault',
    name: 'Compliance Audit Vault & WH-347',
    category: 'Audit & Records',
    icon: '🗄️',
    description: 'Permanent compliance ledger, DOL WH-347 reports, and paper folder tracking.',
  },
  {
    id: 'master_directory',
    name: 'Master Jobs & Wage Schedules Directory',
    category: 'Operations',
    icon: '🏗️',
    description: 'Full jobs database, certified vs commercial status, project site addresses.',
  },
  {
    id: 'employee_payroll',
    name: 'Employee Payroll Personnel & Benefits',
    category: 'Personnel & HR',
    icon: '👥',
    description: 'Trackable base rates, vacation, holiday, profit-sharing, 401(k), and health insurance.',
  },
  {
    id: 'settings',
    name: 'HR & Database Settings Manager',
    category: 'Administration',
    icon: '⚙️',
    description: 'Company workers registry, master jobs CRUD, labor trades, and prevailing wage setups.',
  },
];

export const ALL_TOOL_IDS: AppToolId[] = ALL_TOOLS.map((t) => t.id);

export interface AppUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  roles?: UserRole[];
  roleTitle: string;
  avatarColor: string;
  avatarIcon: string;
  description: string;
  canManageUsers?: boolean;
  allowedTools: AppToolId[];
  accessToken?: string;
}

/**
 * Derives HR workspace tool access directly from unified CRM user_profiles.roles.
 */
export function getDefaultToolsForRoles(roles: string[]): AppToolId[] {
  if (roles.includes('admin') || roles.includes('hr')) {
    return [...ALL_TOOL_IDS];
  }
  const tools = new Set<AppToolId>();
  if (roles.includes('accounting')) {
    tools.add('invoices');
    tools.add('job_cp_reports');
    tools.add('tsheets_sync');
    tools.add('saved_rounds');
    tools.add('employee_payroll');
    tools.add('audit_vault');
    tools.add('accounting_queue');
  }
  if (roles.includes('pm')) {
    tools.add('invoices');
    tools.add('job_cp_reports');
    tools.add('contract_intake');
    tools.add('master_directory');
  }
  if (roles.includes('install_coordinator') || roles.includes('installer')) {
    tools.add('invoices');
    tools.add('tsheets_sync');
    tools.add('master_directory');
  }
  if (tools.size === 0) {
    tools.add('master_directory');
  }
  return Array.from(tools);
}

/**
 * Maps a CRM user_profiles row (from /api/me or Supabase) into the HR view model.
 */
export function mapCrmProfileToHrUser(profile: {
  id?: string | null;
  full_name?: string | null;
  email?: string | null;
  primary_role?: string | null;
  roles?: string[] | null;
}): AppUser {
  const roles = (
    Array.isArray(profile.roles) && profile.roles.length > 0
      ? profile.roles
      : profile.primary_role
        ? [profile.primary_role]
        : ['installer']
  ) as UserRole[];

  const primaryRole: UserRole = roles.includes('admin')
    ? 'admin'
    : roles.includes('hr')
      ? 'hr'
      : roles.includes('accounting')
        ? 'accounting'
        : roles.includes('pm')
          ? 'pm'
          : roles.includes('install_coordinator')
            ? 'install_coordinator'
            : (roles[0] || 'installer');

  const isAdmin = roles.includes('admin');
  return {
    id: profile.id || 'crm-user',
    name: profile.full_name || profile.email || 'CRM User',
    email: profile.email || '',
    role: primaryRole,
    roles,
    roleTitle: roles.join(', ').toUpperCase(),
    avatarColor: isAdmin ? 'bg-[#142543] text-white' : 'bg-[#b84d94] text-white',
    avatarIcon: isAdmin ? '🛡️' : '👤',
    description: '',
    canManageUsers: isAdmin,
    allowedTools: getDefaultToolsForRoles(roles),
  };
}
