import { supabase } from '@/lib/hr/supabase';

export type UserRole = 'admin' | 'hr' | 'accounting' | 'installer';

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
    icon: 'ðŸ“‘',
    description: 'Auto-detect project codes, resolve handwriting, link contractor piece-rate invoices.',
  },
  {
    id: 'job_cp_reports',
    name: 'Job Certified Payroll Forms & Invoices',
    category: 'Certified Payroll & Compliance',
    icon: 'ðŸ“‹',
    description: 'Group approved invoices by job, verify calculated prevailing wages, and fill out WH-347, PA LLC-25, and VA DOLI forms.',
  },
  {
    id: 'contract_intake',
    name: 'Contract & Project Intake Assistant',
    category: 'Contracts & Compliance',
    icon: 'ðŸ“‹',
    description: 'AI Prevailing wage scanner, Davis-Bacon clause extraction, DOL wage schedules.',
  },
  {
    id: 'tsheets_sync',
    name: 'TSheets Timecard Sync & ConnectPay Batch',
    category: 'Payroll & Timecards',
    icon: 'â±ï¸',
    description: 'Timecard shifts, certified job splitting, overtime, and ConnectPay batch export.',
  },
  {
    id: 'saved_rounds',
    name: 'Saved Payroll Rounds & Batches Archive',
    category: 'Audit & Records',
    icon: 'ðŸ“',
    description: 'Multi-year historical payroll archive, closeout boxes, and past round line items.',
  },
  {
    id: 'audit_vault',
    name: 'Compliance Audit Vault & WH-347',
    category: 'Audit & Records',
    icon: 'ðŸ—„ï¸',
    description: 'Permanent compliance ledger, DOL WH-347 reports, and paper folder tracking.',
  },
  {
    id: 'master_directory',
    name: 'Master Jobs & Wage Schedules Directory',
    category: 'Operations',
    icon: 'ðŸ¢',
    description: 'Full jobs database, certified vs commercial status, project site addresses.',
  },
  {
    id: 'employee_payroll',
    name: 'Employee Payroll Personnel & Benefits',
    category: 'Personnel & HR',
    icon: 'ðŸ‘¥',
    description: 'Trackable base rates, vacation, holiday, profit-sharing, 401(k), and health insurance.',
  },
  {
    id: 'settings',
    name: 'HR & Database Settings Manager',
    category: 'Administration',
    icon: 'âš™ï¸',
    description: 'Company workers registry, master jobs CRUD, labor trades, and prevailing wage setups.',
  },
];

export interface AppUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  roleTitle: string;
  avatarColor: string;
  avatarIcon: string;
  description: string;
  canManageUsers?: boolean;
  allowedTools: AppToolId[];
  accessToken?: string;
}

export const DEFAULT_USERS: AppUser[] = [
  {
    id: 'caroline',
    name: 'Caroline',
    email: 'caroline@cfas.internal',
    role: 'admin',
    roleTitle: 'System Administrator',
    avatarColor: 'bg-purple-600 border-purple-400 text-purple-100',
    avatarIcon: 'ðŸ‘‘',
    description: 'Full administrative access to all tools, user management, and company payroll systems.',
    canManageUsers: true,
    allowedTools: [
      'invoices',
      'job_cp_reports',
      'contract_intake',
      'tsheets_sync',
      'saved_rounds',
      'audit_vault',
      'master_directory',
      'employee_payroll',
      'settings',
    ],
  },
  {
    id: 'jacki',
    name: 'Jacki',
    email: 'jacki@cfas.internal',
    role: 'hr',
    roleTitle: 'HR & Prevailing Wage Compliance',
    avatarColor: 'bg-blue-600 border-blue-400 text-blue-100',
    avatarIcon: 'ðŸ“‹',
    description: 'Manages employee records, TSheets timecard reconciliation, fringe deductions, and certified payroll reporting.',
    allowedTools: [
      'invoices',
      'job_cp_reports',
      'contract_intake',
      'tsheets_sync',
      'saved_rounds',
      'employee_payroll',
      'audit_vault',
      'master_directory',
      'settings',
    ],
  },
  {
    id: 'meredith',
    name: 'Meredith',
    email: 'meredith@cfas.internal',
    role: 'accounting',
    roleTitle: 'Accounting & Payroll Officer',
    avatarColor: 'bg-emerald-600 border-emerald-400 text-emerald-100',
    avatarIcon: 'ðŸ’¼',
    description: 'Reconciles piece rates, verifies payroll rounds, processes subcontractor checks, and exports to ConnectPay.',
    allowedTools: [
      'invoices',
      'job_cp_reports',
      'tsheets_sync',
      'saved_rounds',
      'employee_payroll',
      'audit_vault',
    ],
  },
  {
    id: 'jared',
    name: 'Jared',
    email: 'jared@cfas.internal',
    role: 'installer',
    roleTitle: 'Installation Lead / Field Supervisor',
    avatarColor: 'bg-amber-600 border-amber-400 text-amber-100',
    avatarIcon: 'ðŸ”¨',
    description: 'Approves subcontractor invoices, reviews timesheets, and coordinates field installation project codes.',
    allowedTools: [
      'invoices',
      'tsheets_sync',
      'master_directory',
    ],
  },
  {
    id: 'scott',
    name: 'Scott',
    email: 'scott@cfas.internal',
    role: 'installer',
    roleTitle: 'Installation Lead / Field Supervisor',
    avatarColor: 'bg-orange-600 border-orange-400 text-orange-100',
    avatarIcon: 'ðŸ“',
    description: 'Approves subcontractor invoices, inspects project wage scale classifications, and verifies field hours.',
    allowedTools: [
      'invoices',
      'tsheets_sync',
      'master_directory',
    ],
  },
];

