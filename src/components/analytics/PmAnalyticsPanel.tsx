'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Briefcase,
  RefreshCw,
  Download,
  TrendingUp,
  DollarSign,
  AlertTriangle,
  Percent,
  Layers,
  Clock,
  Truck,
  ArrowUpDown,
  ExternalLink,
} from 'lucide-react';
import type { AnalyticsDateRange } from '@/lib/analytics/estimatorMetrics';
import type { PmAnalyticsResult, PmRowStats } from '@/lib/analytics/pmMetrics';

const RANGE_OPTIONS: Array<{ value: AnalyticsDateRange; label: string }> = [
  { value: 'this_month', label: 'This Month' },
  { value: 'last_30', label: 'Last 30 Days' },
  { value: 'this_quarter', label: 'This Quarter' },
  { value: 'ytd', label: 'Year to Date' },
  { value: 'last_12m', label: 'Last 12 Months' },
  { value: 'all_time', label: 'All Time' },
  { value: 'custom', label: 'Custom' },
];

function fmtCurrency(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  const val = Number(n);
  const abs = Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  return val < 0 ? `-$${abs}` : `$${abs}`;
}

function fmtSignedCurrency(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  const val = Number(n);
  if (val > 0) return `+${fmtCurrency(val)}`;
  return fmtCurrency(val);
}

function fmtPct(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return '—';
  return `${n.toFixed(1)}%`;
}

function csvCell(v: string | number | null | undefined): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

type SortKey = keyof Pick<
  PmRowStats,
  | 'pm'
  | 'activeJobs'
  | 'completedJobs'
  | 'revisedContractAmount'
  | 'expectedCost'
  | 'totalCost'
  | 'costVariance'
  | 'grossProfit'
  | 'grossMarginPercent'
  | 'netChangeOrders'
  | 'billedAmount'
  | 'unbilledBacklog'
  | 'retainageHeld'
  | 'avgDaysToFirstPo'
  | 'onTimeInstallPercent'
  | 'openFlagsCount'
>;

