'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { checkLocalOcrHealth } from '@/lib/hr/ocrClient';
import { AppToolId, UserRole } from '@/lib/hr/auth';

export type HrNavTool =
  | 'dashboard'
  | 'invoices'
  | 'job_cp_reports'
  | 'contract_intake'
  | 'audit_vault'
  | 'master_directory'
  | 'settings'
  | 'tsheets_sync'
  | 'employee_payroll'
  | 'saved_rounds'
  | 'installer_invoices'
  | 'accounting_queue';

export const HR_TOOL_ROUTES: Partial<Record<HrNavTool, string>> = {
  dashboard: '/hr',
  invoices: '/hr/invoices',
  tsheets_sync: '/hr/tsheets',
  job_cp_reports: '/hr/certified-payroll',
  saved_rounds: '/hr/rounds',
  contract_intake: '/hr/contracts',
  master_directory: '/hr/jobs',
  employee_payroll: '/hr/employees',
  audit_vault: '/hr/audit',
  settings: '/hr/settings',
  installer_invoices: '/hr/installer-approvals',
};

interface NavTabItem {
  tool: HrNavTool;
  href?: string;
  label: string;
  step?: string;
  icon?: string;
  textIcon?: string;
  title: string;
  permission?: AppToolId;
  roles?: UserRole[];
}

const WORKFLOW_TABS: NavTabItem[] = [
  {
    tool: 'invoices',
    href: '/hr/invoices',
    step: '1',
    label: 'Invoices',
    icon: 'fa-file-invoice-dollar',
    title: 'Step 1: Review & match subcontractor invoices',
    permission: 'invoices',
  },
  {
    tool: 'tsheets_sync',
    href: '/hr/tsheets',
    step: '2',
    label: 'TSheets & Calc',
    textIcon: 'T',
    title: 'Step 2: Sync TSheets timecards, calculate wages & export ConnectPay',
    permission: 'tsheets_sync',
  },
  {
    tool: 'job_cp_reports',
    href: '/hr/certified-payroll',
    step: '3',
    label: 'Certified Payroll',
    icon: 'fa-file-signature',
    title: 'Step 3: Generate WH-347 & state certified payroll forms',
    permission: 'job_cp_reports',
  },
  {
    tool: 'saved_rounds',
    href: '/hr/rounds',
    step: '4',
    label: 'Rounds',
    icon: 'fa-layer-group',
    title: 'Step 4: View saved payroll rounds & historical batches',
    permission: 'saved_rounds',
  },
];

const REFERENCE_TABS: NavTabItem[] = [
  {
    tool: 'contract_intake',
    href: '/hr/contracts',
    label: 'Contracts',
    icon: 'fa-magnifying-glass-chart',
    title: 'Scan contracts for prevailing wage & Davis-Bacon clauses',
    permission: 'contract_intake',
  },
  {
    tool: 'master_directory',
    href: '/hr/jobs',
    label: 'Jobs',
    icon: 'fa-briefcase',
    title: 'Master Jobs & Wage Schedules Directory',
    permission: 'master_directory',
  },
  {
    tool: 'employee_payroll',
    href: '/hr/employees',
    label: 'Employees',
    icon: 'fa-users',
    title: 'Employee Payroll Personnel & Fringe Benefits',
    permission: 'employee_payroll',
  },
  {
    tool: 'audit_vault',
    href: '/hr/audit',
    label: 'Audit Vault',
    icon: 'fa-shield-halved',
    title: 'Compliance Audit Vault & WH-347 Archive',
    permission: 'audit_vault',
  },
  {
    tool: 'settings',
    href: '/hr/settings',
    label: 'Settings',
    icon: 'fa-sliders',
    title: 'HR & Database Settings',
    permission: 'settings',
  },
  {
    tool: 'installer_invoices',
    href: '/hr/installer-approvals',
    label: 'Approvals',
    icon: 'fa-hammer',
    title: 'Installer Subcontractor Invoice Approvals',
    roles: ['installer', 'admin', 'accounting'],
  },
  {
    tool: 'accounting_queue',
    label: 'Acct Queue',
    icon: 'fa-receipt',
    title: 'Accounting & ConnectPay Processing Queue',
    roles: ['accounting', 'admin'],
  },
];

export interface PayrollRoundSummary {
  id: string;
  round_name: string;
  period_start: string;
  period_end: string;
  due_date?: string | null;
  status?: string | null;
  workflow_stage?: string | null;
  is_frozen?: boolean | null;
  total_hours?: number | null;
  total_gross?: number | null;
  item_count?: number;
  cp_item_count?: number;
}

interface HrNavTabsProps {
  activeTool?: HrNavTool;
  onSelectTool?: (tool: HrNavTool) => void;
  canAccessTool?: (toolId: AppToolId) => boolean;
  currentUserRole?: UserRole;
  isAdmin?: boolean;
  adminDashboardTab?: 'tracker' | 'operations';
  onAdminDashboardTabChange?: (tab: 'tracker' | 'operations') => void;
  rounds?: PayrollRoundSummary[];
  activeRound?: PayrollRoundSummary | null;
  onSelectRound?: (roundId: string) => void;
  onOpenNewRoundModal?: () => void;
}