const AUTH_STORAGE_KEY = 'cfas_payroll_current_user_v2';
const USERS_REGISTRY_KEY = 'cfas_payroll_users_registry_v2';

export function getAllUsers(): AppUser[] {
  if (typeof window === 'undefined') return DEFAULT_USERS;
  try {
    const raw = localStorage.getItem(USERS_REGISTRY_KEY);
    if (!raw) {
      localStorage.setItem(USERS_REGISTRY_KEY, JSON.stringify(DEFAULT_USERS));
      return DEFAULT_USERS;
    }
    const parsed: AppUser[] = JSON.parse(raw);
    const merged = DEFAULT_USERS.map((defUser) => {
      const stored = parsed.find((u) => u.id === defUser.id);
      if (!stored) return defUser;
      // Always ensure default tools are included so newly introduced tools appear for stored users
      const mergedAllowedTools = Array.from(
        new Set([...(stored.allowedTools || []), ...(defUser.allowedTools || [])])
      );
      return {
        ...defUser,
        ...stored,
        allowedTools: mergedAllowedTools,
        email: defUser.email || stored.email || `${defUser.id}@cfas.internal`,
        role: defUser.id === 'caroline' ? ('admin' as UserRole) : (stored.role || defUser.role),
        canManageUsers: defUser.id === 'caroline' ? true : stored.canManageUsers,
      };
    });
    // Persist healed merged registry back to localStorage
    localStorage.setItem(USERS_REGISTRY_KEY, JSON.stringify(merged));
    return merged;
  } catch (e) {
    console.error('Error reading users registry:', e);
    return DEFAULT_USERS;
  }
}

export function saveAllUsers(users: AppUser[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(USERS_REGISTRY_KEY, JSON.stringify(users));
  } catch (e) {
    console.error('Error saving users registry:', e);
  }
}

export function getStoredUser(): AppUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const users = getAllUsers();
    const found = users.find((u) => u.id === parsed.id);
    if (!found) return null;
    return {
      ...found,
      accessToken: parsed.accessToken,
    };
  } catch (e) {
    console.error('Error loading stored user:', e);
    return null;
  }
}

export function saveStoredUser(user: AppUser | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      localStorage.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify({
          id: user.id,
          accessToken: user.accessToken,
          loggedInAt: new Date().toISOString(),
        })
      );
    } else {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    }
  } catch (e) {
    console.error('Error saving user session:', e);
  }
}

/**
 * Authenticates against Supabase Auth using email and password,
 * returning the typed AppUser with real cryptographic session JWT.
 */
export async function signInWithSupabase(
  email: string,
  password: string = 'Password123!'
): Promise<{ user: AppUser; accessToken: string }> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Email address is required to sign in.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password: password || 'Password123!',
  });
  if (error || !data.user || !data.session) {
    throw new Error(error?.message || 'Supabase authentication failed');
  }

  const appUserId = data.user.user_metadata?.app_user_id || email.split('@')[0];
  const allUsers = getAllUsers();
  const matched = allUsers.find((u) => u.id === appUserId || u.email === email) || {
    id: appUserId,
    email: data.user.email || email,
    name: data.user.user_metadata?.name || 'Staff User',
    role: (data.user.user_metadata?.role as UserRole) || 'installer',
    roleTitle: 'Authorized Staff',
    avatarColor: 'bg-slate-700 text-slate-200',
    avatarIcon: 'ðŸ‘¤',
    description: 'Authenticated employee',
    allowedTools: ['master_directory' as AppToolId],
  };

  const authenticatedUser: AppUser = {
    ...matched,
    email: data.user.email || email,
    accessToken: data.session.access_token,
  };

  saveStoredUser(authenticatedUser);
  return { user: authenticatedUser, accessToken: data.session.access_token };
}

/**
 * Signs out from Supabase Auth and removes local tokens.
 */
export async function signOutSupabase(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.warn('Sign out warning:', err);
  } finally {
    saveStoredUser(null);
  }
}

/**
 * Validates active Supabase session on client load.
 */
export async function getActiveSupabaseSession(): Promise<AppUser | null> {
  try {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session || !session.user) {
      return null;
    }

    const email = session.user.email || '';
    const appUserId = session.user.user_metadata?.app_user_id || email.split('@')[0];
    const allUsers = getAllUsers();
    const matched = allUsers.find((u) => u.id === appUserId || u.email === email);
    if (!matched) return null;

    const user: AppUser = {
      ...matched,
      email,
      accessToken: session.access_token,
    };
    saveStoredUser(user);
    return user;
  } catch (err) {
    console.warn('Error reading active Supabase session:', err);
    return null;
  }
}
