'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, X, ExternalLink, CheckCircle2 } from 'lucide-react';
import AIAG702PrintModal from '@/components/AIAG702PrintModal';
import AirtableBlueHeader from '@/components/forms/AirtableBlueHeader';
import { groupItemsBySection } from '@/lib/pricing/quote-sections';

function fmt(n: number | null | undefined) {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

interface EstimateScopeRow {
  id: string;
  name: string;
  scopeType: string;
  section: string;
  supplier: string;
  material: number;
  freight: number;
  tax: number;
  labor: number;
  totalCost: number;
  sellPrice: number;
}

function buildEstimateRows(job: any, quoteCarts: any[], sovItems: any[]): EstimateScopeRow[] {
  const jobNum = job?.job_number || '';
  const cart = Array.isArray(quoteCarts) && quoteCarts.length > 0 ? quoteCarts[0] : null;

  // Prefer quote cart sections/items (PDF / quote categories) when available
  if (cart && Array.isArray(cart.items) && cart.items.length > 0) {
    const grouped = groupItemsBySection(
      cart.items,
      Array.isArray(cart.sections) ? cart.sections : [],
      Number(cart.markup_percent) || 0
    );
    const out: EstimateScopeRow[] = [];
    for (const g of grouped) {
      const suppliers = Array.from(
        new Set(
          (g.items || [])
            .map((it: any) => String(it?.manufacturer || '').trim())
            .filter(Boolean)
        )
      ).join(', ');
      const mat = round2(g.totals.materialCost);
      const freight = round2(g.totals.freight);
      const tax = round2((mat + freight) * ((Number(g.config.taxPercent) || 0) / 100));
      const labor = round2(g.config.installCost);

      if (g.config.pricingMode === 'furnish_and_install') {
        const sell = round2(g.totals.furnishSell + g.totals.installSell);
        out.push({
          id: `est-${g.config.id}-fi-${out.length}`,
          name: `${jobNum ? `${jobNum} - ` : ''}Furnish and Install - ${g.sectionName}`,
          scopeType: 'Furnish and Install',
          section: g.sectionName,
          supplier: suppliers,
          material: mat,
          freight,
          tax,
          labor,
          totalCost: round2(mat + freight + tax + labor),
          sellPrice: sell,
        });
      } else {
        out.push({
          id: `est-${g.config.id}-fo-${out.length}`,
          name: `${jobNum ? `${jobNum} - ` : ''}Furnish Only - ${g.sectionName}`,
          scopeType: 'Furnish Only',
          section: g.sectionName,
          supplier: suppliers,
          material: mat,
          freight,
          tax,
          labor: 0,
          totalCost: round2(mat + freight + tax),
          sellPrice: round2(g.totals.furnishSell),
        });
        if (g.totals.installSell > 0 || labor > 0) {
          out.push({
            id: `est-${g.config.id}-in-${out.length}`,
            name: `${jobNum ? `${jobNum} - ` : ''}Installation - ${g.sectionName}`,
            scopeType: 'Installation',
            section: g.sectionName,
            supplier: '',
            material: 0,
            freight: 0,
            tax: 0,
            labor,
            totalCost: labor,
            sellPrice: round2(g.totals.installSell),
          });
        }
      }

      for (const addon of g.config.addons || []) {
        const label = String(addon?.label || '').trim();
        const amount = round2(Number(addon?.amount) || 0);
        if (!label && amount === 0) continue;
        out.push({
          id: `est-${g.config.id}-ad-${out.length}`,
          name: `${jobNum ? `${jobNum} - ` : ''}${label || g.sectionName}`,
          scopeType: '',
          section: g.sectionName,
          supplier: '',
          material: 0,
          freight: 0,
          tax: 0,
          labor: 0,
          totalCost: 0,
          sellPrice: amount,
        });
      }
    }
    if (out.length > 0) return out;
  }

  // Next, use job.scope_items saved from Estimator Interface / Jaci's View
  const savedScope =
    Array.isArray(job?.scope_items) && job.scope_items.length > 0
      ? job.scope_items
      : Array.isArray(job?.line_items) && job.line_items.length > 0
        ? job.line_items
        : [];
  if (savedScope.length > 0) {
    return savedScope.map((li: any, idx: number) => {
      const desc = String(li.scope_item ?? li.description ?? li.name ?? `Scope ${idx + 1}`);
      const lower = desc.toLowerCase();
      const scopeType = lower.includes('furnish and install')
        ? 'Furnish and Install'
        : lower.includes('furnish only')
          ? 'Furnish Only'
          : lower.includes('install')
            ? 'Installation'
            : '';
      const mat = round2(Number(li.material_cost ?? li.material ?? 0));
      const freight = round2(Number(li.freight_cost ?? li.freight ?? 0));
      const tax = round2(Number(li.tax_cost ?? li.tax ?? 0));
      const labor = round2(Number(li.labor_cost ?? li.labor ?? 0));
      return {
        id: String(li.id || `li-${idx}`),
        name: `${jobNum ? `${jobNum} - ` : ''}${desc}`,
        scopeType,
        section: String(li.section ?? li.category ?? ''),
        supplier: String(li.supplier ?? li.vendor ?? ''),
        material: mat,
        freight,
        tax,
        labor,
        totalCost: round2(mat + freight + tax + labor),
        sellPrice: round2(Number(li.sell_price ?? li.total_price ?? li.amount ?? 0)),
      };
    });
  }

  // Fallback to contract SOV items
  return (sovItems || [])
    .filter((s: any) => s.source !== 'change_order')
    .map((s: any, idx: number) => ({
      id: String(s.id || `sov-${idx}`),
      name: `${jobNum ? `${jobNum} - ` : ''}${s.description || `Item ${idx + 1}`}`,
      scopeType: '',
      section: String(s.item_number || ''),
      supplier: '',
      material: 0,
      freight: 0,
      tax: 0,
      labor: 0,
      totalCost: 0,
      sellPrice: round2(Number(s.scheduled_value) || 0),
    }));
}

export default function ScheduleOfValuesPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [totalJobs, setTotalJobs] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [sovItems, setSovItems] = useState<any[]>([]);
  const [changeOrders, setChangeOrders] = useState<any[]>([]);
  const [payApps, setPayApps] = useState<any[]>([]);
  const [quoteCarts, setQuoteCarts] = useState<any[]>([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const [isCreatingSov, setIsCreatingSov] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [printPayApp, setPrintPayApp] = useState<any | null>(null);

  const fetchJobs = useCallback(async () => {
    setIsLoadingList(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      params.set('includeHistorical', 'true');
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      const res = await fetch(`/api/jobs?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.jobs)) {
        setJobs(data.jobs);
        setTotalJobs(typeof data.total === 'number' ? data.total : data.jobs.length);
        setTotalPages(typeof data.totalPages === 'number' ? data.totalPages : 1);
      }
    } finally {
      setIsLoadingList(false);
    }
  }, [page, pageSize, searchQuery]);

  useEffect(() => {
    const t = setTimeout(fetchJobs, 220);
    return () => clearTimeout(t);
  }, [fetchJobs]);

  const loadJobDetail = async (id: string) => {
    setSelectedId(id);
    setIsLoadingDetail(true);
    setNotice(null);
    try {
      const [jobRes, sovRes] = await Promise.all([
        fetch(`/api/jobs/${id}`),
        fetch(`/api/jobs/${id}/sov`),
      ]);
      const [jobData, sovData] = await Promise.all([jobRes.json(), sovRes.json()]);
      if (jobRes.ok && jobData.job) {
        setSelectedJob(jobData.job);
        setChangeOrders(Array.isArray(jobData.changeOrders) ? jobData.changeOrders : []);
        setPayApps(Array.isArray(jobData.payApplications) ? jobData.payApplications : []);
        setQuoteCarts(Array.isArray(jobData.quoteCarts) ? jobData.quoteCarts : []);
        setSovItems(
          Array.isArray(sovData.sovItems)
            ? sovData.sovItems
            : Array.isArray(jobData.sovItems)
              ? jobData.sovItems
              : []
        );
      }
    } finally {
      setIsLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (!selectedId && jobs.length > 0) {
      loadJobDetail(jobs[0].id);
    }
  }, [jobs, selectedId]);

  const handleCreateSov = async (isRetainageRelease: boolean) => {
    if (!selectedId || isCreatingSov) return;
    setIsCreatingSov(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/jobs/${selectedId}/pay-applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRetainageRelease }),
      });
      const data = await res.json();
      if (res.ok && data.payApplication) {
        setNotice(
          isRetainageRelease
            ? `Created Retainage Release SOV #${data.payApplication.application_number}.`
            : `Created SOV #${data.payApplication.application_number}.`
        );
        await loadJobDetail(selectedId);
        setPrintPayApp(data.payApplication);
      } else {
        setNotice(`Error: ${data.error || 'Failed to create SOV'}`);
      }
    } finally {
      setIsCreatingSov(false);
    }
  };

  const estimateRows = useMemo(
    () => buildEstimateRows(selectedJob, quoteCarts, sovItems),
    [selectedJob, quoteCarts, sovItems]
  );

  const estimateSums = useMemo(() => {
    return estimateRows.reduce(
      (acc, r) => ({
        material: round2(acc.material + r.material),
        freight: round2(acc.freight + r.freight),
        tax: round2(acc.tax + r.tax),
        labor: round2(acc.labor + r.labor),
        totalCost: round2(acc.totalCost + r.totalCost),
        sellPrice: round2(acc.sellPrice + r.sellPrice),
      }),
      { material: 0, freight: 0, tax: 0, labor: 0, totalCost: 0, sellPrice: 0 }
    );
  }, [estimateRows]);

  const latestPayApp = payApps[0] || null;
  const retainagePct = Number(
    latestPayApp?.completed_retainage_percent ?? selectedJob?.completed_retainage_percent ?? 10
  );

  // Billing Line Items: same scope items as Estimate/SOV with billing progress from latest pay app
  const billingLineItems = useMemo(() => {
    const latestG703: any[] = Array.isArray(latestPayApp?.g703_lines)
      ? latestPayApp.g703_lines
      : [];
    const contractSov = sovItems.filter((s: any) => s.source !== 'change_order');
    const sourceList =
      contractSov.length > 0
        ? contractSov.map((s: any, idx: number) => ({
            id: s.id,
            itemNumber: s.item_number || String(idx + 1).padStart(2, '0'),
            description: s.description || '',
            scheduledValue: round2(Number(s.scheduled_value) || 0),
          }))
        : estimateRows.map((e, idx) => ({
            id: e.id,
            itemNumber: String(idx + 1).padStart(2, '0'),
            description: e.name.replace(
              new RegExp(`^${selectedJob?.job_number || ''}\\s*-\\s*`),
              ''
            ),
            scheduledValue: e.sellPrice,
          }));

    return sourceList.map((row) => {
      const g703 =
        latestG703.find((l) => l.sovItemId === row.id) ||
        latestG703.find(
          (l) =>
            String(l.description || '').toLowerCase() ===
            String(row.description || '').toLowerCase()
        );
      const scheduledValue = round2(g703?.scheduledValue ?? row.scheduledValue);
      const prevApps = round2(
        (Number(g703?.previousCompleted) || 0) + (Number(g703?.thisPeriod) || 0)
      );
      const storedMaterials = round2(Number(g703?.storedMaterials) || 0);
      const totalCompleted = round2(prevApps + storedMaterials);
      const pctComplete =
        scheduledValue > 0 ? Math.round((totalCompleted / scheduledValue) * 100) : 0;
      const balanceToFinish = round2(scheduledValue - totalCompleted);
      const retainage = round2(totalCompleted * (retainagePct / 100));

      return {
        id: row.id,
        name: `${selectedJob?.job_number || ''}${selectedJob?.job_number ? ' - ' : ''}${row.itemNumber}`,
        description: row.description,
        scheduledValue,
        prevApps,
        storedMaterials,
        totalCompleted,
        pctComplete,
        balanceToFinish,
        retainage,
      };
    });
  }, [sovItems, estimateRows, latestPayApp, selectedJob, retainagePct]);

  const billingLineSums = useMemo(() => {
    return billingLineItems.reduce(
      (acc, r) => ({
        scheduledValue: round2(acc.scheduledValue + r.scheduledValue),
        prevApps: round2(acc.prevApps + r.prevApps),
        storedMaterials: round2(acc.storedMaterials + r.storedMaterials),
        totalCompleted: round2(acc.totalCompleted + r.totalCompleted),
        balanceToFinish: round2(acc.balanceToFinish + r.balanceToFinish),
        retainage: round2(acc.retainage + r.retainage),
      }),
      {
        scheduledValue: 0,
        prevApps: 0,
        storedMaterials: 0,
        totalCompleted: 0,
        balanceToFinish: 0,
        retainage: 0,
      }
    );
  }, [billingLineItems]);

  // Change Orders billing rows
  const coRows = useMemo(() => {
    const latestG703: any[] = Array.isArray(latestPayApp?.g703_lines)
      ? latestPayApp.g703_lines
      : [];
    return changeOrders.map((co: any, idx: number) => {
      const g703 = latestG703.find(
        (l) =>
          l.source === 'change_order' &&
          String(l.description || '').toLowerCase().includes(String(co.co_number || '').toLowerCase())
      );
      const price = round2(Number(co.amount) || 0);
      const billedPrev = round2(
        (Number(g703?.previousCompleted) || 0) + (Number(g703?.thisPeriod) || 0)
      );
      const stored = round2(Number(g703?.storedMaterials) || 0);
      const totalCompleted = round2(billedPrev + stored);
      const pct = price > 0 ? Math.round((totalCompleted / price) * 100) : 0;
      const balance = round2(price - totalCompleted);
      const retainage = round2(totalCompleted * (retainagePct / 100));
      return {
        id: co.id || `co-${idx}`,
        name: `${selectedJob?.job_number || ''}${selectedJob?.job_number ? ' - ' : ''}${co.co_number || `CO-${idx + 1}`}`,
        description: `${co.co_number || ''} ${co.title ? `- ${co.title}` : ''}`.trim(),
        price,
        billedPrev,
        stored,
        totalCompleted,
        pct,
        balance,
        retainage,
      };
    });
  }, [changeOrders, latestPayApp, selectedJob, retainagePct]);

  const coSums = useMemo(() => {
    return coRows.reduce(
      (acc, r) => ({
        price: round2(acc.price + r.price),
        billedPrev: round2(acc.billedPrev + r.billedPrev),
        stored: round2(acc.stored + r.stored),
        totalCompleted: round2(acc.totalCompleted + r.totalCompleted),
        balance: round2(acc.balance + r.balance),
        retainage: round2(acc.retainage + r.retainage),
      }),
      { price: 0, billedPrev: 0, stored: 0, totalCompleted: 0, balance: 0, retainage: 0 }
    );
  }, [coRows]);

  const contractPlusCos = round2(
    (billingLineSums.scheduledValue || Number(selectedJob?.quote_amount) || 0) + coSums.price
  );
  const previouslyBilledSov = round2(billingLineSums.totalCompleted + coSums.totalCompleted);
  const amountRemaining = round2(contractPlusCos - previouslyBilledSov);
  const pctCompleted =
    contractPlusCos > 0 ? Math.round((previouslyBilledSov / contractPlusCos) * 100) : 0;

  const buildJobTitle = (j: any) => {
    if (!j) return '';
    return [j.job_number, j.project_name || 'Untitled Job', j.client_company]
      .filter(Boolean)
      .join(' - ');
  };

  return (
    <div className="bg-white min-h-screen text-slate-900 flex flex-col lg:flex-row">
      <AirtableBlueHeader title="Jobs" />

      {/* Left Jobs Sidebar */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-screen">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h1 className="text-sm font-bold text-slate-900">Jobs</h1>
          <Link
            href="/accounting"
            className="text-[11px] font-semibold text-blue-600 hover:underline"
          >
            Accounting Queue →
          </Link>
        </div>

        <div className="px-3 py-2.5 border-b border-slate-200">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search jobs..."
              className="w-full pl-8 pr-7 py-1.5 rounded-md border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
          {isLoadingList ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading jobs...</div>
          ) : jobs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No jobs match.</div>
          ) : (
            jobs.map((j) => {
              const isSelected = j.id === selectedId;
              const badge = j.contract_status || j.status || 'Contract Received';
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => loadJobDetail(j.id)}
                  className={`w-full text-left px-4 py-3 transition space-y-1 cursor-pointer ${
                    isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[11px] font-semibold text-slate-900 leading-snug line-clamp-2">
                    {buildJobTitle(j)}
                  </div>
                  <span className="inline-block px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-[10px] font-medium">
                    {badge}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
          <span>{totalJobs.toLocaleString()} jobs</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1 || isLoadingList}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <span className="px-1 font-semibold">
              {page}/{totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || isLoadingList}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </aside>

      {/* Right AIA Billing - Schedule of Values Workspace */}
      <div className="flex-1 bg-white overflow-y-auto lg:max-h-screen">
        {!selectedJob || isLoadingDetail ? (
          <div className="p-16 text-center text-xs text-slate-400">
            {isLoadingDetail ? 'Loading Schedule of Values...' : 'Select a job on the left.'}
          </div>
        ) : (
          <div className="flex flex-col">
            <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {buildJobTitle(selectedJob)}
              </h2>
              <Link
                href="/accounting"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0"
              >
                <span>Edit Pay Apps</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="p-6 max-w-6xl space-y-6 text-xs">
              {notice && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    {notice}
                  </span>
                  <button onClick={() => setNotice(null)} className="text-emerald-700 hover:underline cursor-pointer">
                    Dismiss
                  </button>
                </div>
              )}

              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  AIA Billing - Schedule of Values
                </h1>
              </div>

              {/* 1. Job Totals */}
              <div className="space-y-2.5">
                <h3 className="text-base font-bold text-slate-900">Job Totals</h3>
                <div className="rounded-xl bg-[#e6f3ff] p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <div className="text-[11px] font-medium text-slate-600">
                      Contract Amount Plus COs (Accounting Edited)
                    </div>
                    <div className="text-lg font-bold text-slate-900 mt-1 font-mono">
                      {fmt(contractPlusCos)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-600">
                      Previously Billed SOV
                    </div>
                    <div className="text-lg font-bold text-slate-900 mt-1 font-mono">
                      {fmt(previouslyBilledSov)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-600">
                      Amount Remaining
                    </div>
                    <div className="text-lg font-bold text-slate-900 mt-1 font-mono">
                      {fmt(amountRemaining)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-600">% Completed</div>
                    <div className="text-lg font-bold text-slate-900 mt-1 font-mono">
                      {pctCompleted}%
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Most Recent SOV Created On + Action Buttons */}
              <div className="rounded-xl bg-[#f3f5f8] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-6">
                  <span className="text-base font-bold text-slate-900">
                    Most Recent SOV Created On:
                  </span>
                  <span className="text-base font-bold text-slate-900 font-mono">
                    {latestPayApp?.created_at
                      ? new Date(latestPayApp.created_at).toLocaleString()
                      : 'None yet'}
                  </span>
                </div>
                <div className="flex flex-col gap-2 w-full sm:w-56">
                  <button
                    type="button"
                    disabled={isCreatingSov}
                    onClick={() => handleCreateSov(false)}
                    className="w-full px-4 py-2 rounded-lg bg-[#1b73e8] hover:bg-[#155ec0] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <span>Create New SOV</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isCreatingSov}
                    onClick={() => handleCreateSov(true)}
                    className="w-full px-4 py-2 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <span>Bill Retainage</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 3. Estimate Table (PDF / Quote Scope Categories with Cost Breakouts) */}
              <div className="space-y-2.5">
                <h3 className="text-base font-bold text-slate-900">Estimate</h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="px-2.5 py-2 w-8">#</th>
                        <th className="px-2.5 py-2 min-w-[200px]">Name</th>
                        <th className="px-2.5 py-2 min-w-[130px]">Scope Item</th>
                        <th className="px-2.5 py-2 min-w-[140px]">Section</th>
                        <th className="px-2.5 py-2 min-w-[110px]">Supplier</th>
                        <th className="px-2.5 py-2 text-right">Material $</th>
                        <th className="px-2.5 py-2 text-right">Freight $</th>
                        <th className="px-2.5 py-2 text-right">Tax $</th>
                        <th className="px-2.5 py-2 text-right">Labor $</th>
                        <th className="px-2.5 py-2 text-right">Total Cost $</th>
                        <th className="px-2.5 py-2 text-right">Sell Price $</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {estimateRows.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="px-3 py-5 text-center text-slate-400">
                            No estimate scope items found for this job.
                          </td>
                        </tr>
                      ) : (
                        estimateRows.map((row, idx) => (
                          <tr key={row.id} className="hover:bg-slate-50/70">
                            <td className="px-2.5 py-2 text-slate-400">{idx + 1}</td>
                            <td className="px-2.5 py-2 font-medium text-slate-900">{row.name}</td>
                            <td className="px-2.5 py-2">
                              {row.scopeType && (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    row.scopeType === 'Furnish Only'
                                      ? 'bg-sky-100 text-sky-800'
                                      : 'bg-indigo-100 text-indigo-800'
                                  }`}
                                >
                                  {row.scopeType}
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2">
                              {row.section && (
                                <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                                  {row.section}
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-2 text-slate-600">{row.supplier}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.material)}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.freight)}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.tax)}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.labor)}</td>
                            <td className="px-2.5 py-2 text-right font-mono font-semibold">
                              {fmt(row.totalCost)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono font-semibold">
                              {fmt(row.sellPrice)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-600">
                        <td colSpan={5} className="px-2.5 py-2">
                          {estimateRows.length} item{estimateRows.length === 1 ? '' : 's'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(estimateSums.material)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(estimateSums.freight)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(estimateSums.tax)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(estimateSums.labor)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(estimateSums.totalCost)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(estimateSums.sellPrice)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* 4. Line Items Table (Same Items with Billing Information) */}
              <div className="space-y-2.5">
                <h3 className="text-base font-bold text-slate-900">Line Items</h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="px-2.5 py-2 w-8">#</th>
                        <th className="px-2.5 py-2 min-w-[100px]">Name</th>
                        <th className="px-2.5 py-2 min-w-[200px]">Description of Work</th>
                        <th className="px-2.5 py-2 text-right">Scheduled Value</th>
                        <th className="px-2.5 py-2 text-right">From Previous...</th>
                        <th className="px-2.5 py-2 text-right">Material Pr...</th>
                        <th className="px-2.5 py-2 text-right">Total Co...</th>
                        <th className="px-2.5 py-2 text-right">% Line It...</th>
                        <th className="px-2.5 py-2 text-right">Balance to Finish</th>
                        <th className="px-2.5 py-2 text-right">Retainage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {billingLineItems.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="px-3 py-5 text-center text-slate-400">
                            No billing line items yet.
                          </td>
                        </tr>
                      ) : (
                        billingLineItems.map((row, idx) => (
                          <tr key={row.id} className="hover:bg-slate-50/70">
                            <td className="px-2.5 py-2 text-slate-400">{idx + 1}</td>
                            <td className="px-2.5 py-2 font-mono text-slate-700">{row.name}</td>
                            <td className="px-2.5 py-2 text-slate-900">{row.description}</td>
                            <td className="px-2.5 py-2 text-right font-mono">
                              {fmt(row.scheduledValue)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.prevApps)}</td>
                            <td className="px-2.5 py-2 text-right font-mono">
                              {fmt(row.storedMaterials)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono font-semibold">
                              {fmt(row.totalCompleted)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono">
                              {row.pctComplete}%
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono">
                              {fmt(row.balanceToFinish)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono">
                              {fmt(row.retainage)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-600">
                        <td colSpan={3} className="px-2.5 py-2">
                          {billingLineItems.length} item{billingLineItems.length === 1 ? '' : 's'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(billingLineSums.scheduledValue)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(billingLineSums.prevApps)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(billingLineSums.storedMaterials)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(billingLineSums.totalCompleted)}
                        </td>
                        <td />
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(billingLineSums.balanceToFinish)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">
                          Sum {fmt(billingLineSums.retainage)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* 5. Change Orders */}
              <div className="space-y-2.5">
                <h3 className="text-base font-bold text-slate-900">Change Orders</h3>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="px-2.5 py-2 w-8">#</th>
                        <th className="px-2.5 py-2 min-w-[110px]">Name</th>
                        <th className="px-2.5 py-2 min-w-[180px]">CO Descriptive Name</th>
                        <th className="px-2.5 py-2 text-right">CO Price</th>
                        <th className="px-2.5 py-2 text-right">Billed Pre...</th>
                        <th className="px-2.5 py-2 text-right">Material ...</th>
                        <th className="px-2.5 py-2 text-right">Total C...</th>
                        <th className="px-2.5 py-2 text-right">% CO C...</th>
                        <th className="px-2.5 py-2 text-right">Balance t...</th>
                        <th className="px-2.5 py-2 text-right">Retainage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {coRows.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="px-3 py-4 text-center text-slate-400">
                            No change orders on this job.
                          </td>
                        </tr>
                      ) : (
                        coRows.map((row, idx) => (
                          <tr key={row.id} className="hover:bg-slate-50/70">
                            <td className="px-2.5 py-2 text-slate-400">{idx + 1}</td>
                            <td className="px-2.5 py-2 font-mono text-slate-700">{row.name}</td>
                            <td className="px-2.5 py-2 text-slate-900">{row.description}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.price)}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.billedPrev)}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.stored)}</td>
                            <td className="px-2.5 py-2 text-right font-mono font-semibold">
                              {fmt(row.totalCompleted)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono">{row.pct}%</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.balance)}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{fmt(row.retainage)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-600">
                        <td colSpan={3} className="px-2.5 py-2">
                          {coRows.length} order{coRows.length === 1 ? '' : 's'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono">Sum {fmt(coSums.price)}</td>
                        <td className="px-2.5 py-2 text-right font-mono">Sum {fmt(coSums.billedPrev)}</td>
                        <td className="px-2.5 py-2 text-right font-mono">Sum {fmt(coSums.stored)}</td>
                        <td className="px-2.5 py-2 text-right font-mono">Sum {fmt(coSums.totalCompleted)}</td>
                        <td />
                        <td className="px-2.5 py-2 text-right font-mono">Sum {fmt(coSums.balance)}</td>
                        <td className="px-2.5 py-2 text-right font-mono">Sum {fmt(coSums.retainage)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* 6. All SOVs */}
              <div className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">All SOVs</h3>
                {payApps.length === 0 ? (
                  <div className="p-4 rounded-xl border border-slate-200 text-slate-400 text-xs">
                    No SOV pay applications created yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {payApps.map((app) => {
                      const periodLabel =
                        app.period_from || app.period_to
                          ? ` (${app.period_from || ''}–${app.period_to || ''})`
                          : '';
                      return (
                        <div
                          key={app.id}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-3 space-y-2"
                        >
                          <div className="text-sm font-semibold text-slate-900">
                            {selectedJob?.job_number || 'Job'}-SOV {app.application_number}
                            {periodLabel} {selectedJob?.project_name || ''}
                          </div>
                          <div className="flex flex-wrap items-center gap-6 text-[11px]">
                            <div>
                              <div className="text-slate-400 text-[10px]">Created Date</div>
                              <div className="text-slate-700 font-mono">
                                {app.created_at
                                  ? new Date(app.created_at).toLocaleString()
                                  : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-slate-400 text-[10px]">View SOV</div>
                              <button
                                type="button"
                                onClick={() => setPrintPayApp(app)}
                                className="mt-0.5 px-3 py-1 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                View SOV
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* AIA G702/G703 SOV Viewer Modal */}
      <AIAG702PrintModal
        isOpen={Boolean(printPayApp)}
        onClose={() => setPrintPayApp(null)}
        job={selectedJob}
        payApp={printPayApp}
      />
    </div>
  );
}
