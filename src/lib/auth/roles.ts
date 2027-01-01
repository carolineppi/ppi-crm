export type UserRole =
  | 'admin'
  | 'calendar_manager'
  | 'estimator'
  | 'pm'
  | 'accounting'
  | 'warehouse'
  | 'install_coordinator'
  | 'installer'
  | 'hr'
  | 'online';

export interface RoleMeta {
  key: UserRole;
  label: string;
  scope: 'full' | 'assigned';
  description: string;
  allowedRoutes: string[];
}

export const ROLE_DEFINITIONS: Record<UserRole, RoleMeta> = {
  admin: {
    key: 'admin',
    label: 'Admin / Executive',
    scope: 'full',
    description: 'Full access to all modules, data, and user management.',
    allowedRoutes: ['*'],
  },
  calendar_manager: {
    key: 'calendar_manager',
    label: 'Calendar / Dispatch Manager',
    scope: 'full',
    description: 'Full access to Bid Calendar, triage, and estimator assignment.',
    allowedRoutes: ['/', '/bid-calendar', '/dashboard', '/estimator', '/jobs', '/customers', '/suppliers', '/pricing', '/label', '/model', '/pm/cc-purchases'],
  },
  estimator: {
    key: 'estimator',
    label: 'Estimator',
    scope: 'assigned',
    description: 'Assigned bids, pricing books, customers, and quote builder.',
    allowedRoutes: ['/dashboard', '/estimator', '/customers', '/suppliers', '/pricing', '/pm/cc-purchases'],
  },
  pm: {
    key: 'pm',
    label: 'Project Manager',
    scope: 'full',
    description: 'Full access to won jobs, POs, change orders, customers, and install requests.',
    allowedRoutes: ['/dashboard', '/pm', '/jobs', '/customers', '/suppliers', '/install', '/warehouse', '/accounting', '/hr/installer-approvals'],
  },
  accounting: {
    key: 'accounting',
    label: 'Accounting / Billing',
    scope: 'full',
    description: 'SOV, AIA G702/G703 pay apps, billing queue, and read-only job reference.',
    allowedRoutes: ['/dashboard', '/accounting', '/estimator/jacis-view', '/settings', '/pm/cc-purchases'],
  },
  hr: {
    key: 'hr',
    label: 'HR / Certified Payroll',
    scope: 'full',
    description: 'Payroll personnel, TSheets sync, subcontractor invoice matching, prevailing wage schedules, and WH-347 certified payroll.',
    allowedRoutes: ['/dashboard', '/hr', '/jobs', '/installers', '/estimator/jacis-view', '/settings', '/pm/cc-purchases'],
  },
  warehouse: {
    key: 'warehouse',
    label: 'Warehouse / Receiving',
    scope: 'full',
    description: 'Receiving dock, job staging bays, install load-out, and stock inventory.',
    allowedRoutes: ['/dashboard', '/warehouse', '/jobs', '/install', '/suppliers', '/pm/cc-purchases'],
  },
  install_coordinator: {
    key: 'install_coordinator',
    label: 'Install Coordinator',
    scope: 'full',
    description: 'Install scheduling, installer availability calendar, and warehouse readiness.',
    allowedRoutes: ['/dashboard', '/install', '/installers', '/jobs', '/pm', '/warehouse', '/hr/installer-approvals'],
  },
  installer: {
    key: 'installer',
    label: 'Field Installer',
    scope: 'assigned',
    description: 'View assigned install tickets and submit field completion reports.',
    allowedRoutes: ['/dashboard', '/install', '/hr/installer-approvals'],
  },
  online: {
    key: 'online',
    label: 'Online Department',
    scope: 'full',
    description: 'Online department team members.',
    allowedRoutes: ['/dashboard', '/settings', '/pm/cc-purchases'],
  },
};

export interface DashboardWidgetConfig {
  id: string;
  title: string;
  enabled: boolean;
  span: 'half' | 'full';
  cols?: number;
  rows?: number;
  scope?: 'mine' | 'all';
}

export interface UserDashboardConfig {
  widgets?: DashboardWidgetConfig[];
  pinnedLinks?: string[];
}

