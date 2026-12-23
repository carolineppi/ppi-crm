'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Briefcase,
  RefreshCw,
  Search,
  MapPin,
  Building2,
  Phone,
  Mail,
  UserCheck,
  Award,
  Inbox,
  Users,
  DollarSign,
  FileText,
  ClipboardCheck,
  UserPlus,
} from 'lucide-react';

interface JobRecord {
  id: string;
  bid_request_id: string | null;
  job_number: string | null;
  project_name: string;
  client_name: string | null;
  client_company: string | null;
  client_phone: string | null;
  client_email: string | null;
  address_street: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  scope_of_work: string | null;
  estimator_name: string | null;
  project_manager: string | null;
  pm_assigned_at: string | null;
  quote_amount: number | null;
  status: 'pending_setup' | 'scheduled' | 'in_progress' | 'completed' | 'on_hold';
  notes: string | null;
  won_confirmed_by: string | null;
  won_confirmed_at: string | null;
  scope_pdf_filename: string | null;
  scope_pdf_url: string | null;
  line_items: Array<{
    id: string;
    lineNumber: number;
    manufacturer?: string;
    sku?: string;
    description: string;
    quantity: number;
    unit?: string;
    unitPrice?: number;
  }> | null;
  po_summary?: { total: number; open: number; totalCost: number };
  co_summary?: { total: number; pending: number; netApproved: number };
  pay_summary?: { billed: number; paid: number };
  created_at: string;
}

const STATUS_LABELS: Record<JobRecord['status'], string> = {
  pending_setup: 'Pending Setup',
  scheduled: 'Scheduled',
  in_progress: 'In Progress',
  completed: 'Completed',
  on_hold: 'On Hold',
};

