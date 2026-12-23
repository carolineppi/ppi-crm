'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  RefreshCw,
  Download,
  TrendingUp,
  Trophy,
  DollarSign,
  Clock,
  AlertTriangle,
  Percent,
  Layers,
  Globe,
  Building2,
  ArrowUpDown,
} from 'lucide-react';
import type {
  AnalyticsDateRange,
  EstimatorAnalyticsResult,
  EstimatorRowStats,
} from '@/lib/analytics/estimatorMetrics';
import PmAnalyticsPanel from '@/components/analytics/PmAnalyticsPanel';

const RANGE_OPTIONS: Array<{ value: AnalyticsDateRange; label: string }> = [
  { value: 'this_month', label: 'This Month' },
  { value: 'last_30', label: 'Last 30 Days' },
  { value: 'this_quarter', label: 'This Quarter' },
  { value: 'ytd', label: 'Year to Date' },
  { value: 'last_12m', label: 'Last 12 Months' },
  { value: 'all_time', label: 'All Time' },
  { value: 'custom', label: 'Custom' },
];

const FUNNEL_COLORS: Record<string, string> = {
  unassigned: 'bg-slate-400',
  in_progress: 'bg-blue-500',
  submitted: 'bg-indigo-600',
  won: 'bg-emerald-600',
  lost: 'bg-rose-500',
  no_bid: 'bg-amber-500',
};

