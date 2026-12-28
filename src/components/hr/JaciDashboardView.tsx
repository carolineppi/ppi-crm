'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { AppUser } from '@/lib/hr/auth';
import { MasterJob } from '@/app/hr/page';
import { PayrollRoundSummary } from '@/components/hr/HrNavTabs';
import {
  computePayrollSchedule,
  formatDateToInput,
  formatShortDate,
  parseDateSafe,
  getLocalStoredSchedule,
  setLocalStoredSchedule,
  DEFAULT_ANCHOR_SCHEDULE,
  PayrollScheduleComputed,
} from '@/lib/hr/payroll-schedule';

interface SubcontractorInvoice {
  id: string;
  invoice_number: string;
  contractor_name: string;
  job_number: string;
  job_name: string;
  work_description: string;
  amount: number;
  status: 'pending' | 'approved' | 'denied';
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

interface JaciDashboardViewProps {
  currentUser: AppUser;
  masterJobs: MasterJob[];
  auditRecords: any[];
  onOpenContractIntake: () => void;
  onOpenInvoiceReview: () => void;
  onOpenTSheetsSync: () => void;
  onOpenSavedRounds: () => void;
  onOpenAuditVault: () => void;
  onOpenJobCpReports?: () => void;
  onOpenSettings: () => void;
  onOpenCalculator: (job?: MasterJob) => void;
  onOpenJobCpForm?: (job?: MasterJob) => void;
  onOpenMasterDirectory?: () => void;
  onLogout?: () => void;
  onUpdatePayrollRound?: (schedule: PayrollScheduleComputed) => void;
  activeRound?: PayrollRoundSummary | null;
  onOpenNewRoundModal?: () => void;
  onRoundUpdated?: () => void;
}

export default function JaciDashboardView({
  currentUser,
  masterJobs,
  auditRecords,
  onOpenContractIntake,
  onOpenInvoiceReview,
  onOpenTSheetsSync,
  onOpenSavedRounds,
  onOpenAuditVault,
  onOpenJobCpReports,
  onOpenSettings,
  onOpenCalculator,
  onOpenJobCpForm,
  onOpenMasterDirectory,
  onLogout,
  onUpdatePayrollRound,
  activeRound,
  onOpenNewRoundModal,
  onRoundUpdated,
}: JaciDashboardViewProps) {
  const [invoices, setInvoices] = useState<SubcontractorInvoice[]>([]);
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(true);
  const [tSheetsCount, setTSheetsCount] = useState<number>(12);
  const [isLoadingTSheets, setIsLoadingTSheets] = useState(false);

  // Active Payroll Schedule (Dynamic bi-weekly cycle with auto-rollover and user editing)
  const [schedule, setSchedule] = useState<PayrollScheduleComputed>(() => {
    return computePayrollSchedule(getLocalStoredSchedule());
  });

  // Modal edit schedule state
  const [isEditingSchedule, setIsEditingSchedule] = useState(false);
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editRoundName, setEditRoundName] = useState('');
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [scheduleSaveError, setScheduleSaveError] = useState<string | null>(null);
  const [scheduleSaveSuccess, setScheduleSaveSuccess] = useState<string | null>(null);
  const [isSavingRound, setIsSavingRound] = useState(false);
  const [roundSaveError, setRoundSaveError] = useState<string | null>(null);
  const [roundSaveSuccess, setRoundSaveSuccess] = useState<string | null>(null);

  // 1. Dynamic Date Calculation for Header
  const todayFormatted = useMemo(() => {
    const now = new Date();
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const dayName = days[now.getDay()];
    const monthName = months[now.getMonth()];
    const dayNum = now.getDate();
    const year = now.getFullYear();
    return `Today is ${dayName}, ${monthName} ${dayNum} ${year}`;
  }, []);

