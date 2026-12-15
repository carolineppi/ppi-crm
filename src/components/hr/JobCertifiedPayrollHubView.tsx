'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { MasterJob } from '@/app/hr/page';
import { CpFormType } from '@/lib/hr/cpPdfGenerator';
import { PayrollRoundSummary } from '@/components/hr/HrNavTabs';
import {
  PayrollScheduleComputed,
  formatShortDate,
  formatDateToInput,
  parseDateSafe,
} from '@/lib/hr/payroll-schedule';

interface GroupedInvoiceItem {
  id: string;
  invoice_number: string;
  contractor_name: string;
  amount: number;
  work_description: string;
  status: 'pending' | 'approved' | 'denied';
  is_calculated: boolean;
  calculated_gross_pay: number;
  piece_rate_balance: number;
  settlement_status: string;
  uploaded_at: string;
  invoice_date?: string;
  file_name?: string;
  file_url?: string;
  notes?: string;
  reviewed_by?: string;
  reviewed_at?: string;
  rejection_reason?: string;
}

interface GroupedJobSummary {
  job_id: string;
  job_number: string;
  job_name: string;
  address: string;
  state: string;
  county?: string;
  general_contractor: string;
  is_certified: boolean;
  required_form: CpFormType;
  paper_folder_location: string;
  next_report_number: number;
  invoices: GroupedInvoiceItem[];
  total_invoices_count: number;
  approved_invoices_count: number;
  calculated_invoices_count: number;
  uncalculated_invoices_count: number;
  total_invoice_amount: number;
  total_calculated_gross: number;
  total_certified_hours: number;
  in_house_workers_count: number;
  has_logged_report_for_period: boolean;
  logged_report_number?: number;
  compliance_status: 'ready' | 'needs_calculation' | 'logged' | 'no_work';
}

interface JobCertifiedPayrollHubViewProps {
  onBackToDashboard: () => void;
  onOpenJobCpForm: (job: MasterJob, initialPeriodEnd?: string) => void;
  onOpenCalculator: (job: MasterJob, invoice?: any) => void;
  masterJobs: MasterJob[];
  activeSchedule?: PayrollScheduleComputed | null;
  activeRound?: PayrollRoundSummary | null;
  currentUser?: any;
}