export default function HrNavTabs({
  activeTool,
  onSelectTool,
  canAccessTool,
  currentUserRole,
  isAdmin,
  adminDashboardTab,
  onAdminDashboardTabChange,
  rounds = [],
  activeRound = null,
  onSelectRound,
  onOpenNewRoundModal,
}: HrNavTabsProps) {
  const pathname = usePathname();
  const [ocrOnline, setOcrOnline] = useState<boolean | null>(null);

  const recheckOcrHealth = () => {
    setOcrOnline(null);
    checkLocalOcrHealth()
      .then((res) => setOcrOnline(res.online))
      .catch(() => setOcrOnline(false));
  };

  useEffect(() => {
    let mounted = true;
    checkLocalOcrHealth()
      .then((res) => {
        if (mounted) setOcrOnline(res.online);
      })
      .catch(() => {
        if (mounted) setOcrOnline(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const isVisible = (item: NavTabItem) => {
    if (item.roles && currentUserRole && !item.roles.includes(currentUserRole)) {
      return false;
    }
    if (item.permission && canAccessTool && !canAccessTool(item.permission)) {
      return false;
    }
    return true;
  };

  const isTabActive = (item: NavTabItem) => {
    if (activeTool) return activeTool === item.tool;
    if (!item.href) return false;
    return item.href === '/hr' ? pathname === '/hr' : Boolean(pathname?.startsWith(item.href));
  };

  const renderTab = (item: NavTabItem) => {
    const active = isTabActive(item);
    const className = `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
      active
        ? 'bg-[#142543] text-white shadow-xs'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

    const content = (
      <>
        {item.step && (
          <span
            className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-black leading-none ${
              active ? 'bg-blue-500 text-white' : 'bg-blue-100 text-blue-700'
            }`}
          >
            {item.step}
          </span>
        )}
        {!item.step && item.textIcon && (
          <span className="font-black text-[11px] leading-none">{item.textIcon}</span>
        )}
        {!item.step && item.icon && (
          <i className={`fa-solid ${item.icon} text-[11px] opacity-85`} />
        )}
        <span>{item.label}</span>
      </>
    );

    if (item.href) {
      return (
        <Link
          key={item.tool}
          href={item.href}
          title={item.title}
          onClick={() => onSelectTool?.(item.tool)}
          className={className}
        >
          {content}
        </Link>
      );
    }

    return (
      <button
        key={item.tool}
        type="button"
        title={item.title}
        onClick={() => onSelectTool?.(item.tool)}
        className={className}
      >
        {content}
      </button>
    );
  };

  const overviewActive = activeTool ? activeTool === 'dashboard' : pathname === '/hr';

  return (
    <div className="bg-white border-b border-slate-200/90 px-4 sm:px-6 py-2 shrink-0 z-20 select-none">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Overview Home */}
          <Link
            href="/hr"
            onClick={() => onSelectTool?.('dashboard')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              overviewActive
                ? 'bg-[#142543] text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
            title="HR & Payroll Overview"
          >
            <i className="fa-solid fa-house text-[11px]" />
            <span>Overview</span>
          </Link>

          <span className="h-5 w-px bg-slate-200 mx-1 hidden sm:inline-block" aria-hidden="true" />

          {/* Numbered Payroll Workflow (Steps 1 -> 4) */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-50 border border-slate-200/80 rounded-xl px-1.5 py-0.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-1.5 hidden lg:inline">
              Pay Run:
            </span>
            {WORKFLOW_TABS.filter(isVisible).map(renderTab)}
          </div>

          <span className="h-5 w-px bg-slate-200 mx-1 hidden sm:inline-block" aria-hidden="true" />

          {/* Reference, Compliance & Setup */}
          <div className="flex flex-wrap items-center gap-1">
            {REFERENCE_TABS.filter(isVisible).map(renderTab)}
          </div>
        </div>

        {/* Right Status, Active Round Selector & Admin Toggle */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(onSelectRound || onOpenNewRoundModal) && (
            <div className="flex items-center gap-1.5 bg-blue-50/80 border border-blue-200 rounded-lg px-2 py-1">
              <i className="fa-solid fa-calendar-week text-blue-600 text-[11px]" />
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700 hidden xl:inline">
                Round:
              </span>
              {rounds.length > 0 && onSelectRound ? (
                <select
                  value={activeRound?.id || ''}
                  onChange={(e) => onSelectRound(e.target.value)}
                  className="bg-transparent text-xs font-bold text-[#142543] focus:outline-none cursor-pointer max-w-[190px] truncate"
                  title="Active Payroll Round"
                >
                  {rounds.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.round_name || `${r.period_start} – ${r.period_end}`}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-semibold text-slate-500">No round selected</span>
              )}
              {onOpenNewRoundModal && (
                <button
                  type="button"
                  onClick={onOpenNewRoundModal}
                  className="ml-1 px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold transition cursor-pointer whitespace-nowrap"
                  title="Start a new Payroll Round"
                >
                  + New Round
                </button>
              )}
            </div>
          )}

          {overviewActive && isAdmin && onAdminDashboardTabChange && (
            <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => onAdminDashboardTabChange('tracker')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  adminDashboardTab === 'tracker'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tracker
              </button>
              <button
                type="button"
                onClick={() => onAdminDashboardTabChange('operations')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  adminDashboardTab === 'operations'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Operations
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={recheckOcrHealth}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border transition-opacity hover:opacity-80 cursor-pointer ${
              ocrOnline === true
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : ocrOnline === false
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
            }`}
            title="Local Python RapidOCR companion on http://127.0.0.1:8000 (click to re-check)"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                ocrOnline === true
                  ? 'bg-emerald-500'
                  : ocrOnline === false
                    ? 'bg-amber-500'
                    : 'bg-slate-400'
              }`}
            />
            <span className="hidden sm:inline">
              {ocrOnline === true
                ? 'Local OCR: Online'
                : ocrOnline === false
                  ? 'Local OCR: Offline'
                  : 'OCR: Checking...'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