  // Fetch active schedule from API on mount
  useEffect(() => {
    let isMounted = true;
    const loadSchedule = async () => {
      try {
        const res = await fetch('/api/hr/schedule');
        if (res.ok) {
          const data = await res.json();
          if (data.schedule && isMounted) {
            setSchedule(data.schedule);
            setLocalStoredSchedule(data.schedule);
            onUpdatePayrollRound?.(data.schedule);
          }
        }
      } catch (err) {
        console.warn('Failed to load schedule from server, using local:', err);
      }
    };
    loadSchedule();
    return () => {
      isMounted = false;
    };
  }, [onUpdatePayrollRound]);

  // Open edit modal
  const handleOpenEditSchedule = () => {
    setEditStartDate(schedule.period_start);
    setEditEndDate(schedule.period_end);
    setEditDueDate(schedule.due_date ? schedule.due_date.split('T')[0] : '');
    setEditRoundName(schedule.round_name || `Pay Period ${schedule.period_start} to ${schedule.period_end}`);
    setScheduleSaveError(null);
    setScheduleSaveSuccess(null);
    setIsEditingSchedule(true);
  };

  // When start date changes, auto-suggest a 14-day period end date and Monday due date
  const handleStartDateChange = (newStart: string) => {
    setEditStartDate(newStart);
    if (newStart) {
      const s = parseDateSafe(newStart);
      const e = new Date(s.getTime() + 14 * 24 * 60 * 60 * 1000);
      const endStr = formatDateToInput(e);
      setEditEndDate(endStr);

      const daysUntilMonday = ((1 - e.getDay() + 7) % 7) || 7;
      const due = new Date(e.getTime() + daysUntilMonday * 24 * 60 * 60 * 1000);
      setEditDueDate(formatDateToInput(due));
      setEditRoundName(`Pay Period ${formatShortDate(s)} to ${formatShortDate(e)}`);
    }
  };

  // Set standard 2-week span from current start date
  const handleSetTwoWeekSpan = () => {
    const s = editStartDate ? parseDateSafe(editStartDate) : new Date();
    const e = new Date(s.getTime() + 14 * 24 * 60 * 60 * 1000);
    const startStr = formatDateToInput(s);
    const endStr = formatDateToInput(e);

    const daysUntilMonday = ((1 - e.getDay() + 7) % 7) || 7;
    const due = new Date(e.getTime() + daysUntilMonday * 24 * 60 * 60 * 1000);

    setEditStartDate(startStr);
    setEditEndDate(endStr);
    setEditDueDate(formatDateToInput(due));
    setEditRoundName(`Pay Period ${formatShortDate(s)} to ${formatShortDate(e)}`);
  };

  // Advance by 2 weeks (+14 days)
  const handleAdvanceTwoWeeks = () => {
    const s = editStartDate ? parseDateSafe(editStartDate) : new Date();
    const e = editEndDate ? parseDateSafe(editEndDate) : new Date(s.getTime() + 14 * 24 * 60 * 60 * 1000);
    const d = editDueDate ? parseDateSafe(editDueDate) : new Date(e.getTime() + 2 * 24 * 60 * 60 * 1000);

    const newS = new Date(s.getTime() + 14 * 24 * 60 * 60 * 1000);
    const newE = new Date(e.getTime() + 14 * 24 * 60 * 60 * 1000);
    const newD = new Date(d.getTime() + 14 * 24 * 60 * 60 * 1000);

    setEditStartDate(formatDateToInput(newS));
    setEditEndDate(formatDateToInput(newE));
    setEditDueDate(formatDateToInput(newD));
    setEditRoundName(`Pay Period ${formatShortDate(newS)} to ${formatShortDate(newE)}`);
  };

  // Reset to default anchor schedule
  const handleResetToDefault = () => {
    setEditStartDate(DEFAULT_ANCHOR_SCHEDULE.period_start);
    setEditEndDate(DEFAULT_ANCHOR_SCHEDULE.period_end);
    setEditDueDate(DEFAULT_ANCHOR_SCHEDULE.due_date.split('T')[0]);
    setEditRoundName(DEFAULT_ANCHOR_SCHEDULE.round_name || 'Pay Period 10/31/2026 to 11/14/2026');
  };