export default function JobsPage() {
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | JobRecord['status']>('ALL');
  const [pmFilter, setPmFilter] = useState<'ALL' | 'UNASSIGNED' | string>('ALL');
  const [customPmDraft, setCustomPmDraft] = useState<Record<string, string>>({});
  const [showCustomPmInput, setShowCustomPmInput] = useState<Record<string, boolean>>({});
  const [employeePms, setEmployeePms] = useState<string[]>([]);
  const [liveOnly, setLiveOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [totalJobs, setTotalJobs] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState<{
    totalJobs: number;
    unassignedPmCount: number;
    activeJobsCount: number;
    totalQuoteValue: number;
    pmCounts: Record<string, number>;
    statusCounts: Record<string, number>;
  }>({
    totalJobs: 0,
    unassignedPmCount: 0,
    activeJobsCount: 0,
    totalQuoteValue: 0,
    pmCounts: {},
    statusCounts: {},
  });
  const PAGE_SIZE = 60;

  const fetchJobs = async (opts?: {
    pageNum?: number;
    isLiveOnly?: boolean;
    search?: string;
    pm?: string;
    status?: 'ALL' | JobRecord['status'];
  }) => {
    setIsLoading(true);
    try {
      const targetPage = opts?.pageNum ?? page;
      const targetLive = opts?.isLiveOnly ?? liveOnly;
      const targetSearch = opts?.search ?? searchQuery;
      const targetPm = opts?.pm ?? pmFilter;
      const targetStatus = opts?.status ?? statusFilter;
      const qs = new URLSearchParams({
        page: String(targetPage),
        pageSize: String(PAGE_SIZE),
        scope: targetLive ? 'live' : 'all',
      });
      if (targetSearch.trim()) qs.set('search', targetSearch.trim());
      if (targetPm === 'UNASSIGNED') qs.set('pm', 'unassigned');
      else if (targetPm !== 'ALL') qs.set('pm', targetPm);
      if (targetStatus !== 'ALL') qs.set('status', targetStatus);

      const res = await fetch(`/api/jobs?${qs.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.jobs)) {
        setJobs(data.jobs);
        setTotalJobs(Number(data.total ?? data.jobs.length));
        setTotalPages(Number(data.totalPages ?? 1));
        if (data.summary) {
          setSummary(data.summary);
        }
      }
    } catch (err) {
      console.error('Failed to load jobs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchJobs({
      pageNum: page,
      isLiveOnly: liveOnly,
      search: searchQuery,
      pm: pmFilter,
      status: statusFilter,
    });
  }, [page, liveOnly, pmFilter, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchJobs({
        pageNum: 1,
        isLiveOnly: liveOnly,
        search: searchQuery,
        pm: pmFilter,
        status: statusFilter,
      });
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    fetch('/api/employees')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.pms) && d.pms.length > 0) setEmployeePms(d.pms);
      })
      .catch(() => {});
  }, []);

  const pmOptions = useMemo(() => {
    const set = new Set<string>(employeePms);
    Object.keys(summary.pmCounts).forEach((pm) => {
      if (pm) set.add(pm);
    });
    jobs.forEach((j) => {
      if (j.project_manager) set.add(j.project_manager);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [jobs, employeePms, summary.pmCounts]);

  const handleStatusChange = async (jobId: string, newStatus: JobRecord['status']) => {
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status: newStatus } : j)));
        fetchJobs();
      }
    } catch (err) {
      console.error('Failed to update job status:', err);
    }
  };

  const handleAssignPm = async (jobId: string, pmName: string | null) => {
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectManager: pmName || null }),
      });
      const data = await res.json();
      if (res.ok && data.job) {
        setJobs((prev) => prev.map((j) => (j.id === jobId ? data.job : j)));
        setShowCustomPmInput((prev) => ({ ...prev, [jobId]: false }));
        fetchJobs();
      }
    } catch (err) {
      console.error('Failed to assign project manager:', err);
    }
  };

  const unassignedPmCount = summary.unassignedPmCount;
  const activeJobsCount = summary.activeJobsCount;
  const totalQuoteValue = summary.totalQuoteValue;
  const filteredJobs = jobs;

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-800 p-3 sm:p-6 lg:p-8 space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-teal-950 rounded-2xl px-5 py-4 text-white shadow-lg border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
            <Briefcase className="w-6 h-6 text-emerald-300" />
            <span>Jobs &amp; Project Manager Assignment</span>
          </h1>
          <p className="text-xs text-emerald-100/80 mt-0.5">
            View won jobs, review their selected scope line items, and assign each job to a Project Manager.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition flex items-center gap-1.5 border border-white/10"
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Dispatch Feed</span>
          </Link>
          <Link
            href="/estimator"
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition flex items-center gap-1.5 border border-white/10"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Estimator Portal</span>
          </Link>
          <Link
            href="/install"
            className="px-3.5 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 text-xs font-bold transition flex items-center gap-1.5 border border-indigo-400/30"
          >
            <span>📅 Install Dept</span>
          </Link>
          <Link
            href="/pm"
            className="px-3.5 py-2 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 text-teal-200 text-xs font-bold transition flex items-center gap-1.5 border border-teal-400/30"
          >
            <span>📋 PM Portal</span>
          </Link>
          <Link
            href="/pricing"
            className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-xs font-bold transition flex items-center gap-1.5 border border-emerald-400/30"
          >
            <span>💰 Price Book</span>
          </Link>
          <Link
            href="/accounting"
            className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-bold transition flex items-center gap-1.5 border border-amber-400/30"
          >
            <span>🧾 Accounting</span>
          </Link>
          <Link
            href="/warehouse"
            className="px-3.5 py-2 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-orange-200 text-xs font-bold transition flex items-center gap-1.5 border border-orange-400/30"
          >
            <span>📦 Warehouse</span>
          </Link>
          <button
            type="button"
            onClick={() => fetchJobs()}
            disabled={isLoading}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/10"
            title="Refresh Jobs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Total Jobs
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">
            {summary.totalJobs.toLocaleString()}
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-amber-200 shadow-2xs bg-amber-50/30">
          <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block">
            Needs PM Assignment
          </span>
          <span className="text-2xl font-black text-amber-900 mt-1 block">
            {unassignedPmCount.toLocaleString()}
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-blue-200 shadow-2xs bg-blue-50/30">
          <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider block">
            Scheduled / In Progress
          </span>
          <span className="text-2xl font-black text-blue-900 mt-1 block">
            {activeJobsCount.toLocaleString()}
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-2xs bg-emerald-50/30">
          <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
            Total Job Value
          </span>
          <span className="text-2xl font-black text-emerald-900 mt-1 block">
            ${totalQuoteValue.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
          </span>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'pending_setup', 'scheduled', 'in_progress', 'completed', 'on_hold'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setStatusFilter(st);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    statusFilter === st
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st === 'ALL'
                    ? `All Statuses (${summary.totalJobs.toLocaleString()})`
                    : `${STATUS_LABELS[st]} (${(summary.statusCounts[st] || 0).toLocaleString()})`}
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setLiveOnly((prev) => !prev);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                liveOnly
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {liveOnly ? 'Live / Recent Only' : `All Unified Jobs (${totalJobs.toLocaleString()})`}
            </button>
            <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search job #, contractor, PM, address..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          </div>
        </div>

        {/* PM Filter Row */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs">
          <span className="text-[11px] font-bold text-slate-500 mr-1 flex items-center gap-1">
            <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
            Project Manager:
          </span>
          <button
            type="button"
            onClick={() => {
              setPmFilter('ALL');
              setPage(1);
            }}
            className={`px-2.5 py-1 rounded-lg font-bold transition ${
              pmFilter === 'ALL'
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All ({summary.totalJobs.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => {
              setPmFilter('UNASSIGNED');
              setPage(1);
            }}
            className={`px-2.5 py-1 rounded-lg font-bold transition ${
              pmFilter === 'UNASSIGNED'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            Unassigned PM ({unassignedPmCount.toLocaleString()})
          </button>
          {pmOptions.map((pm) => {
            const count = summary.pmCounts[pm] || 0;
            if (count === 0 && !employeePms.includes(pm)) return null;
            return (
              <button
                key={pm}
                type="button"
                onClick={() => {
                  setPmFilter(pm);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg font-bold transition ${
                  pmFilter === pm
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {pm} ({count.toLocaleString()})
              </button>
            );
          })}
        </div>
      </div>

      {/* Jobs Grid */}
      {isLoading ? (
        <div className="p-12 text-center text-slate-500 text-sm">Loading active jobs...</div>
      ) : filteredJobs.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-dashed border-slate-300 text-slate-500 text-sm">
          No jobs match the current filter. Confirm a bid as <strong>Won</strong> in the Estimator Portal to create a job.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredJobs.map((job) => {
            const fullAddress = [
              job.address_street,
              [job.address_city, job.address_state].filter(Boolean).join(', '),
              job.address_zip,
            ]
              .filter(Boolean)
              .join(' • ');

            const isCustomOpen = Boolean(showCustomPmInput[job.id]);

            return (
              <div
                key={job.id}
                className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${
                  job.project_manager ? 'border-l-emerald-600' : 'border-l-amber-500'
                } p-5 shadow-sm space-y-3`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                        {job.job_number || 'JOB'}
                      </span>
                      {job.quote_amount !== null && (
                        <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-800 flex items-center gap-0.5">
                          <DollarSign className="w-3 h-3 text-emerald-600" />
                          {Number(job.quote_amount).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      )}
                      {!job.project_manager && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          Needs PM
                        </span>
                      )}
                    </div>
                    <Link href={`/jobs/${job.id}`} className="block group">
                      <h2 className="text-base font-black text-slate-900 mt-1 group-hover:text-blue-700 group-hover:underline">
                        {job.project_name} →
                      </h2>
                    </Link>
                    {(() => {
                      const adjContract =
                        (Number(job.quote_amount) || 0) + (job.co_summary?.netApproved || 0);
                      const poCost = job.po_summary?.totalCost || 0;
                      const billed = job.pay_summary?.billed || 0;
                      const estMargin = adjContract - poCost;
                      const estMarginPct =
                        adjContract > 0 ? Math.round((estMargin / adjContract) * 1000) / 10 : null;
                      return (
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-600">
                          <span>
                            Adj. Contract: <strong className="font-mono text-slate-800">${adjContract.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            POs: <strong className="font-mono text-slate-800">${poCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Billed: <strong className="font-mono text-slate-800">${billed.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>
                          </span>
                          {estMarginPct !== null && (
                            <>
                              <span>•</span>
                              <span
                                className={`font-bold ${
                                  estMarginPct >= 20 ? 'text-emerald-700' : estMarginPct >= 0 ? 'text-blue-700' : 'text-rose-700'
                                }`}
                              >
                                Margin (less POs): {estMarginPct.toFixed(1)}%
                              </span>
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <select
                    value={job.status}
                    onChange={(e) => handleStatusChange(job.id, e.target.value as JobRecord['status'])}
                    className="text-xs font-bold rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-800"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* PM Assignment Bar */}
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                    <UserPlus className="w-4 h-4 text-blue-600 flex-shrink-0" />
                    <span>Project Manager:</span>
                  </div>

                  {isCustomOpen ? (
                    <div className="flex items-center gap-1.5 flex-1 sm:max-w-xs">
                      <input
                        type="text"
                        placeholder="Enter PM name..."
                        value={customPmDraft[job.id] || ''}
                        onChange={(e) =>
                          setCustomPmDraft((prev) => ({ ...prev, [job.id]: e.target.value }))
                        }
                        className="flex-1 px-2.5 py-1 rounded-lg border border-blue-300 bg-white text-xs font-semibold"
                      />
                      <button
                        type="button"
                        onClick={() => handleAssignPm(job.id, (customPmDraft[job.id] || '').trim())}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setShowCustomPmInput((prev) => ({ ...prev, [job.id]: false }))
                        }
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <select
                        value={job.project_manager || ''}
                        onChange={(e) => {
                          if (e.target.value === '__CUSTOM__') {
                            setShowCustomPmInput((prev) => ({ ...prev, [job.id]: true }));
                          } else {
                            handleAssignPm(job.id, e.target.value || null);
                          }
                        }}
                        className="text-xs font-bold rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-slate-900"
                      >
                        <option value="">-- Unassigned (Select PM) --</option>
                        {pmOptions.map((pm) => (
                          <option key={pm} value={pm}>
                            {pm}
                          </option>
                        ))}
                        <option value="__CUSTOM__">+ Enter Custom PM Name...</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Contractor & Address */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <div className="flex items-start gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                    <div>
                      <div className="font-bold text-slate-800">
                        {job.client_company || 'No Contractor Listed'}
                      </div>
                      {job.client_name && <div>{job.client_name}</div>}
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 flex-shrink-0" />
                    <div>{fullAddress || 'Address not specified on bid'}</div>
                  </div>
                  {(job.client_phone || job.client_email) && (
                    <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1 border-t border-slate-200/60">
                      {job.client_phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {job.client_phone}
                        </span>
                      )}
                      {job.client_email && (
                        <span className="flex items-center gap-1">
                          <Mail className="w-3 h-3 text-slate-400" />
                          {job.client_email}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {job.scope_of_work && (
                  <p className="text-xs text-slate-600 line-clamp-2">{job.scope_of_work}</p>
                )}

                {job.scope_pdf_filename && (
                  <div className="flex items-center gap-2 text-xs">
                    <FileText className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                    <span className="text-slate-500">Scope PDF:</span>
                    {job.scope_pdf_url ? (
                      <a
                        href={job.scope_pdf_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-blue-700 hover:underline truncate"
                      >
                        {job.scope_pdf_filename}
                      </a>
                    ) : (
                      <span className="font-bold text-slate-800 truncate">{job.scope_pdf_filename}</span>
                    )}
                  </div>
                )}

                {Array.isArray(job.line_items) && job.line_items.length > 0 && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/70">
                    <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                      Job Line Items ({job.line_items.length})
                    </div>
                    <div className="divide-y divide-slate-200/70 max-h-40 overflow-y-auto bg-white">
                      {job.line_items.map((li, idx) => (
                        <div
                          key={li.id || idx}
                          className="px-3 py-1.5 text-[11px] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="font-bold text-slate-900 w-7 flex-shrink-0">
                              {li.quantity}x
                            </span>
                            {(li.manufacturer || li.sku) && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 flex-shrink-0">
                                {[li.manufacturer, li.sku].filter(Boolean).join(' ')}
                              </span>
                            )}
                            <span className="text-slate-700 truncate">{li.description}</span>
                          </div>
                          {li.unitPrice !== undefined && li.unitPrice !== null && (
                            <span className="font-semibold text-slate-800 flex-shrink-0">
                              ${Number(li.unitPrice).toLocaleString('en-US', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                  <span className="flex items-center gap-1">
                    <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                    Estimator: <strong className="text-slate-700">{job.estimator_name || 'Unassigned'}</strong>
                  </span>
                  <span className="flex items-center gap-1 text-emerald-700 font-semibold">
                    <Award className="w-3.5 h-3.5" />
                    Confirmed Won by {job.won_confirmed_by || 'Estimator'}
                    {job.won_confirmed_at
                      ? ` • ${new Date(job.won_confirmed_at).toLocaleDateString()}`
                      : ''}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalJobs > 0 && (
        <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
          <span className="font-mono">
            Showing {((page - 1) * PAGE_SIZE + 1).toLocaleString()}&ndash;{Math.min(page * PAGE_SIZE, totalJobs).toLocaleString()} of {totalJobs.toLocaleString()} jobs
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage(1)}
              disabled={page <= 1}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold disabled:opacity-40 hover:bg-slate-50"
            >
              &laquo; First
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold disabled:opacity-40 hover:bg-slate-50"
            >
              &lsaquo; Prev
            </button>
            <span className="px-3 py-1.5 font-mono font-bold text-slate-900">
              Page {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-bold disabled:opacity-40 hover:bg-slate-50"
            >
              Next &rsaquo;
            </button>
            <button
              type="button"
              onClick={() => setPage(totalPages)}
              disabled={page >= totalPages}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold disabled:opacity-40 hover:bg-slate-50"
            >
              Last &raquo;
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