export default function PmAnalyticsPanel() {
  const [range, setRange] = useState<AnalyticsDateRange>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [pmFilter, setPmFilter] = useState('ALL');
  const [includeHistorical, setIncludeHistorical] = useState(false);

  const [data, setData] = useState<PmAnalyticsResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sortKey, setSortKey] = useState<SortKey>('revisedContractAmount');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const sp = new URLSearchParams();
      sp.set('range', range);
      if (range === 'custom') {
        if (customStart) sp.set('start', customStart);
        if (customEnd) sp.set('end', customEnd);
      }
      if (pmFilter !== 'ALL') sp.set('pm', pmFilter);
      if (includeHistorical) sp.set('includeHistorical', 'true');

      const res = await fetch(`/api/admin/analytics/pms?${sp.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || `Failed to load PM analytics (HTTP ${res.status}).`);
        return;
      }
      setData(json as PmAnalyticsResult);
    } catch {
      setErrorMsg('Network error loading PM analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [range, customStart, customEnd, pmFilter, includeHistorical]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const sortedPms = useMemo(() => {
    const rows = [...(data?.pms || [])];
    rows.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      const an = av === null ? -Infinity : Number(av);
      const bn = bv === null ? -Infinity : Number(bv);
      return sortDir === 'asc' ? an - bn : bn - an;
    });
    return rows;
  }, [data, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'pm' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const lines: string[] = [];
    lines.push('PM PERFORMANCE LEADERBOARD');
    lines.push(
      [
        'Project Manager',
        'Active Jobs',
        'Completed (Period)',
        'Revised Contract $',
        'PO Cost $',
        'CC Cost $',
        'Total Cost $ (PO+CC)',
        'Expected Cost $',
        'Matched Actual Cost $',
        'Cost Variance $ (Act-Exp)',
        'Cost Variance %',
        'Est. Cost Coverage Jobs',
        'Actual Profit $',
        'Actual Margin %',
        'Net COs (Period)',
        'Pending COs',
        'Billed (Period)',
        'Unbilled Backlog $',
        'Retainage Held $',
        'Avg Days to First PO',
        'Avg Days to Complete',
        'On-Time Install %',
        'Open Action Flags',
      ]
        .map(csvCell)
        .join(',')
    );
    for (const r of sortedPms) {
      lines.push(
        [
          r.pm,
          r.activeJobs,
          r.completedJobs,
          r.revisedContractAmount,
          r.poSpend,
          r.ccSpend,
          r.totalCost,
          r.expectedCost ?? '',
          r.expectedMatchedActualCost ?? '',
          r.costVariance ?? '',
          r.costVariancePercent ?? '',
          r.expectedCoverageJobs,
          r.grossProfit,
          r.grossMarginPercent ?? '',
          r.netChangeOrders,
          r.pendingCoCount,
          r.billedAmount,
          r.unbilledBacklog,
          r.retainageHeld,
          r.avgDaysToFirstPo ?? '',
          r.avgDaysToComplete ?? '',
          r.onTimeInstallPercent ?? '',
          r.openFlagsCount,
        ]
          .map(csvCell)
          .join(',')
      );
    }

    lines.push('');
    lines.push('DATA RECONCILIATION');
    lines.push(
      [
        'Total Jobs Fetched',
        'Active Shown',
        'Completed In Range',
        'Completed Outside Range',
        'Historical Excluded',
        'Unassigned Excluded',
        'Cancelled Excluded',
        'PM Filtered Out',
        'Total POs Fetched',
        'POs Matched',
        'POs Unmatched',
        'POs Cancelled',
      ]
        .map(csvCell)
        .join(',')
    );
    lines.push(
      [
        data.reconciliation.totalJobsFetched,
        data.reconciliation.activeJobs,
        data.reconciliation.completedInRange,
        data.reconciliation.completedOutsideRange,
        data.reconciliation.historicalExcludedCount,
        data.reconciliation.unassignedExcludedCount,
        data.reconciliation.cancelledExcludedCount,
        data.reconciliation.pmFilteredOutCount,
        data.reconciliation.totalPosFetched,
        data.reconciliation.matchedPosCount,
        data.reconciliation.unmatchedPosCount,
        data.reconciliation.cancelledPosCount,
      ]
        .map(csvCell)
        .join(',')
    );

    lines.push('');
    lines.push('AT-RISK / NEEDS ATTENTION JOBS');
    lines.push(
      [
        'Job #',
        'Project Name',
        'PM',
        'Status',
        'Revised Contract $',
        'Actual Cost $ (PO+CC)',
        'Expected Cost $',
        'Cost Variance $ (Act-Exp)',
        'Actual Profit $',
        'Margin %',
        'Risk Reasons',
      ]
        .map(csvCell)
        .join(',')
    );
    for (const j of data.atRiskJobs) {
      lines.push(
        [
          j.jobNumber || '',
          j.projectName,
          j.pm,
          j.status,
          j.revisedContractAmount,
          j.totalCost,
          j.expectedCost ?? '',
          j.costVariance ?? '',
          j.actualProfit,
          j.grossMarginPercent ?? '',
          j.reasons.join('; '),
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ppi-pm-analytics-${data.range.key}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxTrendBilled = useMemo(
    () => Math.max(1, ...(data?.monthlyTrend || []).map((m) => m.billedAmount)),
    [data]
  );
  const maxPipelineCount = useMemo(
    () => Math.max(1, ...(data?.phasePipeline || []).map((p) => p.count)),
    [data]
  );

  return (
    <div className="space-y-5">
      {/* Filters & Export Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRange(opt.value)}
                className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
                  range === opt.value
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={loadAnalytics}
              disabled={isLoading}
              className="p-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {range === 'custom' && (
            <>
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                <span>From</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
                <span>To</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900"
                />
              </label>
            </>
          )}

          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <span>Project Manager</span>
            <select
              value={pmFilter}
              onChange={(e) => setPmFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-bold"
            >
              <option value="ALL">All PMs</option>
              {(data?.availablePms || []).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-600 cursor-pointer ml-auto">
            <input
              type="checkbox"
              checked={includeHistorical}
              onChange={(e) => setIncludeHistorical(e.target.checked)}
            />
            <span>Include Historical Imports</span>
          </label>
        </div>

        {data?.timings && (
          <div className="pt-2 border-t border-slate-100 text-[10px] text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>Loaded in {(data.timings.totalMs / 1000).toFixed(2)}s</span>
            <span>• jobs {data.timings.jobsMs}ms ({data.timings.counts.jobs.toLocaleString()})</span>
            <span>• pos {data.timings.posMs}ms ({data.timings.counts.pos.toLocaleString()})</span>
            <span>• cos {data.timings.cosMs}ms ({data.timings.counts.cos.toLocaleString()})</span>
            <span>• apps {data.timings.appsMs}ms ({data.timings.counts.apps.toLocaleString()})</span>
            <span>• subs {data.timings.subsMs}ms ({data.timings.counts.subs.toLocaleString()})</span>
            <span>• tickets {data.timings.ticketsMs}ms ({data.timings.counts.tickets.toLocaleString()})</span>
            <span>• carts {data.timings.cartsMs}ms ({data.timings.counts.carts.toLocaleString()})</span>
            <span>• compute {data.timings.computeMs}ms</span>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isLoading && !data ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
          Loading PM analytics...
        </div>
      ) : data ? (
        <>
          {/* Truncation Warning */}
          {data.truncatedTables && data.truncatedTables.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Safety cap reached for: {data.truncatedTables.join(', ')}. Results may be incomplete.
              </span>
            </div>
          )}

          {/* Data Reconciliation Strip */}
          <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                <strong className="text-slate-900">
                  {data.reconciliation.evaluatedJobs.toLocaleString()}
                </strong>{' '}
                of{' '}
                <strong className="text-slate-900">
                  {data.reconciliation.totalJobsFetched.toLocaleString()}
                </strong>{' '}
                jobs shown ({data.reconciliation.activeJobs.toLocaleString()} active +{' '}
                {data.reconciliation.completedInRange.toLocaleString()} done)
              </span>
              {data.reconciliation.completedOutsideRange > 0 && (
                <span>
                  • {data.reconciliation.completedOutsideRange.toLocaleString()} done outside range
                </span>
              )}
              {data.reconciliation.historicalExcludedCount > 0 && (
                <span>
                  • {data.reconciliation.historicalExcludedCount.toLocaleString()} historical hidden
                </span>
              )}
              {data.reconciliation.unassignedExcludedCount > 0 && (
                <span>
                  • {data.reconciliation.unassignedExcludedCount.toLocaleString()} unassigned excluded
                </span>
              )}
              {data.reconciliation.cancelledExcludedCount > 0 && (
                <span>
                  • {data.reconciliation.cancelledExcludedCount.toLocaleString()} cancelled excluded
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500">
              <span>
                <strong className="text-slate-800">
                  {data.reconciliation.matchedPosCount.toLocaleString()}
                </strong>{' '}
                POs matched ({data.reconciliation.totalPosFetched.toLocaleString()} fetched)
              </span>
              <span>
                • Est. cost baseline:{' '}
                <strong className="text-slate-800">
                  {data.reconciliation.expectedCoverageJobs.toLocaleString()}
                </strong>
                /{data.reconciliation.evaluatedJobs.toLocaleString()} jobs
              </span>
            </div>
          </div>

          {/* KPI Summary Grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white rounded-2xl border border-teal-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-teal-700 flex items-center gap-1">
                <Briefcase className="w-3.5 h-3.5" /> Jobs Shown
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {data.kpis.activeJobs.toLocaleString()}
                <span className="text-xs font-bold text-slate-400 ml-1">active</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                <strong>{data.kpis.completedJobs.toLocaleString()}</strong> done •{' '}
                {fmtCurrency(data.kpis.revisedContractAmount)} total
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
                <Percent className="w-3.5 h-3.5" /> Actual Profit
              </div>
              <div
                className={`text-2xl font-black mt-1 ${
                  data.kpis.grossProfit < 0 ? 'text-rose-700' : 'text-emerald-800'
                }`}
              >
                {fmtCurrency(data.kpis.grossProfit)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Margin: <strong>{fmtPct(data.kpis.grossMarginPercent)}</strong> (Contract − PO/CC)
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-slate-600 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Cost vs Estimate
              </div>
              <div
                className={`text-2xl font-black mt-1 ${
                  data.kpis.costVariance === null
                    ? 'text-slate-400'
                    : data.kpis.costVariance > 0
                    ? 'text-rose-700'
                    : 'text-emerald-700'
                }`}
              >
                {fmtSignedCurrency(data.kpis.costVariance)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Est: <strong>{fmtCurrency(data.kpis.expectedCost)}</strong> vs Act:{' '}
                <strong>{fmtCurrency(data.kpis.expectedMatchedActualCost)}</strong> (
                {data.kpis.expectedCoverageJobs} jobs)
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-blue-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-blue-700 flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5" /> Actual Cost (PO+CC)
              </div>
              <div className="text-2xl font-black text-blue-800 mt-1">
                {fmtCurrency(data.kpis.totalCost)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                PO: {fmtCurrency(data.kpis.poSpend)} • CC: {fmtCurrency(data.kpis.ccSpend)} • CO:{' '}
                <strong>{fmtCurrency(data.kpis.netChangeOrders)}</strong>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-indigo-700 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Billed / Unbilled
              </div>
              <div className="text-2xl font-black text-indigo-800 mt-1">
                {fmtCurrency(data.kpis.billedAmount)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Unbilled: <strong>{fmtCurrency(data.kpis.unbilledBacklog)}</strong> • Ret:{' '}
                {fmtCurrency(data.kpis.retainageHeld)}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-amber-700 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Open Action Flags
              </div>
              <div className="text-2xl font-black text-amber-700 mt-1">
                {data.kpis.openActionFlags}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {data.kpis.pmActionReports} field • {data.kpis.damagedPoCount} dmg PO •{' '}
                {data.kpis.unpaidDepositTickets} deposit
              </div>
            </div>
          </div>

          {/* 12-Month Billing Trend + Job Phase Pipeline */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div>
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-indigo-600" />
                  <span>Trailing 12-Month Billed Revenue &amp; Completions</span>
                </h2>
                <p className="text-[11px] text-slate-500">
                  Hover any bar for monthly billed dollars and completed job count.
                </p>
              </div>
              <div className="grid grid-cols-12 gap-1.5 items-end h-44 pt-4">
                {data.monthlyTrend.map((m) => {
                  const pct = Math.max(4, Math.round((m.billedAmount / maxTrendBilled) * 100));
                  return (
                    <div
                      key={m.month}
                      className="flex flex-col items-center gap-1 h-full justify-end group"
                      title={`${m.label}: ${fmtCurrency(m.billedAmount)} billed • ${m.completedJobs} completed`}
                    >
                      <span className="text-[9px] font-bold text-slate-500 opacity-0 group-hover:opacity-100 transition">
                        {m.completedJobs}c
                      </span>
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          m.billedAmount > 0 ? 'bg-indigo-600 group-hover:bg-indigo-500' : 'bg-slate-200'
                        }`}
                        style={{ height: `${m.billedAmount > 0 ? pct : 6}%` }}
                      />
                      <span className="text-[9px] font-semibold text-slate-500 truncate w-full text-center">
                        {m.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
              <div>
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-teal-600" />
                  <span>Job Phase Pipeline</span>
                </h2>
                <p className="text-[11px] text-slate-500">
                  Assigned jobs grouped by current live status (unassigned jobs excluded).
                </p>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {data.phasePipeline.length === 0 ? (
                  <div className="text-xs text-slate-400 py-6 text-center">No assigned jobs found.</div>
                ) : (
                  data.phasePipeline.map((p) => {
                    const pct = Math.round((p.count / maxPipelineCount) * 100);
                    return (
                      <div key={p.status} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700">{p.label}</span>
                          <span className="text-slate-600">
                            <strong className="text-slate-900">{p.count}</strong> •{' '}
                            {fmtCurrency(p.amount)}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-teal-600"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* PM Performance Leaderboard */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-slate-900">PM Performance Leaderboard</h2>
              <span className="text-[11px] text-slate-500">
                COs adjust Contract $ only • Actual Profit = Contract $ − (PO + CC) • Cost Var. = Actual − Expected (jobs w/ est. cost)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                  <tr>
                    {(
                      [
                        ['pm', 'PM', 'text-left'],
                        ['activeJobs', 'Active', 'text-right'],
                        ['completedJobs', 'Done', 'text-right'],
                        ['revisedContractAmount', 'Contract $', 'text-right'],
                        ['expectedCost', 'Est. Cost', 'text-right'],
                        ['totalCost', 'PO + CC $', 'text-right'],
                        ['costVariance', 'Cost Var.', 'text-right'],
                        ['grossProfit', 'Act. Profit', 'text-right'],
                        ['grossMarginPercent', 'Margin %', 'text-right'],
                        ['netChangeOrders', 'Net CO $', 'text-right'],
                        ['billedAmount', 'Billed $', 'text-right'],
                        ['unbilledBacklog', 'Unbilled $', 'text-right'],
                        ['retainageHeld', 'Retainage', 'text-right'],
                        ['avgDaysToFirstPo', 'Days→PO', 'text-right'],
                        ['onTimeInstallPercent', 'On-Time %', 'text-right'],
                        ['openFlagsCount', 'Flags', 'text-right'],
                      ] as Array<[SortKey, string, string]>
                    ).map(([key, label, align]) => (
                      <th key={key} className={`px-2.5 py-2.5 font-extrabold ${align} whitespace-nowrap`}>
                        <button
                          type="button"
                          onClick={() => handleSort(key)}
                          className="inline-flex items-center gap-1 hover:text-slate-950 cursor-pointer"
                        >
                          <span>{label}</span>
                          <ArrowUpDown className="w-3 h-3 opacity-50" />
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedPms.length === 0 ? (
                    <tr>
                      <td colSpan={16} className="p-8 text-center text-slate-400">
                        No PM job data found for this period.
                      </td>
                    </tr>
                  ) : (
                    sortedPms.map((r) => (
                      <tr key={r.pm} className="hover:bg-slate-50">
                        <td className="px-2.5 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                          {r.pm}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold">{r.activeJobs}</td>
                        <td className="px-2.5 py-2.5 text-right text-emerald-700 font-bold">
                          {r.completedJobs}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-bold whitespace-nowrap">
                          {fmtCurrency(r.revisedContractAmount)}
                        </td>
                        <td
                          className="px-2.5 py-2.5 text-right text-slate-600 whitespace-nowrap"
                          title={
                            r.expectedCoverageJobs > 0
                              ? `${r.expectedCoverageJobs}/${r.evaluatedJobs} jobs with estimator cost (matched actual: ${fmtCurrency(r.expectedMatchedActualCost)})`
                              : 'No estimator cost data for these jobs'
                          }
                        >
                          {fmtCurrency(r.expectedCost)}
                        </td>
                        <td
                          className="px-2.5 py-2.5 text-right text-slate-700 whitespace-nowrap"
                          title={`PO: ${fmtCurrency(r.poSpend)} • CC: ${fmtCurrency(r.ccSpend)}`}
                        >
                          {fmtCurrency(r.totalCost)}
                        </td>
                        <td
                          className={`px-2.5 py-2.5 text-right font-black whitespace-nowrap ${
                            r.costVariance === null
                              ? 'text-slate-400'
                              : r.costVariance > 0
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                          }`}
                          title={
                            r.costVariancePercent !== null
                              ? `Actual − Expected (${r.costVariancePercent > 0 ? '+' : ''}${r.costVariancePercent.toFixed(1)}% vs est.; negative = under budget)`
                              : 'No estimator cost baseline'
                          }
                        >
                          {fmtSignedCurrency(r.costVariance)}
                        </td>
                        <td
                          className={`px-2.5 py-2.5 text-right font-semibold whitespace-nowrap ${
                            r.grossProfit < 0 ? 'text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          {fmtCurrency(r.grossProfit)}
                        </td>
                        <td
                          className={`px-2.5 py-2.5 text-right font-black ${
                            r.grossMarginPercent !== null && r.grossMarginPercent < 15
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {fmtPct(r.grossMarginPercent)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                          {fmtCurrency(r.netChangeOrders)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold text-indigo-800 whitespace-nowrap">
                          {fmtCurrency(r.billedAmount)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right whitespace-nowrap">
                          {fmtCurrency(r.unbilledBacklog)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right whitespace-nowrap text-slate-600">
                          {fmtCurrency(r.retainageHeld)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-slate-600">
                          {r.avgDaysToFirstPo !== null ? `${r.avgDaysToFirstPo}d` : '—'}
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-slate-600">
                          {fmtPct(r.onTimeInstallPercent)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {r.openFlagsCount > 0 ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                              {r.openFlagsCount}
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* At-Risk Jobs + Phase Durations & Top Suppliers */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-rose-50/70">
                <h2 className="text-sm font-black text-rose-950 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  <span>At-Risk / Needs Attention Jobs ({data.atRiskJobs.length})</span>
                </h2>
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {data.atRiskJobs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    No active jobs currently flagged at risk.
                  </div>
                ) : (
                  data.atRiskJobs.map((j) => (
                    <Link
                      key={j.jobId}
                      href={`/jobs/${j.jobId}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 transition text-xs group"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-bold text-slate-900 truncate group-hover:text-blue-700 flex items-center gap-1.5">
                          <span>
                            {j.jobNumber ? `[${j.jobNumber}] ` : ''}
                            {j.projectName}
                          </span>
                          <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 shrink-0" />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          PM: <strong>{j.pm}</strong> • {fmtCurrency(j.revisedContractAmount)} • Margin:{' '}
                          <strong
                            className={
                              j.grossMarginPercent !== null && j.grossMarginPercent < 15
                                ? 'text-rose-700'
                                : ''
                            }
                          >
                            {fmtPct(j.grossMarginPercent)}
                          </strong>
                          {j.costVariance !== null && (
                            <>
                              {' '}
                              • Cost Var:{' '}
                              <strong
                                className={
                                  j.costVariance > 0 ? 'text-rose-700' : 'text-emerald-700'
                                }
                              >
                                {fmtSignedCurrency(j.costVariance)}
                              </strong>
                            </>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {j.reasons.map((rs, idx) => (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold"
                            >
                              {rs}
                            </span>
                          ))}
                        </div>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              {/* Phase Durations */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-slate-600" />
                    <span>Avg Days per Phase</span>
                  </h2>
                </div>
                <div className="p-3 space-y-1.5 text-xs">
                  {data.phaseDurations.length === 0 ? (
                    <div className="text-center text-slate-400 py-4 text-[11px]">
                      Phase duration timestamps accumulate automatically as jobs move phases.
                    </div>
                  ) : (
                    data.phaseDurations.map((pd) => (
                      <div key={pd.phase} className="flex items-center justify-between px-2 py-1 rounded bg-slate-50">
                        <span className="font-bold text-slate-700">{pd.phase}</span>
                        <span className="text-slate-600">
                          <strong className="text-slate-900">{pd.avgDays}d</strong> ({pd.samples} samples)
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Top Suppliers */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-blue-600" />
                    <span>Top Suppliers (Period PO Spend)</span>
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] text-left border-collapse">
                    <thead className="bg-slate-100 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Supplier</th>
                        <th className="px-3 py-2 text-right">POs</th>
                        <th className="px-3 py-2 text-right">Spend</th>
                        <th className="px-3 py-2 text-right">Dmg</th>
                        <th className="px-3 py-2 text-right">On-Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.topSuppliers.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="p-4 text-center text-slate-400">
                            No PO spend in this range.
                          </td>
                        </tr>
                      ) : (
                        data.topSuppliers.map((sup) => (
                          <tr key={sup.vendor} className="hover:bg-slate-50">
                            <td className="px-3 py-1.5 font-bold text-slate-900 truncate max-w-[140px]">
                              {sup.vendor}
                            </td>
                            <td className="px-3 py-1.5 text-right">{sup.poCount}</td>
                            <td className="px-3 py-1.5 text-right font-bold whitespace-nowrap">
                              {fmtCurrency(sup.totalSpend)}
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              {sup.damageCount > 0 ? (
                                <span className="text-rose-700 font-bold">{sup.damageCount}</span>
                              ) : (
                                <span className="text-slate-400">0</span>
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              {fmtPct(sup.onTimeDeliveryRate)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
