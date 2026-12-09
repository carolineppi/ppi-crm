'use client';

import React, { useState, useEffect, useRef } from 'react';
import SettingsView from '@/components/hr/SettingsView';
import TSheetsSyncView from '@/components/hr/TSheetsSyncView';
import SavedPayrollRoundsView from '@/components/hr/SavedPayrollRoundsView';
import EmployeePayrollDashboard from '@/components/hr/EmployeePayrollDashboard';
import UserManagementModal from '@/components/hr/UserManagementModal';
import { AppUser, DEFAULT_USERS, getStoredUser, saveStoredUser, getAllUsers, saveAllUsers, AppToolId } from '@/lib/hr/auth';
import { EmployeeJoinedData } from '@/types/payroll';
import ContractIntakeView from '@/components/hr/ContractIntakeView';
import InvoiceReviewView from '@/components/hr/InvoiceReviewView';
import ComplianceAuditVaultView from '@/components/hr/ComplianceAuditVaultView';
import MasterJobsDirectoryView from '@/components/hr/MasterJobsDirectoryView';
import DashboardView from '@/components/hr/DashboardView';
import AdminProgressTrackerView from '@/components/hr/AdminProgressTrackerView';
import Wh347Modal from '@/components/hr/Wh347Modal';
import JobCpFormModal from '@/components/hr/JobCpFormModal';
import PayrollCalculatorModal from '@/components/hr/PayrollCalculatorModal';
import InstallerApprovalView from '@/components/hr/InstallerApprovalView';
import AccountingQueueView from '@/components/hr/AccountingQueueView';
import JaciDashboardView from '@/components/hr/JaciDashboardView';
import JobCertifiedPayrollHubView from '@/components/hr/JobCertifiedPayrollHubView';
import { API_BASE_URL } from '@/lib/hr/api';
import { PayrollScheduleComputed } from '@/lib/hr/payroll-schedule';

const TOOL_DISPLAY_NAMES: Record<string, string> = {
  dashboard: 'Dashboard',
  invoices: 'Contractor Invoice Matcher',
  job_cp_reports: 'Job Certified Payroll',
  contract_intake: 'Contract Intake Scanner',
  tsheets_sync: 'TSheets Timesheets Sync',
  saved_rounds: 'Saved Payroll Rounds Archive',
  audit_vault: 'Compliance Audit Vault',
  master_directory: 'Master Jobs Directory',
  employee_payroll: 'Employee Payroll Dashboard',
  settings: 'Settings & Database Hub',
  installer_approval: 'Installer Invoice Approval',
  accounting_queue: 'Accounting Processing Queue',
};

function getUserInitials(user: AppUser | null): string {
  if (!user) return 'U';
  if (user.id === 'jacki' || user.name.toLowerCase().includes('jaci') || user.name.toLowerCase().includes('jacki')) {
    return 'JL';
  }
  const parts = user.name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return user.name.slice(0, 2).toUpperCase();
}

function getUserAvatarBg(user: AppUser | null): string {
  if (!user) return 'bg-[#b84d94] text-white';
  if (user.id === 'jacki' || user.role === 'hr') {
    return 'bg-[#b84d94] text-white';
  }
  if (user.id === 'caroline' || user.role === 'admin') {
    return 'bg-[#142543] text-white';
  }
  if (user.id === 'meredith' || user.role === 'accounting') {
    return 'bg-emerald-700 text-white';
  }
  return 'bg-[#2563EB] text-white';
}



export interface MasterJob {
  id: string;
  job_number: string;
  job_name: string;
  address: string;
  county?: string | null;
  state?: string | null;
  zip_code?: string | null;
  is_certified?: boolean | null;
  is_active?: boolean | null;
  code?: string;
  name?: string;
  general_contractor?: string | null;
  project_contact_name?: string | null;
  project_contact_email?: string | null;
  project_contact_phone?: string | null;
  determination_notes?: string | null;
}

export interface RankedChunk {
  id: string;
  extracted_text: string;
  priority: string;
  priority_rank: number;
  priority_score: number;
  confidence: number;
  match_status: string;
  match_reason: string;
  detected_code?: string;
  job_code?: string;
  job_name?: string;
  page_index?: number;
  linked_job: MasterJob | null;
  is_manual?: boolean;
  bbox?: [number, number, number, number] | null;
  saved_invoice_id?: string;
}

export interface DocumentConfidence {
  overall_score: number;
  confidence_level: 'High' | 'Medium' | 'Low';
  reasoning: string;
  unmatched_job_codes?: string[];
  unlinked_labor_lines?: string[];
}

export interface DocQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  pages: string[];
  isPdf: boolean;
  status: 'pending' | 'processing' | 'ready' | 'approved';
  rawText: string;
  rankedChunks: RankedChunk[];
  docConfidence?: DocumentConfidence;
}