export interface UserProfile {
  id: string;
  auth_user_id: string | null;
  email: string;
  full_name: string;
  primary_role: UserRole;
  roles: UserRole[];
  allowed_pages: string[] | null;
  installer_id: string | null;
  is_active: boolean;
  dashboard_config: UserDashboardConfig | null;
}

export function getDefaultWidgetsForRoles(roles: string[]): DashboardWidgetConfig[] {
  const isPureAccounting =
    roles.includes('accounting') &&
    !roles.includes('admin') &&
    !roles.includes('pm') &&
    !roles.includes('estimator') &&
    !roles.includes('calendar_manager') &&
    !roles.includes('warehouse') &&
    !roles.includes('install_coordinator') &&
    !roles.includes('hr');

  if (isPureAccounting) {
    return [
      { id: 'acct_my_uncompleted_count', title: 'My Uncompleted Bills', enabled: true, span: 'half', cols: 2, rows: 1, scope: 'mine' },
      { id: 'acct_unassigned_count', title: 'Unassigned Bills', enabled: true, span: 'half', cols: 2, rows: 1, scope: 'all' },
      { id: 'acct_my_billed_month', title: 'Billed This Month (Mine)', enabled: false, span: 'half', cols: 2, rows: 1, scope: 'mine' },
      { id: 'acct_total_billed', title: 'Total Billed So Far', enabled: false, span: 'half', cols: 2, rows: 1, scope: 'all' },
      { id: 'acct_my_queue', title: 'My Billing Queue', enabled: true, span: 'half', cols: 5, rows: 4, scope: 'mine' },
      { id: 'acct_unassigned_queue', title: 'Unassigned Billing Queue', enabled: true, span: 'half', cols: 5, rows: 4, scope: 'all' },
      { id: 'acct_all_uncompleted', title: 'All Uncompleted Apps', enabled: false, span: 'half', cols: 5, rows: 4, scope: 'all' },
    ];
  }

  const isPureHr =
    roles.includes('hr') &&
    !roles.includes('admin') &&
    !roles.includes('pm') &&
    !roles.includes('estimator') &&
    !roles.includes('calendar_manager') &&
    !roles.includes('warehouse') &&
    !roles.includes('install_coordinator') &&
    !roles.includes('accounting');

  if (isPureHr) {
    return [
      { id: 'hr_pay_period', title: 'Active Bi-Weekly Payroll Round', enabled: true, span: 'half', cols: 2, rows: 1 },
      { id: 'hr_pending_invoices', title: 'Pending Subcontractor Invoices', enabled: true, span: 'half', cols: 2, rows: 1 },
      { id: 'hr_cp_jobs_count', title: 'Active CP Jobs', enabled: true, span: 'half', cols: 2, rows: 1 },
      { id: 'hr_unreconciled_count', title: 'Approved Invoices To Calculate', enabled: true, span: 'half', cols: 2, rows: 1 },
      { id: 'hr_workers_count', title: 'Payroll Personnel', enabled: true, span: 'half', cols: 2, rows: 1 },
      { id: 'hr_invoice_queue', title: 'Recent Subcontractor Invoices', enabled: true, span: 'half', cols: 5, rows: 4 },
      { id: 'hr_cp_jobs_queue', title: 'Active Certified Payroll & Review Queue', enabled: true, span: 'half', cols: 5, rows: 4 },
    ];
  }

  const has = (r: UserRole) => roles.includes('admin') || roles.includes(r);
  const widgets: DashboardWidgetConfig[] = [
    { id: 'kpis', title: 'My Workspace Summary', enabled: true, span: 'full', scope: 'mine' },
    { id: 'quick_links', title: 'Quick Module Shortcuts', enabled: true, span: 'full' },
  ];
  if (has('estimator')) {
    widgets.push({
      id: 'estimator_messages',
      title: 'Incoming Job Updates & Messages',
      enabled: true,
      span: 'half',
      scope: roles.includes('admin') && !roles.includes('estimator') ? 'all' : 'mine',
    });
  }
  if (has('estimator') || has('calendar_manager')) {
    widgets.push({
      id: 'my_bids',
      title: has('calendar_manager') ? 'Bid Dispatch & Queue' : 'My Assigned Bids',
      enabled: true,
      span: 'half',
      scope: has('calendar_manager') ? 'all' : 'mine',
    });
  }
  if (has('pm')) {
    widgets.push({
      id: 'my_jobs',
      title: 'Active Jobs & PM Queue',
      enabled: true,
      span: 'half',
      scope: 'all',
    });
  }
  if (has('accounting')) {
    widgets.push({
      id: 'my_billing',
      title: 'Accounting Billing Queue & Open COs',
      enabled: true,
      span: 'half',
      scope: 'mine',
    });
  }
  if (has('warehouse')) {
    widgets.push({
      id: 'warehouse_dock',
      title: 'Warehouse Receiving & Staging',
      enabled: true,
      span: 'half',
      scope: 'all',
    });
  }
  if (has('install_coordinator') || has('installer') || has('pm')) {
    widgets.push({
      id: 'upcoming_installs',
      title: has('installer') ? 'My Assigned Install Reports' : 'Upcoming Installs',
      enabled: true,
      span: 'half',
      scope: has('installer') ? 'mine' : 'all',
    });
  }
  return widgets;
}