export default function JobCertifiedPayrollHubView({
  onBackToDashboard,
  onOpenJobCpForm,
  onOpenCalculator,
  masterJobs,
  activeSchedule,
  currentUser,
}: JobCertifiedPayrollHubViewProps) {
  // Period Selection State (defaults to active bi-weekly schedule or fallback span)
  const [periodStart, setPeriodStart] = useState<string>(() => {
    return activeSchedule?.period_start || '2026-10-31';
  });
  const [periodEnd, setPeriodEnd] = useState<string>(() => {
    return activeSchedule?.period_end || '2026-11-14';
  });

  // Keep period in sync if activeSchedule updates
  useEffect(() => {
    if (activeSchedule?.period_start && activeSchedule?.period_end) {
      setPeriodStart(activeSchedule.period_start);
      setPeriodEnd(activeSchedule.period_end);
    }
  }, [activeSchedule]);

  // Loading & Data State
  const [jobsSummary, setJobsSummary] = useState<GroupedJobSummary[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Selected Job for Detail & Form view
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'needs_calculation' | 'ready' | 'logged' | 'no_work'>('all');
  const [formFilter, setFormFilter] = useState<'all' | 'WH-347' | 'PA-LLC25' | 'VA-DOLI' | 'PORTAL-CSV'>('all');

  // Fetch grouped invoices from API
  const fetchGroupedData = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({
        period_start: periodStart,
        period_end: periodEnd,
      });
      const res = await fetch(`/api/hr/jobs/grouped-invoices?${qs.toString()}`);
      if (!res.ok) {
        throw new Error(`Failed to load grouped jobs (${res.status})`);
      }
      const data = await res.json();
      const jobs: GroupedJobSummary[] = data.jobs || [];
      setJobsSummary(jobs);

      // Auto-select first job if none selected or if previously selected is no longer present
      if (jobs.length > 0) {
        setSelectedJobId((prevId) => {
          if (prevId && jobs.some((j) => j.job_id === prevId)) {
            return prevId;
          }
          return jobs[0].job_id;
        });
      } else {
        setSelectedJobId(null);
      }
    } catch (err: any) {
      console.error('Error fetching grouped invoices by job:', err);
      setErrorMsg(err.message || 'Failed to load job certified payroll groups');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchGroupedData();
  }, [periodStart, periodEnd]);

  // Period Shift Controls
  const handleShiftPeriod = (days: number) => {
    const s = parseDateSafe(periodStart);
    const e = parseDateSafe(periodEnd);
    const newS = new Date(s.getTime() + days * 24 * 60 * 60 * 1000);
    const newE = new Date(e.getTime() + days * 24 * 60 * 60 * 1000);
    setPeriodStart(formatDateToInput(newS));
    setPeriodEnd(formatDateToInput(newE));
  };

  const handleResetToActiveSchedule = () => {
    if (activeSchedule) {
      setPeriodStart(activeSchedule.period_start);
      setPeriodEnd(activeSchedule.period_end);
    } else {
      setPeriodStart('2026-10-31');
      setPeriodEnd('2026-11-14');
    }
  };

  // Filtered Jobs
  const filteredJobs = useMemo(() => {
    return jobsSummary.filter((job) => {
      // Search filter
      const q = searchQuery.toLowerCase().trim();
      if (q) {
        const matchesJob =
          job.job_number.toLowerCase().includes(q) ||
          job.job_name.toLowerCase().includes(q) ||
          job.general_contractor.toLowerCase().includes(q) ||
          job.address.toLowerCase().includes(q);
        const matchesInv = job.invoices.some(
          (inv) =>
            inv.invoice_number.toLowerCase().includes(q) ||
            inv.contractor_name.toLowerCase().includes(q) ||
            inv.work_description.toLowerCase().includes(q)
        );
        if (!matchesJob && !matchesInv) return false;
      }

      // Status filter
      if (statusFilter !== 'all') {
        if (job.compliance_status !== statusFilter) return false;
      }

      // Form filter
      if (formFilter !== 'all') {
        if (job.required_form !== formFilter) return false;
      }

      return true;
    });
  }, [jobsSummary, searchQuery, statusFilter, formFilter]);

  // Keep selectedJob aligned with filteredJobs
  useEffect(() => {
    if (filteredJobs.length > 0) {
      if (!selectedJobId || !filteredJobs.find((j) => j.job_id === selectedJobId)) {
        setSelectedJobId(filteredJobs[0].job_id);
      }
    } else {
      setSelectedJobId(null);
    }
  }, [filteredJobs]);

  const selectedJob = useMemo(() => {
    if (!selectedJobId) return null;
    return filteredJobs.find((j) => j.job_id === selectedJobId) || null;
  }, [selectedJobId, filteredJobs]);

  const currentJobIndex = useMemo(() => {
    if (!selectedJob) return -1;
    return filteredJobs.findIndex((j) => j.job_id === selectedJob.job_id);
  }, [selectedJob, filteredJobs]);

  // Navigate to Next / Prev Job in Period
  const handleSelectNextJob = () => {
    if (filteredJobs.length === 0 || currentJobIndex === -1) return;
    const nextIdx = (currentJobIndex + 1) % filteredJobs.length;
    setSelectedJobId(filteredJobs[nextIdx].job_id);
  };

  const handleSelectPrevJob = () => {
    if (filteredJobs.length === 0 || currentJobIndex === -1) return;
    const prevIdx = (currentJobIndex - 1 + filteredJobs.length) % filteredJobs.length;
    setSelectedJobId(filteredJobs[prevIdx].job_id);
  };

  // Helper to resolve MasterJob object for modals
  const getMasterJobObj = (job: GroupedJobSummary): MasterJob => {
    const found = masterJobs.find((m) => m.id === job.job_id || m.job_number === job.job_number);
    if (found) return found;
    return {
      id: job.job_id,
      job_number: job.job_number,
      job_name: job.job_name,
      address: job.address,
      state: job.state,
      county: job.county,
      general_contractor: job.general_contractor,
      is_certified: job.is_certified,
      determination_notes: JSON.stringify({
        required_form: job.required_form,
        paper_folder_location: job.paper_folder_location,
        cp_tracking: {
          next_report_number: job.next_report_number,
        },
      }),
    };
  };

  // Helper for Form Standard Badge Color
  const getFormBadge = (formType: CpFormType) => {
    switch (formType) {
      case 'PA-LLC25':
        return {
          label: 'PA Form LLC-25',
          fullLabel: 'Pennsylvania LLC-25 (Prevailing Wage)',
          bg: 'bg-purple-50 text-purple-700 border-purple-200',
          icon: 'fa-solid fa-file-shield',
        };
      case 'VA-DOLI':
        return {
          label: 'VA DOLI Form',
          fullLabel: 'Virginia DOLI Pay Scale Certification',
          bg: 'bg-amber-50 text-amber-800 border-amber-200',
          icon: 'fa-solid fa-stamp',
        };
      case 'PORTAL-CSV':
        return {
          label: 'Portal CSV / EDI',
          fullLabel: 'Electronic Certified Payroll CSV / EDI',
          bg: 'bg-cyan-50 text-cyan-800 border-cyan-200',
          icon: 'fa-solid fa-file-csv',
        };
      case 'WH-347':
      default:
        return {
          label: 'Form WH-347',
          fullLabel: 'U.S. DOL Form WH-347 (Federal Standard)',
          bg: 'bg-blue-50 text-[#2563EB] border-blue-200',
          icon: 'fa-solid fa-file-invoice',
        };
    }
  };

  // Summary Metrics across jobs
  const metrics = useMemo(() => {
    let totalInvoices = 0;
    let totalAmount = 0;
    let calculatedInvoices = 0;
    let uncalculatedInvoices = 0;
    let readyCount = 0;
    let needsCalcCount = 0;
    let loggedCount = 0;

    jobsSummary.forEach((j) => {
      totalInvoices += j.total_invoices_count;
      totalAmount += j.total_invoice_amount;
      calculatedInvoices += j.calculated_invoices_count;
      uncalculatedInvoices += j.uncalculated_invoices_count;

      if (j.compliance_status === 'ready') readyCount++;
      if (j.compliance_status === 'needs_calculation') needsCalcCount++;
      if (j.compliance_status === 'logged') loggedCount++;
    });

    return {
      totalJobs: jobsSummary.length,
      totalInvoices,
      totalAmount,
      calculatedInvoices,
      uncalculatedInvoices,
      readyCount,
      needsCalcCount,
      loggedCount,
    };
  }, [jobsSummary]);

  return (
    <div className="flex-1 flex flex-col bg-[#F1F4FD] font-sans overflow-hidden h-full">
      {/* â”€â”€ Top Header Bar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] border border-blue-200">
              HR Module
            </span>
            <h1 className="text-base font-black text-[#142543] tracking-tight">
              Certified Payroll by Job &amp; Subcontractor Invoices
            </h1>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" title="Database Connected"></span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Review invoices grouped by job for the pay period, verify calculated wages, and generate the official certified payroll form for submittal.
          </p>
        </div>

        {/* Pay Period Selector & Quick Actions */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Bi-Weekly Schedule Navigation Pill */}
          <div className="flex items-center gap-1.5 bg-[#F1F4FD] border border-slate-300/80 rounded-xl px-2.5 py-1.5 shadow-2xs">
            <button
              onClick={() => handleShiftPeriod(-14)}
              title="Previous 2-Week Pay Period"
              className="w-6 h-6 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-[#2563EB] hover:border-blue-300 transition flex items-center justify-center cursor-pointer shadow-2xs"
            >
              <i className="fa-solid fa-chevron-left text-[10px]"></i>
            </button>
            <div className="text-center px-1">
              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block leading-none">
                Pay Period
              </span>
              <span className="text-xs font-black text-[#142543] font-mono whitespace-nowrap">
                {formatShortDate(parseDateSafe(periodStart))} &ndash; {formatShortDate(parseDateSafe(periodEnd))}
              </span>
            </div>
            <button
              onClick={() => handleShiftPeriod(14)}
              title="Next 2-Week Pay Period"
              className="w-6 h-6 rounded-md bg-white border border-slate-200 text-slate-600 hover:text-[#2563EB] hover:border-blue-300 transition flex items-center justify-center cursor-pointer shadow-2xs"
            >
              <i className="fa-solid fa-chevron-right text-[10px]"></i>
            </button>
            <button
              onClick={handleResetToActiveSchedule}
              title="Reset to Active Bi-Weekly Schedule"
              className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-white text-slate-600 border border-slate-200 hover:text-[#2563EB] hover:border-blue-300 transition cursor-pointer"
            >
              Active
            </button>
          </div>

          <button
            onClick={fetchGroupedData}
            disabled={isLoading}
            className="p-2 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs transition border border-slate-300 cursor-pointer shadow-xs"
            title="Refresh from Database"
          >
            <i className={`fa-solid fa-arrows-rotate text-xs ${isLoading ? 'animate-spin' : ''}`}></i>
          </button>

          <button
            onClick={onBackToDashboard}
            className="px-3 py-2 bg-white hover:bg-slate-50 text-[#142543] border border-slate-300 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <i className="fa-solid fa-arrow-left text-xs text-slate-500"></i>
            <span>Dashboard</span>
          </button>
        </div>
      </header>

      {/* â”€â”€ Subheader Filter Bar & Metrics â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <div className="bg-white border-b border-slate-200 px-6 py-2.5 shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        {/* Status Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px] mr-1">
            Filter:
          </span>
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-2.5 py-1 rounded-md font-bold transition text-xs cursor-pointer ${
              statusFilter === 'all'
                ? 'bg-[#142543] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#142543] hover:bg-slate-100'
            }`}
          >
            All Jobs ({jobsSummary.length})
          </button>

          <button
            onClick={() => setStatusFilter('needs_calculation')}
            className={`px-2.5 py-1 rounded-md font-bold transition flex items-center gap-1 cursor-pointer ${
              statusFilter === 'needs_calculation'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-amber-800 hover:bg-amber-50'
            }`}
          >
            <span>âš ï¸ Needs Calculation</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 text-amber-900 font-mono font-bold">
              {metrics.needsCalcCount}
            </span>
          </button>

          <button
            onClick={() => setStatusFilter('ready')}
            className={`px-2.5 py-1 rounded-md font-bold transition flex items-center gap-1 cursor-pointer ${
              statusFilter === 'ready'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            <span>âœ“ Ready for Form</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-mono font-bold">
              {metrics.readyCount}
            </span>
          </button>

          <button
            onClick={() => setStatusFilter('logged')}
            className={`px-2.5 py-1 rounded-md font-bold transition flex items-center gap-1 cursor-pointer ${
              statusFilter === 'logged'
                ? 'bg-purple-600 text-white shadow-xs'
                : 'text-purple-700 hover:bg-purple-50'
            }`}
          >
            <span>ðŸ“‹ Filed ({metrics.loggedCount})</span>
          </button>

          {/* Form Standard Filter */}
          <select
            value={formFilter}
            onChange={(e) => setFormFilter(e.target.value as any)}
            className="text-[11px] font-bold px-2.5 py-1 bg-slate-50 text-slate-700 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#2563EB] cursor-pointer ml-1"
          >
            <option value="all">All Form Types</option>
            <option value="WH-347">Federal WH-347</option>
            <option value="PA-LLC25">PA Form LLC-25</option>
            <option value="VA-DOLI">Virginia DOLI</option>
            <option value="PORTAL-CSV">Portal EDI / CSV</option>
          </select>
        </div>

        {/* Search Input */}
        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search job, invoice, contractor..."
            className="bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-lg px-2.5 py-1 text-xs text-slate-800 outline-none w-52 placeholder:text-slate-400"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1 text-slate-400 hover:text-slate-600 font-bold"
            >
              &times;
            </button>
          )}
        </div>
      </div>

      {/* â”€â”€ Main Split Screen Layout (Matches Invoices Page Style) â”€â”€â”€â”€â”€ */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* â”€â”€ Left Column: Job Queue List â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        <div className="w-full md:w-80 lg:w-96 bg-white border-r border-slate-200 flex flex-col shrink-0">
          <div className="p-3 border-b border-slate-100 bg-slate-50 text-[11px] text-slate-500 flex justify-between items-center">
            <span>
              <strong>{filteredJobs.length}</strong> Job(s) in Period
            </span>
            <span className="font-mono text-emerald-600 font-bold">
              ${metrics.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} Total
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                <span>Grouping invoices by job...</span>
              </div>
            ) : filteredJobs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                <span className="text-3xl block">ðŸ“‹</span>
                <span className="font-bold text-slate-700">No Jobs Found</span>
                <p>No jobs with invoices or activity match the selected filters for this period.</p>
                <button
                  onClick={() => {
                    setStatusFilter('all');
                    setFormFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold mt-1 cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              filteredJobs.map((job) => {
                const isSelected = selectedJob?.job_id === job.job_id;
                const formBadge = getFormBadge(job.required_form);

                return (
                  <div
                    key={job.job_id}
                    onClick={() => setSelectedJobId(job.job_id)}
                    className={`p-3.5 rounded-xl border transition cursor-pointer flex flex-col gap-2 ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-500 shadow-sm ring-1 ring-blue-500/20'
                        : 'bg-white hover:bg-slate-50 border-slate-200'
                    }`}
                  >
                    {/* Top Row: Job Number & Form Type Badge */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-blue-700">
                        [{job.job_number}]
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${formBadge.bg}`}>
                        {formBadge.label}
                      </span>
                    </div>

                    {/* Job Name */}
                    <div>
                      <h3 className="text-xs font-bold text-[#142543] line-clamp-1">
                        {job.job_name}
                      </h3>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        GC: {job.general_contractor || 'Commercial GC'} &bull; {job.state || 'MD'}
                      </p>
                    </div>

                    {/* Invoices & Status Summary Pill */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]">
                      <span className="text-slate-600 font-mono font-semibold">
                        {job.invoices.length} inv &bull; ${Number(job.total_invoice_amount || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                      </span>

                      {/* Calculation & Filing Status Badge */}
                      {job.compliance_status === 'logged' ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                          âœ“ Filed #{job.logged_report_number || job.next_report_number - 1}
                        </span>
                      ) : job.uncalculated_invoices_count > 0 ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          âš ï¸ {job.uncalculated_invoices_count} Uncalculated
                        </span>
                      ) : job.approved_invoices_count > 0 ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          âœ“ All Calculated
                        </span>
                      ) : job.total_certified_hours > 0 ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          âœ“ In-House Ready
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 text-slate-600">
                          No Invoices
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* â”€â”€ Right Main Workspace: Selected Job, Invoices & Form Submittal â”€â”€ */}
        <div className="flex-1 flex flex-col overflow-y-auto bg-slate-50">
          {selectedJob ? (
            <div className="flex-1 flex flex-col">
              {/* â”€â”€ Selected Job Top Bar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
              <div className="bg-white border-b border-slate-200 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0 shadow-xs">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#2563EB]">
                      JOB [{selectedJob.job_number}]
                    </span>
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${getFormBadge(selectedJob.required_form).bg}`}>
                      <i className={`${getFormBadge(selectedJob.required_form).icon} mr-1`}></i>
                      {getFormBadge(selectedJob.required_form).fullLabel}
                    </span>
                    {selectedJob.has_logged_report_for_period && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200">
                        âœ“ Report #{selectedJob.logged_report_number} Filed
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-black text-[#142543] mt-1">
                    {selectedJob.job_name}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    GC: <strong className="text-[#142543]">{selectedJob.general_contractor || 'Commercial Contractor'}</strong> &bull; Location: {selectedJob.address || `${selectedJob.state || 'MD'}`} &bull; Binder: <span className="font-mono text-slate-600">{selectedJob.paper_folder_location}</span>
                  </p>
                </div>

                {/* Stepper / Sequential Job Controls & Primary Fill Form Action */}
                <div className="flex items-center gap-2.5 flex-wrap">
                  {/* Prev / Next Job Buttons */}
                  <div className="flex items-center bg-slate-100 rounded-xl border border-slate-200 p-1">
                    <button
                      onClick={handleSelectPrevJob}
                      className="px-2 py-1 rounded-lg text-xs font-bold text-slate-600 hover:text-[#142543] hover:bg-white transition cursor-pointer"
                      title="Previous job in pay period"
                    >
                      <i className="fa-solid fa-chevron-left text-[10px] mr-1"></i>
                      <span>Prev</span>
                    </button>
                    <span className="text-[11px] font-mono px-2 text-slate-500 font-bold">
                      {currentJobIndex + 1} / {filteredJobs.length}
                    </span>
                    <button
                      onClick={handleSelectNextJob}
                      className="px-2 py-1 rounded-lg text-xs font-bold text-slate-600 hover:text-[#142543] hover:bg-white transition cursor-pointer"
                      title="Next job in pay period"
                    >
                      <span>Next</span>
                      <i className="fa-solid fa-chevron-right text-[10px] ml-1"></i>
                    </button>
                  </div>

                  {/* Primary Form Generation Button */}
                  <button
                    onClick={() => onOpenJobCpForm(getMasterJobObj(selectedJob), periodEnd)}
                    className="px-4 py-2.5 bg-[#2563EB] hover:bg-blue-600 text-white rounded-xl text-xs font-black transition shadow-sm flex items-center gap-2 shrink-0 cursor-pointer"
                    title={`Fill out and sign ${selectedJob.required_form} form for this job`}
                  >
                    <i className="fa-solid fa-file-signature text-xs"></i>
                    <span>Fill Out {selectedJob.required_form} Form</span>
                    <i className="fa-solid fa-arrow-right text-xs"></i>
                  </button>
                </div>
              </div>

              {/* â”€â”€ Split Workspace: Invoices List (Left) & Form Details Pane (Right) â”€â”€ */}
              <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
                {/* â”€â”€ Left Pane (62%): Invoices on Selected Job â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
                <div className="flex-1 lg:w-7/12 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white overflow-y-auto p-5 space-y-4">
                  {/* Invoices Status Header Ribbon */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F1F4FD] rounded-xl p-3.5 border border-slate-200">
                    <div>
                      <h4 className="text-xs font-bold text-[#142543] uppercase tracking-wider flex items-center gap-1.5">
                        <i className="fa-solid fa-receipt text-[#2563EB]"></i>
                        <span>Subcontractor Invoices on this Job ({selectedJob.invoices.length})</span>
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Period: <span className="font-mono font-bold text-[#142543]">{periodStart} to {periodEnd}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">
                          Approved Total
                        </span>
                        <span className="text-sm font-mono font-black text-slate-800">
                          ${Number(selectedJob.total_invoice_amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      <div className="h-6 w-px bg-slate-300"></div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">
                          Calculated Wages
                        </span>
                        <span className="text-sm font-mono font-black text-emerald-600">
                          ${Number(selectedJob.total_calculated_gross || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Calculation Status Checklist Alert */}
                  {selectedJob.uncalculated_invoices_count > 0 ? (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-900">
                      <i className="fa-solid fa-triangle-exclamation text-amber-600 text-sm mt-0.5 shrink-0"></i>
                      <div className="flex-1">
                        <p className="font-bold">
                          {selectedJob.uncalculated_invoices_count} of {selectedJob.approved_invoices_count} invoice(s) need prevailing wage pay calculation.
                        </p>
                        <p className="text-[11px] text-amber-800 mt-0.5">
                          Click &quot;Calculate Pay&quot; on the uncalculated invoice(s) below to break down employee wages before completing the certified payroll report.
                        </p>
                      </div>
                    </div>
                  ) : selectedJob.approved_invoices_count > 0 ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2.5 text-xs text-emerald-900">
                      <i className="fa-solid fa-circle-check text-emerald-600 text-sm shrink-0"></i>
                      <div className="flex-1">
                        <p className="font-bold">
                          All {selectedJob.approved_invoices_count} subcontractor invoice(s) have been calculated.
                        </p>
                        <p className="text-[11px] text-emerald-800 mt-0.5">
                          Total gross certified wages of ${Number(selectedJob.total_calculated_gross || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} are ready to populate on the official form.
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* Invoices List / Cards */}
                  <div className="space-y-3">
                    {selectedJob.invoices.length === 0 ? (
                      <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-500 space-y-2">
                        <i className="fa-solid fa-file-invoice text-3xl block text-slate-300"></i>
                        <p className="font-bold text-slate-700">No Invoices on File for this Pay Period</p>
                        <p>No subcontractor invoices were submitted or approved for this job during {periodStart} to {periodEnd}.</p>
                        <p className="text-[11px] text-slate-400">
                          If field work did not occur on this certified project, you can generate and submit a &quot;No Work Performed&quot; certified payroll filing using the form button on the right.
                        </p>
                      </div>
                    ) : (
                      selectedJob.invoices.map((inv) => (
                        <div
                          key={inv.id}
                          className={`rounded-xl border transition p-4 space-y-3 ${
                            inv.is_calculated
                              ? 'bg-white border-slate-200 shadow-2xs hover:border-slate-300'
                              : 'bg-amber-50/30 border-amber-300 shadow-xs'
                          }`}
                        >
                          {/* Invoice Top Row */}
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs font-bold text-[#142543]">
                                  {inv.invoice_number}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                                  inv.status === 'approved'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : inv.status === 'denied'
                                    ? 'bg-red-50 text-red-700 border border-red-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}>
                                  {inv.status === 'approved' ? 'âœ“ Approved' : inv.status}
                                </span>
                                {inv.reviewed_by && (
                                  <span className="text-[10px] text-slate-400">
                                    by {inv.reviewed_by}
                                  </span>
                                )}
                              </div>
                              <h5 className="text-sm font-bold text-[#142543] mt-1">
                                {inv.contractor_name}
                              </h5>
                            </div>

                            <div className="text-right">
                              <span className="text-[10px] text-slate-400 uppercase tracking-wider block font-bold">
                                Invoice Amount
                              </span>
                              <span className="text-base font-mono font-black text-slate-900">
                                ${Number(inv.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                              </span>
                            </div>
                          </div>

                          {/* Work Description & Notes */}
                          <div className="bg-slate-50/80 p-2.5 rounded-lg border border-slate-100 text-xs text-slate-600">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                              Work Description:
                            </span>
                            <p className="line-clamp-2">{inv.work_description || 'No work description specified.'}</p>
                            {inv.notes && (
                              <p className="text-[10px] text-amber-700 italic mt-1 pt-1 border-t border-slate-200">
                                Note: {inv.notes}
                              </p>
                            )}
                          </div>

                          {/* Calculation State & Direct Action */}
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs flex-wrap gap-2">
                            {inv.is_calculated ? (
                              <div className="flex items-center gap-3">
                                <span className="text-emerald-700 font-bold flex items-center gap-1.5 text-xs">
                                  <i className="fa-solid fa-circle-check text-emerald-600"></i>
                                  <span>Pay Calculated:</span>
                                  <strong className="font-mono text-emerald-800">${Number(inv.calculated_gross_pay || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>
                                </span>
                                <span className="text-[11px] text-slate-400 font-mono">
                                  Balance: ${Number(inv.piece_rate_balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 text-amber-800 font-bold text-xs">
                                <i className="fa-solid fa-clock text-amber-600"></i>
                                <span>Wage Calculation Pending</span>
                              </div>
                            )}

                            <div className="flex items-center gap-2">
                              {inv.file_url && (
                                <a
                                  href={inv.file_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 text-[#2563EB] rounded-lg text-xs font-semibold transition flex items-center gap-1 border border-slate-200"
                                  title="View invoice PDF in new tab"
                                >
                                  <i className="fa-solid fa-file-pdf text-[11px] text-red-600"></i>
                                  <span>PDF</span>
                                </a>
                              )}

                              {inv.is_calculated ? (
                                <button
                                  onClick={() => onOpenCalculator(getMasterJobObj(selectedJob), inv)}
                                  className="px-3 py-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-bold transition flex items-center gap-1 shadow-2xs cursor-pointer"
                                  title="Edit or adjust calculated prevailing wages"
                                >
                                  <i className="fa-solid fa-pen text-[10px] text-slate-400"></i>
                                  <span>Edit Pay</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => onOpenCalculator(getMasterJobObj(selectedJob), inv)}
                                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-black transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                                  title="Calculate prevailing wages for this invoice"
                                >
                                  <i className="fa-solid fa-calculator text-xs"></i>
                                  <span>Calculate Pay</span>
                                  <i className="fa-solid fa-arrow-right text-[10px]"></i>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* â”€â”€ Right Pane (38%): Form Details & Submittal Box â”€â”€ */}
                <div className="lg:w-5/12 p-6 overflow-y-auto space-y-5 bg-white text-[#142543]">
                  {/* Form Standard Overview Card */}
                  <div className="bg-[#F1F4FD] rounded-xl p-5 border border-slate-200 space-y-4 shadow-xs">
                    <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                      <span className="text-xs font-bold text-[#142543] uppercase tracking-wider flex items-center gap-1.5">
                        <i className="fa-solid fa-file-signature text-[#2563EB]"></i>
                        <span>Certified Payroll Filing Form</span>
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getFormBadge(selectedJob.required_form).bg}`}>
                        {getFormBadge(selectedJob.required_form).label}
                      </span>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Form Standard:</span>
                        <strong className="text-[#142543] font-semibold">{getFormBadge(selectedJob.required_form).fullLabel}</strong>
                      </div>
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Sequential Report #:</span>
                        <strong className="text-purple-700 font-mono text-sm">#{selectedJob.next_report_number}</strong>
                      </div>
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Pay Period Span:</span>
                        <strong className="text-slate-800 font-mono">{periodStart} to {periodEnd}</strong>
                      </div>
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Prime Contractor:</span>
                        <span className="text-slate-800 font-medium">{selectedJob.general_contractor || 'Commercial Contractor'}</span>
                      </div>
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Subcontractor (Our Role):</span>
                        <span className="text-[#142543] font-bold">Partition Plus Inc.</span>
                      </div>
                      <div className="flex justify-between items-center text-slate-600 pt-1 border-t border-slate-200">
                        <span>Physical Paper Folder:</span>
                        <span className="font-mono text-xs font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                          {selectedJob.paper_folder_location}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Form Filing Readiness Checklist */}
                  <div className="bg-white rounded-xl p-5 border border-slate-200 space-y-3.5 shadow-xs">
                    <h4 className="text-xs font-bold text-[#142543] uppercase tracking-wider flex items-center gap-1.5">
                      <i className="fa-solid fa-list-check text-slate-400"></i>
                      <span>Filing Readiness Checklist</span>
                    </h4>

                    <div className="space-y-2.5 text-xs">
                      {/* Check 1: Invoices Approved */}
                      <div className="flex items-start gap-2.5">
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] ${
                          selectedJob.approved_invoices_count > 0 || selectedJob.invoices.length === 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}>
                          <i className="fa-solid fa-check"></i>
                        </span>
                        <div>
                          <span className="font-bold text-slate-800">Installer Approval:</span>
                          <p className="text-[11px] text-slate-500">
                            {selectedJob.approved_invoices_count} of {selectedJob.invoices.length} subcontractor invoices approved by field lead.
                          </p>
                        </div>
                      </div>

                      {/* Check 2: Pay Calculations */}
                      <div className="flex items-start gap-2.5">
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] ${
                          selectedJob.uncalculated_invoices_count === 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700 font-bold'
                        }`}>
                          {selectedJob.uncalculated_invoices_count === 0 ? (
                            <i className="fa-solid fa-check"></i>
                          ) : (
                            <i className="fa-solid fa-exclamation"></i>
                          )}
                        </span>
                        <div>
                          <span className="font-bold text-slate-800">Subcontractor Wage Calculations:</span>
                          <p className={`text-[11px] ${selectedJob.uncalculated_invoices_count === 0 ? 'text-slate-500' : 'text-amber-700 font-semibold'}`}>
                            {selectedJob.calculated_invoices_count} of {selectedJob.approved_invoices_count} invoices calculated.
                            {selectedJob.uncalculated_invoices_count > 0 && ` (${selectedJob.uncalculated_invoices_count} pending)`}
                          </p>
                        </div>
                      </div>

                      {/* Check 3: In-House Employees */}
                      <div className="flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-blue-100 text-[#2563EB] flex items-center justify-center shrink-0 text-[10px]">
                          <i className="fa-solid fa-users"></i>
                        </span>
                        <div>
                          <span className="font-bold text-slate-800">In-House Crew Hours:</span>
                          <p className="text-[11px] text-slate-500">
                            {selectedJob.in_house_workers_count} employee(s) logged &bull; {selectedJob.total_certified_hours} certified hours on record.
                          </p>
                        </div>
                      </div>

                      {/* Check 4: Submittal Status */}
                      <div className="flex items-start gap-2.5">
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] ${
                          selectedJob.has_logged_report_for_period
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}>
                          <i className={`fa-solid ${selectedJob.has_logged_report_for_period ? 'fa-check' : 'fa-hourglass'}`}></i>
                        </span>
                        <div>
                          <span className="font-bold text-slate-800">Period Submittal State:</span>
                          <p className="text-[11px] text-slate-500">
                            {selectedJob.has_logged_report_for_period
                              ? `Report #${selectedJob.logged_report_number} logged and filed in archive.`
                              : 'Pending generation & submittal.'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Primary Form Action & Stepper Buttons */}
                  <div className="space-y-3 pt-2">
                    <button
                      onClick={() => onOpenJobCpForm(getMasterJobObj(selectedJob), periodEnd)}
                      className="w-full py-3.5 bg-[#2563EB] hover:bg-blue-600 text-white rounded-xl text-xs font-black transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <i className="fa-solid fa-file-signature text-sm"></i>
                      <span>
                        {selectedJob.has_logged_report_for_period
                          ? `Re-generate ${selectedJob.required_form} (Report #${selectedJob.logged_report_number})`
                          : selectedJob.invoices.length === 0
                          ? `Generate "No Work Performed" ${selectedJob.required_form}`
                          : `Complete ${selectedJob.required_form} Form`}
                      </span>
                      <i className="fa-solid fa-arrow-right text-xs"></i>
                    </button>

                    {/* Step to Next Job in Period */}
                    <button
                      onClick={handleSelectNextJob}
                      className="w-full py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-[#142543] rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                      title="Move to the next job in the pay period"
                    >
                      <span>Next Job in Period</span>
                      <i className="fa-solid fa-chevron-right text-[10px] text-slate-400"></i>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-slate-400">
              <i className="fa-solid fa-folder-open text-4xl block text-slate-300 mb-3"></i>
              <h3 className="text-base font-bold text-slate-700">No Job Selected</h3>
              <p className="text-xs max-w-sm mt-1 text-slate-500">
                Choose a job from the list on the left to review its subcontractor invoices, check prevailing wage calculations, and fill out its certified payroll form.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
