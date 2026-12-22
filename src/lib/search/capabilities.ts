import { UserRole } from '@/lib/auth/roles';

export interface SearchCapabilities {
  bids: boolean;
  jobs: boolean;
  bills: boolean;
  purchaseOrders: boolean;
  customers: boolean;
  isBidScopedToSelf: boolean;
  isJobScopedToSelf: boolean;
  labels: string[];
}

/**
 * Single source of truth for which entity types a user role may search.
 * Mirrors RBAC visibility rules (e.g., estimators can only search their own assigned bids,
 * never jobs, bills, or POs).
 */
export function getSearchCapabilities(rolesInput: string[] | null | undefined): SearchCapabilities {
  const roles = Array.isArray(rolesInput) ? rolesInput : [];
  const has = (r: UserRole) => roles.includes(r);
  const isAdmin = has('admin');

  const bids = isAdmin || has('calendar_manager') || has('estimator');
  const hasFullJobAccess =
    isAdmin ||
    has('calendar_manager') ||
    has('accounting') ||
    has('warehouse') ||
    has('install_coordinator') ||
    has('hr');
  const jobs = hasFullJobAccess || has('pm');
  const bills = isAdmin || has('accounting') || has('pm');
  const purchaseOrders = isAdmin || has('pm') || has('warehouse');
  const customers = isAdmin || has('calendar_manager') || has('pm') || has('estimator');

  const isBidScopedToSelf = bids && !isAdmin && !has('calendar_manager');
  const isJobScopedToSelf = jobs && !hasFullJobAccess && has('pm');

  const labels: string[] = [];
  if (bids) labels.push('Bids');
  if (jobs) labels.push('Jobs');
  if (bills) labels.push('Bills');
  if (purchaseOrders) labels.push('POs');
  if (customers) labels.push('Customers');

  return {
    bids,
    jobs,
    bills,
    purchaseOrders,
    customers,
    isBidScopedToSelf,
    isJobScopedToSelf,
    labels,
  };
}