function fmtCurrency(n: number): string {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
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
  EstimatorRowStats,
  | 'estimator'
  | 'activeCount'
  | 'submittedCount'
  | 'wonCount'
  | 'lostCount'
  | 'noBidCount'
  | 'allQuotedCount'
  | 'winRate'
  | 'dollarWinRate'
  | 'wonAmount'
  | 'avgDealSize'
  | 'avgMarkupPercent'
  | 'overdueActiveCount'
>;

export default function AdminAnalyticsPage() {
  const [activeTab, setActiveTab] = useState<'estimator' | 'pm'>('estimator');
  const [range, setRange] = useState<AnalyticsDateRange>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [estimatorFilter, setEstimatorFilter] = useState('ALL');
  const [includeHistorical, setIncludeHistorical] = useState(false);

  const [data, setData] = useState<
    | (EstimatorAnalyticsResult & {
        timings?: {
          contractsMs: number;
          bidRequestsMs: number;
          jobsMs: number;
          quoteCartsMs: number;
          profilesMs: number;
          computeMs: number;
          totalMs: number;
          counts: {
            contracts: number;
            bidRequests: number;
            jobs: number;
            quoteCarts: number;
          };
        };
      })
    | null
  >(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [sortKey, setSortKey] = useState<SortKey>('wonAmount');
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
      if (estimatorFilter !== 'ALL') sp.set('estimator', estimatorFilter);
      if (includeHistorical) sp.set('includeHistorical', 'true');

      const res = await fetch(`/api/admin/analytics/estimators?${sp.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || `Failed to load analytics (HTTP ${res.status}).`);
        return;
      }
      setData(json as EstimatorAnalyticsResult);
    } catch {
      setErrorMsg('Network error loading analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [range, customStart, customEnd, estimatorFilter, includeHistorical]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const sortedEstimators = useMemo(() => {
    const rows = [...(data?.estimators || [])];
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
      setSortDir(key === 'estimator' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const lines: string[] = [];
    lines.push('ESTIMATOR PERFORMANCE LEADERBOARD');
    lines.push(
      [
        'Estimator',
        'Active',
        'Submitted',
        'Won',
        'Lost (All GCs)',
        'No Bid',
        'All Quoted',
        'Win Rate %',
        'Dollar Win Rate %',
        'Won Amount',
        'Avg Deal Size',
        'Avg Markup %',
        'Avg Days to Win',
        'Overdue Active',
        'Open Pipeline $',
      ]
        .map(csvCell)
        .join(',')
    );
    for (const r of sortedEstimators) {
      lines.push(
        [
          r.estimator,
          r.activeCount,
          r.submittedCount,
          r.wonCount,
          r.lostCount,
          r.noBidCount,
          r.allQuotedCount,
          r.winRate,
          r.dollarWinRate,
          r.wonAmount,
          r.avgDealSize,
          r.avgMarkupPercent ?? '',
          r.avgDaysToWin ?? '',
          r.overdueActiveCount,
          r.openPipelineAmount,
        ]
          .map(csvCell)
          .join(',')
      );
    }

    lines.push('');
    lines.push('BIDDING PLATFORM PERFORMANCE');
    lines.push(
      ['Platform', 'Contract Leads', 'GC Invites', 'All Quoted', 'Won', 'Win Rate %', 'Won Amount']
        .map(csvCell)
        .join(',')
    );
    for (const p of data.platforms) {
      lines.push(
        [p.platform, p.leads, p.gcInvites, p.quotedCount, p.wonCount, p.winRate, p.wonAmount]
          .map(csvCell)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ppi-estimator-analytics-${data.range.key}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxTrendWon = useMemo(
    () => Math.max(1, ...(data?.monthlyTrend || []).map((m) => m.wonAmount)),
    [data]
  );
  const maxFunnelCount = useMemo(
    () => Math.max(1, ...(data?.funnel || []).map((f) => f.count)),
    [data]
  );
  const totalPlatformLeads = useMemo(
    () => Math.max(1, (data?.platforms || []).reduce((s, p) => s + p.leads, 0)),
    [data]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-5 sm:p-6 text-white shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-indigo-300 text-xs font-bold uppercase tracking-wider">
            <BarChart3 className="w-4 h-4" />
            <span>Admin Analytics</span>
          </div>
          <h1 className="text-2xl font-black tracking-tight">
            {activeTab === 'estimator' ? 'Estimator Reporting' : 'PM Reporting'}
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            {activeTab === 'estimator'
              ? 'Contract-level win rates (Won ÷ All Quoted), deal sizes, quote processing funnel, markup health, bidding platform conversion, and top general contractors.'
              : 'Project manager workload, gross margins (PO + CC spend), change orders, billing/unbilled backlog, retainage held, schedule adherence, and at-risk jobs.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'estimator' && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!data}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={loadAnalytics}
                disabled={isLoading}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 shadow-sm inline-flex gap-1 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('estimator')}
          className={`px-4 py-2 rounded-xl font-bold transition cursor-pointer ${
            activeTab === 'estimator'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Estimator Reporting
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('pm')}
          className={`px-4 py-2 rounded-xl font-bold transition cursor-pointer ${
            activeTab === 'pm'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          PM Reporting
        </button>
      </div>

      {activeTab === 'pm' ? (
        <PmAnalyticsPanel />
      ) : (
        <>
      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3 text-xs">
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
            <span>Estimator</span>
            <select
              value={estimatorFilter}
              onChange={(e) => setEstimatorFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-bold"
            >
              <option value="ALL">All Estimators</option>
              {(data?.availableEstimators || []).map((name) => (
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
            <span>• bids {data.timings.bidRequestsMs}ms ({data.timings.counts.bidRequests.toLocaleString()})</span>
            <span>• contracts {data.timings.contractsMs}ms ({data.timings.counts.contracts.toLocaleString()})</span>
            <span>• jobs {data.timings.jobsMs}ms ({data.timings.counts.jobs.toLocaleString()})</span>
            <span>• carts {data.timings.quoteCartsMs}ms ({data.timings.counts.quoteCarts.toLocaleString()})</span>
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
          Loading estimator analytics...
        </div>
      ) : data ? (
        <>
          {/* KPI Grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" /> Jobs Won
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">{data.kpis.wonCount}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                of {data.kpis.allQuotedCount} quoted contracts
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5" /> Total Won $
              </div>
              <div className="text-2xl font-black text-emerald-800 mt-1">
                {fmtCurrency(data.kpis.wonAmount)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Avg deal: <strong>{fmtCurrency(data.kpis.avgDealSize)}</strong>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-indigo-700 flex items-center gap-1">
                <Percent className="w-3.5 h-3.5" /> Win Rate (Won / Quoted)
              </div>
              <div className="text-2xl font-black text-indigo-800 mt-1">
                {fmtPct(data.kpis.overallWinRate)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                $ win rate: <strong>{fmtPct(data.kpis.dollarWeightedWinRate)}</strong>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-blue-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-blue-700 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" /> Open Pipeline $
              </div>
              <div className="text-2xl font-black text-blue-800 mt-1">
                {fmtCurrency(data.kpis.openPipelineAmount)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Avg markup: <strong>{fmtPct(data.kpis.avgMarkupPercent)}</strong>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-sm">
              <div className="text-[10px] font-bold uppercase text-amber-700 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Cycle &amp; Overdue
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {data.kpis.avgDaysToWin !== null ? `${data.kpis.avgDaysToWin}d` : '—'}
              </div>
              <div className="text-[11px] mt-0.5">
                <span className={data.kpis.overdueActiveCount > 0 ? 'text-rose-700 font-bold' : 'text-emerald-700 font-semibold'}>
                  {data.kpis.overdueActiveCount} overdue active
                </span>
                {data.kpis.onTimeRate !== null && (
                  <span className="text-slate-500"> • {data.kpis.onTimeRate}% on time</span>
                )}
              </div>
            </div>
          </div>

          {/* 12-Month Trend + Quote Processing Funnel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    <span>Trailing 12-Month Won Revenue</span>
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Hover any bar for monthly leads, won count, and won dollar total.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-12 gap-1.5 items-end h-44 pt-4">
                {data.monthlyTrend.map((m) => {
                  const pct = Math.max(4, Math.round((m.wonAmount / maxTrendWon) * 100));
                  return (
                    <div
                      key={m.month}
                      className="flex flex-col items-center gap-1 h-full justify-end group"
                      title={`${m.label}: ${m.wonCount} won (${fmtCurrency(m.wonAmount)}) • ${m.leads} leads`}
                    >
                      <span className="text-[9px] font-bold text-slate-500 opacity-0 group-hover:opacity-100 transition">
                        {m.wonCount}w
                      </span>
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          m.wonAmount > 0 ? 'bg-emerald-600 group-hover:bg-emerald-500' : 'bg-slate-200'
                        }`}
                        style={{ height: `${m.wonAmount > 0 ? pct : 6}%` }}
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
                  <Layers className="w-4 h-4 text-indigo-600" />
                  <span>Quote Processing Funnel</span>
                </h2>
                <p className="text-[11px] text-slate-500">
                  {data.kpis.totalLeads} contracts ({data.kpis.totalGcInvites} total GC invites) in range
                </p>
              </div>
              <div className="space-y-2.5 pt-1">
                {data.funnel.map((f) => {
                  const pct = Math.round((f.count / maxFunnelCount) * 100);
                  return (
                    <div key={f.stage} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700">{f.label}</span>
                        <span className="text-slate-600">
                          <strong className="text-slate-900">{f.count}</strong>
                          {f.amount > 0 ? ` • ${fmtCurrency(f.amount)}` : ''}
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${FUNNEL_COLORS[f.stage] || 'bg-slate-500'}`}
                          style={{ width: `${f.count > 0 ? Math.max(4, pct) : 0}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Estimator Performance Leaderboard */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black text-slate-900">Estimator Performance Leaderboard</h2>
              <span className="text-[11px] text-slate-500">
                Click column headers to sort • Win Rate = Won ÷ All Quoted (Won + Lost + Submitted + No Bid)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-100 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                  <tr>
                    {(
                      [
                        ['estimator', 'Estimator', 'text-left'],
                        ['activeCount', 'Active', 'text-right'],
                        ['submittedCount', 'Submitted', 'text-right'],
                        ['wonCount', 'Won', 'text-right'],
                        ['lostCount', 'Lost', 'text-right'],
                        ['noBidCount', 'No Bid', 'text-right'],
                        ['allQuotedCount', 'All Quoted', 'text-right'],
                        ['winRate', 'Win %', 'text-right'],
                        ['dollarWinRate', '$ Win %', 'text-right'],
                        ['wonAmount', 'Won $', 'text-right'],
                        ['avgDealSize', 'Avg Deal', 'text-right'],
                        ['avgMarkupPercent', 'Avg Markup', 'text-right'],
                        ['overdueActiveCount', 'Overdue', 'text-right'],
                      ] as Array<[SortKey, string, string]>
                    ).map(([key, label, align]) => (
                      <th key={key} className={`px-3 py-2.5 font-extrabold ${align} whitespace-nowrap`}>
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
                  {sortedEstimators.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="p-8 text-center text-slate-400">
                        No estimator activity found for this period.
                      </td>
                    </tr>
                  ) : (
                    sortedEstimators.map((r) => (
                      <tr key={r.estimator} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                          {r.estimator}
                        </td>
                        <td className="px-3 py-2.5 text-right">{r.activeCount}</td>
                        <td className="px-3 py-2.5 text-right text-indigo-700 font-semibold">
                          {r.submittedCount}
                        </td>
                        <td className="px-3 py-2.5 text-right text-emerald-700 font-black">
                          {r.wonCount}
                        </td>
                        <td className="px-3 py-2.5 text-right text-rose-700">{r.lostCount}</td>
                        <td className="px-3 py-2.5 text-right text-amber-700">{r.noBidCount}</td>
                        <td className="px-3 py-2.5 text-right font-semibold">{r.allQuotedCount}</td>
                        <td className="px-3 py-2.5 text-right font-black text-indigo-800">
                          {r.allQuotedCount > 0 ? `${r.winRate.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700">
                          {r.dollarWinRate > 0 ? `${r.dollarWinRate.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-black text-emerald-800 whitespace-nowrap">
                          {fmtCurrency(r.wonAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {r.wonCount > 0 ? fmtCurrency(r.avgDealSize) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">{fmtPct(r.avgMarkupPercent)}</td>
                        <td className="px-3 py-2.5 text-right">
                          {r.overdueActiveCount > 0 ? (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                              {r.overdueActiveCount}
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

          {/* Bidding Platforms + Top General Contractors */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-blue-600" />
                  <span>Leads &amp; Wins by Bidding Platform</span>
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Platform</th>
                      <th className="px-3 py-2 text-right">Leads</th>
                      <th className="px-3 py-2 text-right">Invites</th>
                      <th className="px-3 py-2 text-right">Won</th>
                      <th className="px-3 py-2 text-right">Win %</th>
                      <th className="px-3 py-2 text-right">Won $</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.platforms.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-400">
                          No leads recorded in this range.
                        </td>
                      </tr>
                    ) : (
                      data.platforms.map((p) => {
                        const sharePct = Math.round((p.leads / totalPlatformLeads) * 100);
                        return (
                          <tr key={p.platform} className="hover:bg-slate-50">
                            <td className="px-3 py-2">
                              <div className="font-bold text-slate-900">{p.platform}</div>
                              <div className="w-full h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden">
                                <div
                                  className="h-full bg-blue-500 rounded-full"
                                  style={{ width: `${Math.max(3, sharePct)}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right font-bold">{p.leads}</td>
                            <td className="px-3 py-2 text-right text-slate-500">{p.gcInvites}</td>
                            <td className="px-3 py-2 text-right font-black text-emerald-700">
                              {p.wonCount}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-indigo-800">
                              {p.quotedCount > 0 ? `${p.winRate.toFixed(1)}%` : '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-black text-emerald-800 whitespace-nowrap">
                              {fmtCurrency(p.wonAmount)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-slate-600" />
                  <span>Top General Contractors</span>
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Contractor</th>
                      <th className="px-3 py-2 text-right">Invites</th>
                      <th className="px-3 py-2 text-right">Won</th>
                      <th className="px-3 py-2 text-right">Lost</th>
                      <th className="px-3 py-2 text-right">Win %</th>
                      <th className="px-3 py-2 text-right">Won $</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.topGcs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-400">
                          No GC activity recorded in this range.
                        </td>
                      </tr>
                    ) : (
                      data.topGcs.map((g) => (
                        <tr key={g.clientCompany} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-bold text-slate-900 truncate max-w-[180px]">
                            {g.clientCompany}
                          </td>
                          <td className="px-3 py-2 text-right">{g.invites}</td>
                          <td className="px-3 py-2 text-right font-black text-emerald-700">
                            {g.wonCount}
                          </td>
                          <td className="px-3 py-2 text-right text-rose-700">{g.lostCount}</td>
                          <td className="px-3 py-2 text-right font-semibold text-indigo-800">
                            {g.winRate.toFixed(1)}%
                          </td>
                          <td className="px-3 py-2 text-right font-black text-emerald-800 whitespace-nowrap">
                            {fmtCurrency(g.wonAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      ) : null}
        </>
      )}
    </div>
  );
}