export interface SessionJobSummary {
  job: MasterJob;
  sourceDocs: { docName: string; lineCount: number; extractedTexts: string[] }[];
  totalInstances: number;
}

export interface WageRateData {
  trade_name: string;
  base_rate: number;
  fringe_rate: number;
  fringe_health_welfare?: number;
  fringe_pension?: number;
  fringe_vacation?: number;
  fringe_training?: number;
  fringe_other?: number;
  ot_rule?: string;
}

export interface WorkerData {
  id: string;
  first_name: string;
  last_name: string;
  worker_type: 'in_house' | 'subcontractor';
  subcontractor_company?: string | null;
}

export type WorkspaceTool = 'dashboard' | 'invoices' | 'job_cp_reports' | 'contract_intake' | 'audit_vault' | 'master_directory' | 'settings' | 'tsheets_sync' | 'employee_payroll' | 'saved_rounds' | 'installer_invoices' | 'accounting_queue';

export default function DocumentJobReviewer({ initialTool = 'dashboard' }: { initialTool?: WorkspaceTool }) {
  // Authentication bypassed for direct visual/internal access (defaults to Admin)
  const [currentUser, setCurrentUser] = useState<AppUser>(DEFAULT_USERS[0]);
  const [allUsers, setAllUsers] = useState<AppUser[]>(DEFAULT_USERS);
  const [showUserManagementModal, setShowUserManagementModal] = useState<boolean>(false);

  useEffect(() => {
    const loadedUsers = getAllUsers();
    setAllUsers(loadedUsers);

    const stored = getStoredUser();
    if (stored) {
      const latest = loadedUsers.find((u) => u.id === stored.id) || stored;
      setCurrentUser(latest);
    } else if (loadedUsers.length > 0) {
      setCurrentUser(loadedUsers[0]);
    }
  }, []);

  const handleSwitchUser = (user: AppUser) => {
    setCurrentUser(user);
    saveStoredUser(user);
  };

  const handleLogout = () => {
    // Cycle to next user in DEFAULT_USERS so there is never a login wall
    const list = allUsers.length > 0 ? allUsers : DEFAULT_USERS;
    const idx = list.findIndex((u) => u.id === currentUser.id);
    const nextUser = list[(idx + 1) % list.length] || DEFAULT_USERS[0];
    handleSwitchUser(nextUser);
  };

  const handleSaveUsers = (updatedUsers: AppUser[]) => {
    setAllUsers(updatedUsers);
    saveAllUsers(updatedUsers);
    // If the current user's profile was updated, refresh currentUser
    if (currentUser) {
      const refreshed = updatedUsers.find((u) => u.id === currentUser.id);
      if (refreshed) {
        setCurrentUser(refreshed);
        saveStoredUser(refreshed);
      }
    }

    if (currentUser?.accessToken) {
      fetch('/api/hr/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${currentUser.accessToken}`,
        },
        body: JSON.stringify({ users: updatedUsers }),
      }).catch((err) => console.error('Error syncing users with server:', err));
    }
  };

  // Helper to check tool permission for the current active user
  const canAccessTool = (toolId: AppToolId): boolean => {
    if (!currentUser) return false;
    if (currentUser.id === 'caroline' || currentUser.role === 'admin') return true;
    if (toolId === 'job_cp_reports' && (currentUser.id === 'jacki' || currentUser.role === 'hr' || currentUser.role === 'accounting')) return true;
    return currentUser.allowedTools ? currentUser.allowedTools.includes(toolId) : true;
  };

  const [masterJobs, setMasterJobs] = useState<MasterJob[]>([]);
  const [isLoadingJobs, setIsLoadingJobs] = useState(true);

  // Selected job for payroll calculation (set by InvoiceReviewView callback)
  const [selectedJobForPayment, setSelectedJobForPayment] = useState<MasterJob | null>(null);
  const [activeInvoiceForPayment, setActiveInvoiceForPayment] = useState<any | null>(null);

  // Payment Calculation Workspace State
  const [workersList, setWorkersList] = useState<WorkerData[]>([]);
  // WH-347 & Job-Attached Certified Payroll Form State
  const [showWh347Modal, setShowWh347Modal] = useState(false);
  const [wh347ReportData, setWh347ReportData] = useState<any | null>(null);
  const [cpFormModalState, setCpFormModalState] = useState<{
    job: MasterJob;
    initialPeriodEnd?: string;
  } | null>(null);

  // Audit Vault state
  const [showAuditVaultModal, setShowAuditVaultModal] = useState(false);
  const [auditRecords, setAuditRecords] = useState<any[]>([]);
  const [isLoadingAuditRecords, setIsLoadingAuditRecords] = useState(false);

  const fetchAuditRecords = async () => {
    setIsLoadingAuditRecords(true);
    try {
      const res = await fetch('/api/hr/audit');
      const data = await res.json();
      if (data.audit_records || data.events) {
        setAuditRecords(data.audit_records || data.events);
      }
    } catch (err) {
      console.error('Failed to fetch audit history:', err);
    } finally {
      setIsLoadingAuditRecords(false);
    }
  };

  // Operations Hub - Active Tool Selector
  const [activeTool, setActiveTool] = useState<WorkspaceTool>(initialTool);
  const [adminDashboardTab, setAdminDashboardTab] = useState<'tracker' | 'operations'>('tracker');
  const [reopenedRound, setReopenedRound] = useState<any | null>(null);
  const [activePayrollSchedule, setActivePayrollSchedule] = useState<PayrollScheduleComputed | null>(null);

  // Top bar user profile dropdown state
  const [showTopUserDropdown, setShowTopUserDropdown] = useState(false);
  const topUserMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (topUserMenuRef.current && !topUserMenuRef.current.contains(event.target as Node)) {
        setShowTopUserDropdown(false);
      }
    }
    if (showTopUserDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showTopUserDropdown]);

  const [payrollEmployees, setPayrollEmployees] = useState<EmployeeJoinedData[]>([]);

  const fetchPayrollEmployees = async () => {
    try {
      const res = await fetch('/api/hr/employees');
      const data = await res.json();
      if (data.employees) {
        setPayrollEmployees(data.employees);
      }
    } catch (err) {
      console.error('Failed to fetch payroll employees:', err);
    }
  };

  const fetchMasterJobs = () => {
    setIsLoadingJobs(true);
    // Fetch directly from Next.js Supabase route (works seamlessly on Vercel without needing localhost:8000)
    fetch('/api/hr/jobs')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        const jobs: MasterJob[] = (data.jobs || []).map((j: any) => ({
          id: String(j.id || ''),
          job_number: String(j.job_number || j.code || j.number || ''),
          job_name: String(j.job_name || j.name || ''),
          address: String(j.address || ''),
          county: j.county || null,
          state: j.state || null,
          zip_code: j.zip_code || null,
          is_certified: j.is_certified ?? false,
          is_active: j.is_active ?? true,
          code: String(j.job_number || j.code || ''),
          name: String(j.job_name || j.name || ''),
          general_contractor: j.general_contractor || null,
          determination_notes: j.determination_notes || null,
        }));
        setMasterJobs(jobs);
        setIsLoadingJobs(false);
      })
      .catch((err) => {
        console.warn('Falling back to Python backend for master jobs:', err);
        // Fallback to Python backend URL
        fetch(`${API_BASE_URL}/api/v1/jobs`)
          .then((res) => res.json())
          .then((data) => {
            const jobs: MasterJob[] = (data.jobs || []).map((j: any) => ({
              id: String(j.id || ''),
              job_number: String(j.job_number || j.code || j.number || ''),
              job_name: String(j.job_name || j.name || ''),
              address: String(j.address || ''),
              county: j.county || null,
              state: j.state || null,
              zip_code: j.zip_code || null,
              is_certified: j.is_certified ?? false,
              is_active: j.is_active ?? true,
              code: String(j.job_number || j.code || ''),
              name: String(j.job_name || j.name || ''),
            }));
            setMasterJobs(jobs);
            setIsLoadingJobs(false);
          })
          .catch((backendErr) => {
            console.error('Failed to load master jobs:', backendErr);
            setIsLoadingJobs(false);
          });
      });
  };

  const fetchWorkers = () => {
    fetch('/api/hr/employees')
      .then((res) => (res.ok ? res.json() : { employees: [] }))
      .then((data) => {
        const list = data.workers || data.employees || [];
        if (Array.isArray(list)) {
          setWorkersList(list);
        }
      })
      .catch((err) => console.error('Failed to load workers:', err));
  };

  // Load master jobs, workers, and payroll employees from backend on mount
  useEffect(() => {
    fetchMasterJobs();
    fetchWorkers();
    fetchPayrollEmployees();
  }, []);

  return (
    <main className="h-screen w-screen bg-slate-100 flex flex-row font-sans select-text overflow-hidden">
      {/* LEFT SIDEBAR */}
      <aside className="w-64 bg-[#0d1b2e] border-r border-[#15253b] flex flex-col justify-between shrink-0 z-30 select-none">
        {/* Top: App Brand & Navigation Tools */}
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand Header */}
          <div className="p-5 border-b border-[#17283c] flex items-center gap-3 bg-[#0a1626]">
            <div className="w-10 h-10 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 40 40" fill="none" className="w-9 h-9">
                <path d="M20 3L35 11.5V28.5L20 37L5 28.5V11.5L20 3Z" stroke="#e11d48" strokeWidth="2.5" strokeLinejoin="round" />
                <path d="M20 3V20L35 11.5" stroke="#e11d48" strokeWidth="2.5" strokeLinejoin="round" />
                <path d="M20 20L5 11.5" stroke="#e11d48" strokeWidth="2.5" strokeLinejoin="round" />
                <path d="M20 20V37" stroke="#e11d48" strokeWidth="2.5" strokeLinejoin="round" />
                <path d="M12 16L20 11.5L28 16V24L20 28.5L12 24V16Z" fill="#e11d48" />
              </svg>
            </div>
            <div className="flex flex-col">
              <span className="text-[13px] font-black tracking-wider text-white leading-tight">PARTITION</span>
              <span className="text-[13px] font-black tracking-wider text-white leading-tight">PLUS</span>
              <span className="text-[9px] font-bold tracking-widest text-slate-400 uppercase mt-0.5">PAYROLL APP</span>
            </div>
          </div>

          {/* Navigation Tools List */}
          <nav className="flex-1 overflow-y-auto px-4 py-5 space-y-1.5 font-sans">
            {/* 1. Home */}
            <button
              onClick={() => setActiveTool('dashboard')}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                activeTool === 'dashboard'
                  ? 'text-white font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
              }`}
            >
              <i className="fa-solid fa-house w-5 text-center text-sm"></i>
              <span>Home</span>
            </button>

            {/* 2. Subcontractor Invoices AI */}
            {canAccessTool('invoices') && (
              <button
                onClick={() => setActiveTool('invoices')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'invoices'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Invoice OCR & Subcontractor Invoices AI"
              >
                <i className="fa-solid fa-file-invoice-dollar w-5 text-center text-sm"></i>
                <span className="leading-snug">Subcontractor Invoices AI</span>
              </button>
            )}

            {/* 2B. Job Certified Payroll Forms */}
            {canAccessTool('job_cp_reports') && (
              <button
                onClick={() => setActiveTool('job_cp_reports')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'job_cp_reports'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Job Certified Payroll Forms & Grouped Invoices"
              >
                <i className="fa-solid fa-file-signature w-5 text-center text-sm"></i>
                <span>Job Certified Payroll</span>
              </button>
            )}

            {/* 3. T-Sheets Sync */}
            {canAccessTool('tsheets_sync') && (
              <button
                onClick={() => setActiveTool('tsheets_sync')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'tsheets_sync'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="TSheets Timecard Sync & ConnectPay Batch"
              >
                <span className="w-5 text-center font-black text-sm">T</span>
                <span>T-Sheets Sync</span>
              </button>
            )}

            {/* 4. Saved Rounds */}
            {canAccessTool('saved_rounds') && (
              <button
                onClick={() => setActiveTool('saved_rounds')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'saved_rounds'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Saved Payroll Rounds & Historical Batches"
              >
                <i className="fa-solid fa-arrows-rotate w-5 text-center text-sm"></i>
                <span>Saved Rounds</span>
              </button>
            )}

            {/* 5. Contract Intake */}
            {canAccessTool('contract_intake') && (
              <button
                onClick={() => setActiveTool('contract_intake')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'contract_intake'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Contract Intake & Wage Schedules"
              >
                <i className="fa-solid fa-briefcase w-5 text-center text-sm"></i>
                <span>Contract Intake</span>
              </button>
            )}

            {/* Installer Approvals (Milestone 7.3) */}
            {(currentUser.role === 'installer' || currentUser.role === 'admin' || currentUser.role === 'accounting') && (
              <button
                onClick={() => setActiveTool('installer_invoices')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'installer_invoices'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Installer Subcontractor Invoices Queue"
              >
                <i className="fa-solid fa-hammer w-5 text-center text-sm"></i>
                <span>Installer Approvals</span>
              </button>
            )}

            {/* Accounting Queue (Milestone 8.4) */}
            {(currentUser.role === 'accounting' || currentUser.role === 'admin') && (
              <button
                onClick={() => setActiveTool('accounting_queue')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'accounting_queue'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Accounting & ConnectPay Processing Queue"
              >
                <i className="fa-solid fa-briefcase w-5 text-center text-sm"></i>
                <span>Accounting Queue</span>
              </button>
            )}

            {/* 6. Jobs Directory */}
            {canAccessTool('master_directory') && (
              <button
                onClick={() => setActiveTool('master_directory')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'master_directory'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Master Jobs & Wage Schedules Directory"
              >
                <i className="fa-solid fa-hammer w-5 text-center text-sm"></i>
                <span>Jobs Directory</span>
              </button>
            )}

            {/* 7. Payroll Personnel */}
            {canAccessTool('employee_payroll') && (
              <button
                onClick={() => {
                  fetchPayrollEmployees();
                  setActiveTool('employee_payroll');
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'employee_payroll'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Employee Payroll Personnel & Fringe Benefits"
              >
                <i className="fa-solid fa-user w-5 text-center text-sm"></i>
                <span>Payroll Personnel</span>
              </button>
            )}

            {/* 8. Audit Vault */}
            {canAccessTool('audit_vault') && (
              <button
                onClick={() => {
                  fetchAuditRecords();
                  setActiveTool('audit_vault');
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                  activeTool === 'audit_vault'
                    ? 'text-white font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
                }`}
                title="Compliance Audit Vault & WH-347 Archive"
              >
                <i className="fa-solid fa-magnifying-glass-dollar w-5 text-center text-sm"></i>
                <span>Audit Vault</span>
              </button>
            )}
          </nav>
        </div>

        {/* Bottom-Left: Settings and Account Controls */}
        <div className="p-4 border-t border-[#17283c] bg-[#091523] space-y-2">
          {canAccessTool('settings') && (
            <button
              onClick={() => setActiveTool('settings')}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition flex items-center gap-3.5 cursor-pointer ${
                activeTool === 'settings'
                  ? 'text-white font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
              }`}
              title="Open Settings & Database Management"
            >
              <i className="fa-solid fa-gear w-5 text-center text-sm"></i>
              <span>Settings</span>
            </button>
          )}

          {(currentUser.id === 'caroline' || currentUser.role === 'admin') && (
            <div className="flex items-center gap-1.5 pt-1">
              <button
                onClick={() => setShowUserManagementModal(true)}
                className="w-full py-1.5 px-2.5 rounded-lg text-[11px] font-semibold transition flex items-center justify-center gap-1.5 bg-purple-900/60 hover:bg-purple-800 text-purple-200 border border-purple-700/60 hover:text-white cursor-pointer"
                title="Manage Users & Tool Permissions"
              >
                <i className="fa-solid fa-users text-xs"></i>
                <span>User Permissions</span>
              </button>
            </div>
          )}

          {/* User Profile Card (for non-Jaci view, or subtle info) */}
          {!(currentUser.id === 'jacki' || currentUser.role === 'hr') && (
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-800/70 border border-slate-700/80 mt-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm border shadow-xs shrink-0 ${currentUser.avatarColor}`}>
                  {currentUser.avatarIcon}
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-white leading-tight truncate">
                      {currentUser.name}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.2 rounded font-mono font-semibold uppercase bg-slate-700 text-slate-300 shrink-0">
                      {currentUser.role}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 leading-tight truncate">
                    {currentUser.roleTitle.split(' / ')[0]}
                  </span>
                </div>
              </div>

              <button
                onClick={handleLogout}
                className="p-1.5 rounded-lg hover:bg-rose-950/40 text-slate-400 hover:text-rose-400 transition shrink-0 border border-transparent hover:border-rose-800/50 cursor-pointer"
                title="Sign Out / Switch Account"
              >
                <i className="fa-solid fa-arrow-right-from-bracket text-xs"></i>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* RIGHT MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F1F4FD]">
        {/* Top Navigation Bar (Present across all views including Dashboard) */}
        <header className="h-16 bg-white border-b border-slate-200/90 px-8 flex items-center justify-between shrink-0 shadow-xs z-30">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              {activeTool === 'dashboard' ? (
                <div className="flex items-center gap-2">
                  <span className="text-[#142543] font-black text-lg tracking-tight">
                    Dashboard
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm font-medium">
                  <button
                    onClick={() => setActiveTool('dashboard')}
                    className="text-slate-400 hover:text-[#2563EB] transition font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Dashboard</span>
                    <span className="text-slate-300 font-normal">/</span>
                  </button>
                  <span className="text-[#142543] font-bold text-sm tracking-wide">
                    {TOOL_DISPLAY_NAMES[activeTool] || activeTool.replace(/_/g, ' ')}
                  </span>
                </div>
              )}
            </div>

            {/* Admin Toggle between Tracker & Operations */}
            {activeTool === 'dashboard' && (currentUser.role === 'admin' || currentUser.id === 'caroline') && (
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 ml-2">
                <button
                  onClick={() => setAdminDashboardTab('tracker')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    adminDashboardTab === 'tracker'
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>ðŸ—ºï¸</span>
                  <span>Tracker</span>
                </button>
                <button
                  onClick={() => setAdminDashboardTab('operations')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    adminDashboardTab === 'operations'
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>ðŸ“Š</span>
                  <span>Operations</span>
                </button>
              </div>
            )}
          </div>

          {/* Right Side: Circular Logged In Avatar with Initials & Floating Overlay Menu */}
          <div ref={topUserMenuRef} className="relative">
            <button
              onClick={() => setShowTopUserDropdown((prev) => !prev)}
              className={`w-11 h-11 rounded-full ${getUserAvatarBg(currentUser)} flex items-center justify-center font-bold text-sm tracking-wide shadow-xs hover:opacity-95 transition cursor-pointer select-none`}
              title={`User Profile (${currentUser.name})`}
              aria-expanded={showTopUserDropdown}
            >
              {getUserInitials(currentUser)}
            </button>

            {/* Floating Dropdown Card */}
            {showTopUserDropdown && (
              <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-xl shadow-xl border border-slate-200/90 py-2 z-50 animate-in fade-in zoom-in-95 duration-100 font-sans">
                <div className="px-4 py-2 border-b border-slate-100">
                  <p className="text-xs font-bold text-[#142543] truncate">{currentUser.name}</p>
                  <p className="text-[10px] text-slate-500 capitalize truncate">{currentUser.roleTitle || currentUser.role}</p>
                </div>
                <button
                  onClick={() => {
                    setShowTopUserDropdown(false);
                    setActiveTool('settings');
                  }}
                  className="w-full text-left px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#2563EB] transition cursor-pointer flex items-center gap-2"
                >
                  <i className="fa-solid fa-gear text-slate-400"></i>
                  <span>User Settings</span>
                </button>
                {(currentUser.id === 'caroline' || currentUser.role === 'admin') && (
                  <button
                    onClick={() => {
                      setShowTopUserDropdown(false);
                      setShowUserManagementModal(true);
                    }}
                    className="w-full text-left px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#2563EB] transition cursor-pointer flex items-center gap-2"
                  >
                    <i className="fa-solid fa-users text-slate-400"></i>
                    <span>User Permissions</span>
                  </button>
                )}
                <div className="my-1 border-t border-slate-100"></div>
                <div className="px-4 py-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Switch View</p>
                </div>
                {allUsers.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => {
                      setShowTopUserDropdown(false);
                      handleSwitchUser(u);
                      setActiveTool('dashboard');
                    }}
                    className={`w-full text-left px-4 py-1.5 text-xs transition cursor-pointer flex items-center justify-between ${
                      u.id === currentUser.id
                        ? 'font-bold text-[#2563EB] bg-blue-50/60'
                        : 'font-medium text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{u.name}</span>
                    <span className="text-[10px] text-slate-400 capitalize">{u.role}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        {/* Tool Viewport */}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* TOOL 0: CENTRAL DASHBOARD / ADMIN ROADMAP TRACKER */}
          {activeTool === 'dashboard' && (
            currentUser.role === 'admin' || currentUser.id === 'caroline' ? (
              adminDashboardTab === 'tracker' ? (
                <AdminProgressTrackerView
                  currentUser={currentUser}
                  onSwitchToOperationsDashboard={() => setAdminDashboardTab('operations')}
                  onLaunchTool={(toolId) => setActiveTool(toolId)}
                />
              ) : (
                <div className="flex-1 flex flex-col overflow-hidden">
                  <div className="bg-slate-900 border-b border-slate-800 px-6 py-2.5 flex items-center justify-between shrink-0">
                    <span className="text-xs text-slate-400">
                      Viewing <strong className="text-white">Traditional Operations Dashboard</strong>
                    </span>
                    <button
                      onClick={() => setAdminDashboardTab('tracker')}
                      className="px-3 py-1 rounded-lg bg-purple-900/60 hover:bg-purple-800 text-purple-200 border border-purple-600/60 text-xs font-bold transition flex items-center gap-1.5"
                    >
                      <span>ðŸ—ºï¸</span>
                      <span>Back to Progress Tracker</span>
                    </button>
                  </div>
                  <DashboardView
                    currentUser={currentUser}
                    canAccessTool={canAccessTool}
                    setActiveTool={setActiveTool}
                    masterJobs={masterJobs}
                    auditRecords={auditRecords}
                    onOpenAuditVault={() => { fetchAuditRecords(); setActiveTool('audit_vault'); }}
                    onOpenEmployeePayroll={() => { fetchPayrollEmployees(); setActiveTool('employee_payroll'); }}
                    onJobSelectedForPayment={(job) => setSelectedJobForPayment(job)}
                  />
                </div>
              )
            ) : currentUser.role === 'installer' ? (
              <InstallerApprovalView
                currentUser={currentUser}
                onLogout={handleLogout}
              />
            ) : currentUser.id === 'jacki' || currentUser.role === 'hr' ? (
              <JaciDashboardView
                currentUser={currentUser}
                masterJobs={masterJobs}
                auditRecords={auditRecords}
                onOpenContractIntake={() => setActiveTool('contract_intake')}
                onOpenInvoiceReview={() => setActiveTool('invoices')}
                onOpenTSheetsSync={() => setActiveTool('tsheets_sync')}
                onOpenSavedRounds={() => setActiveTool('saved_rounds')}
                onOpenAuditVault={() => { fetchAuditRecords(); setActiveTool('audit_vault'); }}
                onOpenJobCpReports={() => setActiveTool('job_cp_reports')}
                onOpenSettings={() => setActiveTool('settings')}
                onOpenMasterDirectory={() => setActiveTool('master_directory')}
                onOpenCalculator={(job) => {
                  const targetJob = job || masterJobs.find((j) => j.is_certified) || masterJobs[0];
                  if (targetJob) setSelectedJobForPayment(targetJob);
                }}
                onOpenJobCpForm={(job) => {
                  const targetJob = job || masterJobs.find((j) => j.is_certified) || masterJobs[0];
                  if (targetJob) setCpFormModalState({ job: targetJob });
                }}
                onLogout={handleLogout}
                onUpdatePayrollRound={(sch) => setActivePayrollSchedule(sch)}
              />
            ) : (
              <DashboardView
                currentUser={currentUser}
                canAccessTool={canAccessTool}
                setActiveTool={setActiveTool}
                masterJobs={masterJobs}
                auditRecords={auditRecords}
                onOpenAuditVault={() => { fetchAuditRecords(); setActiveTool('audit_vault'); }}
                onOpenEmployeePayroll={() => { fetchPayrollEmployees(); setActiveTool('employee_payroll'); }}
                onJobSelectedForPayment={(job) => setSelectedJobForPayment(job)}
              />
            )
          )}

      {/* TOOL 1: INVOICE PROCESSING WORKSPACE */}
      {activeTool === 'invoices' && (
        <InvoiceReviewView
          masterJobs={masterJobs}
          onOpenAuditVault={() => { fetchAuditRecords(); setShowAuditVaultModal(true); }}
          onJobSelectedForPayment={(job, invoice) => {
            setSelectedJobForPayment(job);
            setActiveInvoiceForPayment(invoice || null);
          }}
          onOpenJobCpForm={(job, initialPeriodEnd) => {
            setCpFormModalState({ job, initialPeriodEnd });
          }}
        />
      )}

      {/* TOOL 1B: JOB CERTIFIED PAYROLL HUB & GROUPED INVOICES */}
      {activeTool === 'job_cp_reports' && (
        <JobCertifiedPayrollHubView
          onBackToDashboard={() => setActiveTool('dashboard')}
          onOpenJobCpForm={(job, initialPeriodEnd) => {
            setCpFormModalState({ job, initialPeriodEnd });
          }}
          onOpenCalculator={(job, invoice) => {
            setSelectedJobForPayment(job);
            setActiveInvoiceForPayment(invoice || null);
          }}
          masterJobs={masterJobs}
          activeSchedule={activePayrollSchedule}
          currentUser={currentUser}
        />
      )}

      {/* TOOL 2: CONTRACT & PROJECT INTAKE ASSISTANT */}
      {activeTool === 'contract_intake' && (
        <ContractIntakeView
          masterJobs={masterJobs}
          onRefreshMasterJobs={fetchMasterJobs}
          onBackToDashboard={() => setActiveTool('dashboard')}
        />
      )}

      {/* TOOL 3: COMPLIANCE AUDIT VAULT VIEW */}
      {activeTool === 'audit_vault' && (
        <ComplianceAuditVaultView
          auditRecords={auditRecords}
          isLoading={isLoadingAuditRecords}
          onRefresh={fetchAuditRecords}
          onBackToDashboard={() => setActiveTool('dashboard')}
        />
      )}

      {/* TOOL 4: MASTER JOB DIRECTORY VIEW */}
      {activeTool === 'master_directory' && (
        <MasterJobsDirectoryView
          masterJobs={masterJobs}
          onSelectJobForPayment={(job, invoice) => {
            setSelectedJobForPayment(job);
            setActiveInvoiceForPayment(invoice || null);
          }}
          onBackToDashboard={() => setActiveTool('dashboard')}
          onRefreshMasterJobs={fetchMasterJobs}
          onOpenJobCpForm={(job, initialPeriodEnd) => {
            setCpFormModalState({ job, initialPeriodEnd });
          }}
        />
      )}

      {/* TOOL 5: HR SETTINGS & SUPABASE DATABASE HUB */}
      {activeTool === 'settings' && (
        <SettingsView
          onBackToDashboard={() => setActiveTool('dashboard')}
          onRefreshMasterJobs={() => {
            fetchMasterJobs();
            fetchWorkers();
          }}
        />
      )}

      {/* TOOL 6: TSHEETS & CONNECTPAY SYNC ENGINE */}
      {activeTool === 'tsheets_sync' && (
        <TSheetsSyncView
          onBackToDashboard={() => setActiveTool('dashboard')}
          onOpenSavedRounds={() => setActiveTool('saved_rounds')}
          masterJobs={masterJobs}
          loadedRoundData={reopenedRound}
          activeSchedule={activePayrollSchedule}
        />
      )}

      {/* TOOL 6B: SAVED PAYROLL ROUNDS ARCHIVE & AUDIT EXPLORER */}
      {activeTool === 'saved_rounds' && (
        <SavedPayrollRoundsView
          onBackToDashboard={() => setActiveTool('dashboard')}
          onOpenTSheets={() => setActiveTool('tsheets_sync')}
          onReopenRound={(round) => {
            setReopenedRound(round);
            setActiveTool('tsheets_sync');
          }}
        />
      )}

      {/* TOOL 7: NORMALIZED EMPLOYEE PAYROLL DASHBOARD */}
      {activeTool === 'employee_payroll' && (
        <EmployeePayrollDashboard
          initialEmployees={payrollEmployees}
          onBackToDashboard={() => setActiveTool('dashboard')}
        />
      )}

      {/* TOOL 8: INSTALLER SUBCONTRACTOR INVOICE APPROVALS (Milestone 7.3) */}
      {activeTool === 'installer_invoices' && (
        <InstallerApprovalView
          currentUser={currentUser}
          onLogout={() => setActiveTool('dashboard')}
        />
      )}

      {/* TOOL 9: ACCOUNTING QUEUE & CONNECTPAY GATEWAY (Milestone 8.4) */}
      {activeTool === 'accounting_queue' && (
        <AccountingQueueView
          currentUser={currentUser}
          onBackToDashboard={() => setActiveTool('dashboard')}
          onOpenSavedRounds={() => setActiveTool('saved_rounds')}
        />
      )}
        </div>
      </div>

      {/* Job Payment Calculation Workspace Modal */}
      {selectedJobForPayment && (
        <PayrollCalculatorModal
          selectedJob={selectedJobForPayment}
          activeInvoice={activeInvoiceForPayment}
          workersList={workersList}
          onClose={() => {
            setSelectedJobForPayment(null);
            setActiveInvoiceForPayment(null);
          }}
          onTimesheetSaved={() => fetchAuditRecords()}
          onOpenJobCpForm={(job, weekEndingDate) => {
            setSelectedJobForPayment(null);
            setActiveInvoiceForPayment(null);
            setCpFormModalState({ job, initialPeriodEnd: weekEndingDate });
          }}
          onGenerateWh347={(data) => {
            setWh347ReportData(data);
            setShowWh347Modal(true);
          }}
        />
      )}

      {/* Job-Attached Official Certified Payroll Form Modal (WH-347 / PA LLC-25 / VA DOLI) */}
      {cpFormModalState && (
        <JobCpFormModal
          job={cpFormModalState.job}
          initialPeriodEnd={cpFormModalState.initialPeriodEnd}
          onClose={() => setCpFormModalState(null)}
          onOpenInvoiceCalculator={(targetJob, inv) => {
            setCpFormModalState(null);
            setSelectedJobForPayment(targetJob);
            setActiveInvoiceForPayment(inv || null);
          }}
          onReportLogged={() => {
            fetchMasterJobs();
            fetchAuditRecords();
          }}
        />
      )}

      {/* WH-347 Certified Payroll Compliance Modal */}
      {showWh347Modal && wh347ReportData && (
        <Wh347Modal
          wh347ReportData={wh347ReportData}
          onClose={() => setShowWh347Modal(false)}
        />
      )}

      {/* Compliance Audit Vault Modal */}
      {showAuditVaultModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fadeIn">
          <div className="bg-slate-100 rounded-2xl shadow-2xl max-w-6xl w-full flex flex-col border border-slate-300 overflow-hidden my-auto max-h-[92vh]">
            <ComplianceAuditVaultView
              auditRecords={auditRecords}
              isLoading={isLoadingAuditRecords}
              onRefresh={fetchAuditRecords}
              onBackToDashboard={() => setShowAuditVaultModal(false)}
            />
          </div>
        </div>
      )}

      {/* Caroline Admin User Management Modal */}
      {showUserManagementModal && (currentUser.id === 'caroline' || currentUser.role === 'admin') && (
        <UserManagementModal
          currentUser={currentUser}
          allUsers={allUsers}
          onSaveUsers={handleSaveUsers}
          onClose={() => setShowUserManagementModal(false)}
        />
      )}
    </main>
  );
}