  // Save updated schedule and persist to database & local state
  const handleSaveSchedule = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editStartDate || !editEndDate) {
      setScheduleSaveError('Please specify both a period start date and end date.');
      return;
    }

    setIsSavingSchedule(true);
    setScheduleSaveError(null);
    setScheduleSaveSuccess(null);

    try {
      const res = await fetch('/api/hr/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          period_start: editStartDate,
          period_end: editEndDate,
          due_date: editDueDate,
          round_name: editRoundName,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save payroll schedule');
      }

      const resData = await res.json();
      const updatedSchedule = resData.schedule || computePayrollSchedule({
        period_start: editStartDate,
        period_end: editEndDate,
        due_date: editDueDate,
        round_name: editRoundName,
      });

      setSchedule(updatedSchedule);
      setLocalStoredSchedule(updatedSchedule);
      onUpdatePayrollRound?.(updatedSchedule);

      setScheduleSaveSuccess('âœ“ Payroll round & schedule successfully updated!');
      setTimeout(() => {
        setIsEditingSchedule(false);
        setScheduleSaveSuccess(null);
      }, 700);
    } catch (err: any) {
      console.error('Error saving payroll schedule:', err);
      setScheduleSaveError(err.message || 'Error saving payroll schedule');
    } finally {
      setIsSavingSchedule(false);
    }
  };

  // 3. Dynamic Fetch of Invoices Count from Database (scoped to active round when selected)
  const fetchInvoices = async () => {
    setIsLoadingInvoices(true);
    try {
      const url = activeRound?.id
        ? `/api/hr/invoices?round_id=${encodeURIComponent(activeRound.id)}`
        : '/api/hr/invoices';
      const res = await fetch(url);
      const data = await res.json();
      if (data.invoices && Array.isArray(data.invoices)) {
        setInvoices(data.invoices);
      }
    } catch (err) {
      console.warn('Failed to load invoices:', err);
    } finally {
      setIsLoadingInvoices(false);
    }
  };

  // 4. Dynamic Fetch of TSheets Ready Count from Employees / TSheets Integration
  const fetchTSheetsCount = async () => {
    setIsLoadingTSheets(true);
    try {
      const res = await fetch('/api/hr/employees');
      const data = await res.json();
      if (data.employees && Array.isArray(data.employees)) {
        const activeEmps = data.employees.filter((e: any) => e.status === 'Active');
        if (activeEmps.length > 0) {
          // Field crew active installers ready for payroll
          setTSheetsCount(activeEmps.length >= 12 ? 12 : activeEmps.length);
        }
      }
    } catch (err) {
      console.warn('Failed to load payroll employees count:', err);
    } finally {
      setIsLoadingTSheets(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [activeRound?.id]);

  useEffect(() => {
    fetchTSheetsCount();
  }, []);

  // Dynamic Invoices Metrics (scoped to active open round)
  const totalInvoices = invoices.length;
  const reviewedInvoices = invoices.filter(
    (i) => i.status === 'approved' || i.status === 'denied' || Boolean(i.reviewed_at) || Boolean(i.reviewed_by)
  ).length;
  const pendingInvoices = Math.max(0, totalInvoices - reviewedInvoices);
  const certifiedJobsCount = masterJobs.filter((j) => j.is_certified).length;

  const handleSaveAndCompleteRound = async () => {
    if (!activeRound?.id || isSavingRound) return;
    setRoundSaveError(null);
    setRoundSaveSuccess(null);
    setIsSavingRound(true);
    try {
      const res = await fetch(`/api/hr/rounds/${activeRound.id}/workflow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_and_complete' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRoundSaveError(data.error || 'Cannot save round while items are incomplete.');
        return;
      }
      setRoundSaveSuccess(`Saved & completed "${activeRound.round_name}".`);
      onRoundUpdated?.();
    } catch (err: any) {
      setRoundSaveError(err?.message || 'Failed to save payroll round.');
    } finally {
      setIsSavingRound(false);
    }
  };

  const recommendedStep =
    pendingInvoices > 0
      ? {
          stepNumber: 1,
          label: `Step 1: Review ${pendingInvoices} Pending Invoice${pendingInvoices === 1 ? '' : 's'}`,
          action: onOpenInvoiceReview,
        }
      : {
          stepNumber: 2,
          label: 'Step 2: Sync T-Sheets & Calculate Payroll',
          action: onOpenTSheetsSync,
        };

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-[#f2f5f9] text-slate-800 p-6 sm:p-10 font-sans select-none">
      <div className="max-w-6xl mx-auto w-full space-y-8">
        {/* Top Header Row: Greeting + Start Round & Primary Next-Step CTA */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
              Hello <span className="text-[#b70020]">{currentUser.name || 'Jaci'}</span>
            </h1>
            <p className="text-sm sm:text-base text-slate-600 font-medium mt-1">
              {todayFormatted}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeRound && (
              <button
                type="button"
                disabled={isSavingRound || pendingInvoices > 0}
                onClick={handleSaveAndCompleteRound}
                title={
                  pendingInvoices > 0
                    ? `${pendingInvoices} attached invoice(s) still pending review before this round can be saved`
                    : 'Save & complete this payroll round'
                }
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-bold shadow-xs transition cursor-pointer disabled:cursor-not-allowed"
              >
                <i className={`fa-solid ${isSavingRound ? 'fa-spinner fa-spin' : 'fa-check-double'} text-xs`} />
                <span>
                  {isSavingRound
                    ? 'Saving Round...'
                    : pendingInvoices > 0
                      ? `Save Round (${pendingInvoices} Pending)`
                      : 'Save & Complete Round'}
                </span>
              </button>
            )}
            {onOpenNewRoundModal && (
              <button
                type="button"
                onClick={onOpenNewRoundModal}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white hover:bg-slate-50 text-[#142543] border border-slate-300 text-sm font-bold shadow-xs transition cursor-pointer"
              >
                <i className="fa-solid fa-calendar-plus text-blue-600 text-xs" />
                <span>Start New Round</span>
              </button>
            )}
            <button
              type="button"
              onClick={recommendedStep.action}
              className="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-[#142543] hover:bg-[#1e3660] text-white text-sm font-bold shadow-md hover:shadow-lg transition cursor-pointer"
            >
              <span>{recommendedStep.label}</span>
              <i className="fa-solid fa-arrow-right text-xs" />
            </button>
          </div>
        </div>

        {roundSaveError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-xs font-bold flex items-center justify-between">
            <span>{roundSaveError}</span>
            <button type="button" onClick={() => setRoundSaveError(null)} className="text-rose-600 hover:underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}
        {roundSaveSuccess && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs font-bold flex items-center justify-between">
            <span>{roundSaveSuccess}</span>
            <button type="button" onClick={() => setRoundSaveSuccess(null)} className="text-emerald-600 hover:underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Dynamic Status / Metrics Banner Card */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_10px_rgba(0,0,0,0.04)] py-5 px-6 sm:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* 1. Active Payroll Round */}
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Active Payroll Round
                </span>
                {activeRound?.workflow_stage && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-extrabold uppercase">
                    {activeRound.workflow_stage.replace(/_/g, ' ')}
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-baseline gap-2 flex-wrap">
                {activeRound ? (
                  <>
                    <span className="text-base font-extrabold text-[#142543]">
                      {activeRound.round_name}
                    </span>
                    <span className="text-xs text-slate-600 font-medium">
                      ({activeRound.period_start} &ndash; {activeRound.period_end})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-lg font-extrabold text-red-600">
                      {schedule.daysRemaining} Days Left
                    </span>
                    <span className="text-sm text-slate-800 font-semibold">
                      ({schedule.periodStartDisplay} - {schedule.periodEndDisplay})
                    </span>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleOpenEditSchedule}
                  className="inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-[#2563EB] hover:bg-slate-100 transition cursor-pointer select-none"
                  title="Edit Next Payroll Period & Schedule"
                  aria-label="Edit Next Payroll Period"
                >
                  <i className="fa-solid fa-pen text-xs"></i>
                </button>
              </div>
              {(activeRound?.due_date || schedule.dueDateDisplay) && (
                <span className="text-xs text-slate-500 font-medium mt-0.5">
                  Due {activeRound?.due_date || schedule.dueDateDisplay}
                </span>
              )}
            </div>

            {/* 2. T-Sheets Ready */}
            <div className="flex flex-col">
              <button
                onClick={onOpenTSheetsSync}
                className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 hover:text-blue-600 transition group text-left cursor-pointer"
              >
                <span>T-Sheets Ready</span>
                <i className="fa-solid fa-chevron-right text-[10px] group-hover:translate-x-0.5 transition-transform"></i>
              </button>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-extrabold text-slate-900">
                  {isLoadingTSheets ? '...' : tSheetsCount}
                </span>
                <span className="text-xs text-slate-500 font-medium">active crew members</span>
              </div>
            </div>

            {/* 3. Invoices Submitted */}
            <div className="flex flex-col">
              <button
                onClick={onOpenInvoiceReview}
                className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 hover:text-blue-600 transition group text-left cursor-pointer"
              >
                <span>Subcontractor Invoices</span>
                <i className="fa-solid fa-chevron-right text-[10px] group-hover:translate-x-0.5 transition-transform"></i>
              </button>
              <div className="mt-1 flex items-baseline gap-2">
                <span className={`text-lg font-extrabold ${pendingInvoices > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                  {isLoadingInvoices ? '...' : `${pendingInvoices} Pending`}
                </span>
                <span className="text-xs text-slate-500 font-medium">
                  ({reviewedInvoices}/{totalInvoices} reviewed)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 1: BI-WEEKLY PAYROLL WORKFLOW (STEPS 1 -> 4) */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
                Bi-Weekly Payroll Workflow
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Follow steps 1 through 4 in order for each pay period
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Step 1: Review Invoices */}
            <button
              onClick={onOpenInvoiceReview}
              className={`bg-white rounded-xl p-5 border shadow-xs hover:shadow-md transition flex flex-col justify-between text-left group cursor-pointer ${
                pendingInvoices > 0
                  ? 'border-blue-400 ring-1 ring-blue-100'
                  : 'border-slate-200/90 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-extrabold">
                    STEP 1
                  </span>
                  <div className="w-9 h-9 rounded-lg bg-[#dbe8fd] flex items-center justify-center">
                    <i className="fa-solid fa-file-invoice-dollar text-[#1e60d2] text-base"></i>
                  </div>
                </div>
                <h3 className="text-sm font-bold text-slate-900">Review Sub Invoices</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  OCR &amp; match subcontractor invoices to job codes before payroll.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold">
                <span className={pendingInvoices > 0 ? 'text-red-600' : 'text-emerald-600'}>
                  {pendingInvoices > 0 ? `${pendingInvoices} to review` : 'All reviewed'}
                </span>
                <i className="fa-solid fa-arrow-right text-blue-600 group-hover:translate-x-1 transition-transform"></i>
              </div>
            </button>

            {/* Step 2: Sync T-Sheets & Calculate */}
            <button
              onClick={onOpenTSheetsSync}
              className={`bg-white rounded-xl p-5 border shadow-xs hover:shadow-md transition flex flex-col justify-between text-left group cursor-pointer ${
                pendingInvoices === 0
                  ? 'border-blue-400 ring-1 ring-blue-100'
                  : 'border-slate-200/90 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-extrabold">
                    STEP 2
                  </span>
                  <div className="w-9 h-9 rounded-lg bg-[#dbe8fd] flex items-center justify-center">
                    <span className="text-[#1e60d2] text-lg font-black leading-none">T</span>
                  </div>
                </div>
                <h3 className="text-sm font-bold text-slate-900">TSheets &amp; Pay Calc</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Sync timecards, apply prevailing wages &amp; export ConnectPay CSV.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold">
                <span className="text-slate-600">{tSheetsCount} crew ready</span>
                <i className="fa-solid fa-arrow-right text-blue-600 group-hover:translate-x-1 transition-transform"></i>
              </div>
            </button>

            {/* Step 3: Certified Payroll Forms */}
            <button
              onClick={onOpenJobCpReports || onOpenAuditVault}
              className="bg-white rounded-xl p-5 border border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-md transition flex flex-col justify-between text-left group cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-extrabold">
                    STEP 3
                  </span>
                  <div className="w-9 h-9 rounded-lg bg-[#dbe8fd] flex items-center justify-center">
                    <i className="fa-solid fa-file-signature text-[#1e60d2] text-base"></i>
                  </div>
                </div>
                <h3 className="text-sm font-bold text-slate-900">Certified Payroll (WH-347)</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Generate &amp; verify WH-347 and state compliance forms by job.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold">
                <span className="text-slate-600">{certifiedJobsCount} certified jobs</span>
                <i className="fa-solid fa-arrow-right text-blue-600 group-hover:translate-x-1 transition-transform"></i>
              </div>
            </button>

            {/* Step 4: Saved Rounds & Archive */}
            <button
              onClick={onOpenSavedRounds}
              className="bg-white rounded-xl p-5 border border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-md transition flex flex-col justify-between text-left group cursor-pointer"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-extrabold">
                    STEP 4
                  </span>
                  <div className="w-9 h-9 rounded-lg bg-[#dbe8fd] flex items-center justify-center">
                    <i className="fa-solid fa-layer-group text-[#1e60d2] text-base"></i>
                  </div>
                </div>
                <h3 className="text-sm font-bold text-slate-900">Saved Rounds &amp; Closeout</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Review finalized payroll rounds, reopen batches &amp; close out.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold">
                <span className="text-slate-600">View archive</span>
                <i className="fa-solid fa-arrow-right text-blue-600 group-hover:translate-x-1 transition-transform"></i>
              </div>
            </button>
          </div>
        </div>

        {/* SECTION 2: SETUP, DIRECTORIES & COMPLIANCE */}
        <div>
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 mb-3">
            Setup, Directories &amp; Compliance
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              onClick={onOpenContractIntake}
              className="bg-white rounded-xl p-4 border border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-sm transition flex items-center justify-between text-left group cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <i className="fa-solid fa-magnifying-glass-chart text-slate-700 text-base"></i>
                </div>
                <div>
                  <span className="text-sm font-bold text-slate-900 block">Contract Scanner</span>
                  <span className="text-[11px] text-slate-500">Prevailing wage intake</span>
                </div>
              </div>
              <i className="fa-solid fa-chevron-right text-xs text-slate-400 group-hover:text-blue-600 transition"></i>
            </button>

            <button
              onClick={onOpenMasterDirectory}
              className="bg-white rounded-xl p-4 border border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-sm transition flex items-center justify-between text-left group cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <i className="fa-solid fa-briefcase text-slate-700 text-base"></i>
                </div>
                <div>
                  <span className="text-sm font-bold text-slate-900 block">Master Jobs</span>
                  <span className="text-[11px] text-slate-500">{masterJobs.length} jobs &amp; wage scales</span>
                </div>
              </div>
              <i className="fa-solid fa-chevron-right text-xs text-slate-400 group-hover:text-blue-600 transition"></i>
            </button>

            <button
              onClick={onOpenAuditVault}
              className="bg-white rounded-xl p-4 border border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-sm transition flex items-center justify-between text-left group cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <i className="fa-solid fa-shield-halved text-slate-700 text-base"></i>
                </div>
                <div>
                  <span className="text-sm font-bold text-slate-900 block">Audit Vault</span>
                  <span className="text-[11px] text-slate-500">{auditRecords.length} compliance records</span>
                </div>
              </div>
              <i className="fa-solid fa-chevron-right text-xs text-slate-400 group-hover:text-blue-600 transition"></i>
            </button>

            <button
              onClick={onOpenSettings}
              className="bg-white rounded-xl p-4 border border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-sm transition flex items-center justify-between text-left group cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <i className="fa-solid fa-sliders text-slate-700 text-base"></i>
                </div>
                <div>
                  <span className="text-sm font-bold text-slate-900 block">HR Settings</span>
                  <span className="text-[11px] text-slate-500">Trades, rates &amp; workers</span>
                </div>
              </div>
              <i className="fa-solid fa-chevron-right text-xs text-slate-400 group-hover:text-blue-600 transition"></i>
            </button>
          </div>
        </div>
      </div>

      {/* Edit Payroll Schedule Modal */}
      {isEditingSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden flex flex-col font-sans">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center text-base shrink-0">
                  <i className="fa-solid fa-calendar-days"></i>
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#142543] tracking-tight">
                    Edit Next Payroll Schedule
                  </h3>
                  <p className="text-xs text-slate-500">
                    Set upcoming pay period dates &amp; automatic rollover
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingSchedule(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fa-solid fa-xmark text-sm"></i>
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveSchedule} className="p-6 flex flex-col gap-4">
              {/* Preset Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Presets:
                </span>
                <button
                  type="button"
                  onClick={handleSetTwoWeekSpan}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 text-[#2563EB] hover:bg-blue-100 transition cursor-pointer"
                >
                  Standard 2-Week Span
                </button>
                <button
                  type="button"
                  onClick={handleAdvanceTwoWeeks}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer"
                >
                  +14 Days Forward
                </button>
                <button
                  type="button"
                  onClick={handleResetToDefault}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-500 hover:text-slate-800 transition cursor-pointer ml-auto"
                >
                  Reset Default
                </button>
              </div>

              {/* Date Fields Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Pay Period Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editStartDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB] bg-white text-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Starting date of work period
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Pay Period End Date
                  </label>
                  <input
                    type="date"
                    required
                    value={editEndDate}
                    onChange={(e) => setEditEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB] bg-white text-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Ending date (usually Saturday)
                  </span>
                </div>
              </div>

              {/* Due Date & Round Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Payroll Due Date
                  </label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB] bg-white text-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Due at 8:00 AM (usually following Monday)
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Payroll Round Name
                  </label>
                  <input
                    type="text"
                    value={editRoundName}
                    onChange={(e) => setEditRoundName(e.target.value)}
                    placeholder="Pay Period MM/DD/YY to MM/DD/YY"
                    className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB] bg-white text-slate-900"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Archive label in payroll rounds
                  </span>
                </div>
              </div>

              {/* Informational Rollover Banner */}
              <div className="bg-[#F1F4FD] border border-blue-200/80 rounded-xl p-3 flex items-start gap-2.5">
                <i className="fa-solid fa-circle-info text-[#2563EB] text-sm mt-0.5 shrink-0"></i>
                <p className="text-xs text-slate-700 leading-relaxed">
                  <strong>Automatic Two-Week Rollover:</strong> Once this scheduled date has passed, the system will automatically advance the period by another two weeks (14 days), continuously keeping the schedule updated until the next date.
                </p>
              </div>

              {/* Error & Success Messages */}
              {scheduleSaveError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-[#B70020] flex items-center gap-2">
                  <i className="fa-solid fa-circle-exclamation"></i>
                  <span>{scheduleSaveError}</span>
                </div>
              )}

              {scheduleSaveSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-800 flex items-center gap-2">
                  <i className="fa-solid fa-circle-check"></i>
                  <span>{scheduleSaveSuccess}</span>
                </div>
              )}

              {/* Modal Actions */}
              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100 mt-2">
                <button
                  type="button"
                  onClick={() => setIsEditingSchedule(false)}
                  disabled={isSavingSchedule}
                  className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSchedule}
                  className="px-5 py-2 rounded-lg text-xs font-bold bg-[#2563EB] hover:bg-blue-700 text-white shadow-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSavingSchedule ? (
                    <>
                      <i className="fa-solid fa-spinner fa-spin"></i>
                      <span>Saving Round...</span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-check"></i>
                      <span>Save &amp; Update Payroll Round</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