export const LEGACY_ROUTES = [
  '/resources',
  '/legacy',
  '/estimator/interface',
  '/estimator/jacis-view',
  '/accounting/schedule-of-values',
  '/pm/cc-purchases',
  '/pm/cc-purchases/log',
  '/pm/purchase-orders/legacy',
  '/pm/change-orders/legacy',
  '/pm/assign',
  '/customers',
] as const;

export function isLegacyRoute(pathname: string): boolean {
  return LEGACY_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

export function canAccessPath(profile: UserProfile | null, pathname: string): boolean {
  if (!profile || !profile.is_active) return false;
  if (profile.roles.includes('admin')) return true;

  if (isLegacyRoute(pathname)) {
    return true;
  }

  if (
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/') ||
    pathname === '/resources' ||
    pathname.startsWith('/resources/') ||
    pathname === '/settings' ||
    pathname.startsWith('/settings/')
  ) {
    return true;
  }

  const extra = Array.isArray(profile.allowed_pages) ? profile.allowed_pages : [];
  for (const allowed of extra) {
    if (allowed === '*') return true;
    if (allowed === '/' && pathname === '/') return true;
    if (allowed !== '/' && (pathname === allowed || pathname.startsWith(`${allowed}/`))) {
      return true;
    }
  }

  for (const role of profile.roles) {
    const def = ROLE_DEFINITIONS[role as UserRole];
    if (!def) continue;
    for (const route of def.allowedRoutes) {
      if (route === '*') return true;
      if (route === '/' && pathname === '/') return true;
      if (route !== '/' && (pathname === route || pathname.startsWith(`${route}/`))) {
        return true;
      }
    }
  }
  return false;
}

export function getAllowedNavLinks(profile: UserProfile | null) {
  const allLinks = [
    { href: '/dashboard', label: 'My Dashboard', key: 'dashboard' },
    { href: '/resources', label: 'Resources', key: 'resources' },
    { href: '/', label: 'Bid Calendar', key: 'calendar' },
    { href: '/bid-calendar', label: 'Bid Email Ingestion', key: 'calendar_clean' },
    { href: '/estimator', label: 'Estimator', key: 'estimator' },
    { href: '/jobs', label: 'Jobs', key: 'jobs' },
    { href: '/pm', label: 'PM Portal', key: 'pm' },
    { href: '/pm/cc-purchases', label: 'CC Purchases', key: 'cc_purchases' },
    { href: '/install', label: 'Install Dept', key: 'install' },
    { href: '/installers', label: 'Installers', key: 'installers' },
    { href: '/warehouse', label: 'Warehouse', key: 'warehouse' },
    { href: '/accounting', label: 'Accounting', key: 'accounting' },
    { href: '/hr', label: 'HR & Payroll', key: 'hr' },
    { href: '/customers', label: 'Customers', key: 'customers' },
    { href: '/suppliers', label: 'Suppliers', key: 'suppliers' },
    { href: '/pricing', label: 'Price Book', key: 'pricing' },
    { href: '/admin/analytics', label: 'Analytics', key: 'admin_analytics' },
    { href: '/admin/users', label: 'Admin Users', key: 'admin' },
    { href: '/admin/feedback', label: 'Bug Reports', key: 'admin_feedback' },
    { href: '/settings', label: 'User Settings', key: 'settings' },
  ];
  return allLinks.filter((l) => canAccessPath(profile, l.href));
}
