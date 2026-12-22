'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Save,
  AlertTriangle,
  Briefcase,
  FileText,
  DollarSign,
  Warehouse,
  CalendarCheck2,
  X,
  Mail,
  Bell,
  CheckCheck,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { DashboardWidgetConfig } from '@/lib/auth/roles';
import EmailDocumentViewer from '@/components/EmailDocumentViewer';
import GlobalSearchBar from '@/components/GlobalSearchBar';

function DashboardContent() {
  const searchParams = useSearchParams();
  const denied = searchParams.get('denied') === '1';

  const [isLoading, setIsLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>([]);
  const [data, setData] = useState<any>({
    bids: [],
    jobs: [],
    payApps: [],
    incomingPOs: [],
    upcomingInstalls: [],
  });

  const [showCustomize, setShowCustomize] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [selectedEstMsg, setSelectedEstMsg] = useState<any | null>(null);
  const [selectedEstEmail, setSelectedEstEmail] = useState<any | null>(null);
  const [loadingEstEmail, setLoadingEstEmail] = useState(false);
  const [dismissedPopupIds, setDismissedPopupIds] = useState<string[]>([]);
  const [estMsgFilter, setEstMsgFilter] = useState<'all' | 'unread'>('all');
  const [bidDueWindow, setBidDueWindow] = useState<'today' | 'today_tomorrow' | 'this_week'>('this_week');

  const loadDashboard = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await fetch('/api/me/dashboard');
      const json = await res.json();
      if (res.ok) {
        setProfile(json.profile);
        setWidgets(json.widgets || []);
        setData(json.data || {});
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    const timer = setInterval(() => {
      loadDashboard(true);
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const markEstimatorMessageRead = async (id: string) => {
    setData((prev: any) => ({
      ...prev,
      estimatorMessages: (prev.estimatorMessages || []).map((m: any) =>
        m.id === id ? { ...m, is_read: true } : m
      ),
    }));
    await fetch('/api/me/dashboard', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markEstimatorMessageReadId: id }),
    }).catch(() => {});
  };

  const markAllEstimatorMessagesRead = async (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setData((prev: any) => ({
      ...prev,
      estimatorMessages: (prev.estimatorMessages || []).map((m: any) =>
        idSet.has(m.id) ? { ...m, is_read: true } : m
      ),
    }));
    await fetch('/api/me/dashboard', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAllEstimatorMessagesReadIds: ids }),
    }).catch(() => {});
  };

  const openEstimatorMessage = async (msg: any) => {
    setSelectedEstMsg(msg);
    setSelectedEstEmail(null);
    setLoadingEstEmail(true);
    if (!msg.is_read) {
      markEstimatorMessageRead(msg.id);
    }
    try {
      const res = await fetch(`/api/bid-requests/${msg.bid_request_id}`);
      const json = await res.json();
      if (res.ok && json.bidRequest) {
        setSelectedEstEmail(json.bidRequest);
      }
    } finally {
      setLoadingEstEmail(false);
    }
  };

  const moveWidget = (idx: number, dir: -1 | 1) => {
    setWidgets((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const toggleWidget = (idx: number) => {
    setWidgets((prev) =>
      prev.map((w, i) => (i === idx ? { ...w, enabled: !w.enabled } : w))
    );
  };

  const toggleSpan = (idx: number) => {
    setWidgets((prev) =>
      prev.map((w, i) =>
        i === idx ? { ...w, span: w.span === 'full' ? 'half' : 'full' } : w
      )
    );
  };

  const toggleScope = (idx: number) => {
    setWidgets((prev) =>
      prev.map((w, i) =>
        i === idx ? { ...w, scope: w.scope === 'mine' ? 'all' : 'mine' } : w
      )
    );
  };

  const handleSaveLayout = async () => {
    setIsSaving(true);
    setSavedToast(null);
    try {
      const res = await fetch('/api/me/dashboard', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dashboardConfig: { widgets },
        }),
      });
      if (res.ok) {
        setSavedToast('Dashboard layout saved.');
        setShowCustomize(false);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const myName = (profile?.full_name || '').toLowerCase().trim();
  const myFirstName = myName.split(/\s+/)[0] || '';
  const matchesMyAccountant = (assigned: string | null | undefined) => {
    const a = (assigned || '').toLowerCase().trim();
    if (!a || !myName) return false;
    return a === myName || (myFirstName && a === myFirstName) || myName.startsWith(`${a} `);
  };

  const allPayApps: any[] = Array.isArray(data.payApps) ? data.payApps : [];
  const uncompletedPayApps = allPayApps.filter(
    (a) => a.status === 'requested' || a.status === 'draft'
  );
  const myUncompletedPayApps = uncompletedPayApps.filter((a) =>
    matchesMyAccountant(a.assigned_accountant)
  );
  const unassignedPayApps = uncompletedPayApps.filter(
    (a) => !a.assigned_accountant || !String(a.assigned_accountant).trim()
  );

  const nowDate = new Date();
  const curYearMonth = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}`;
  const billedPayApps = allPayApps.filter(
    (a) => a.status === 'submitted' || a.status === 'paid'
  );
  const myBilledThisMonth = billedPayApps
    .filter((a) => {
      if (!matchesMyAccountant(a.assigned_accountant)) return false;
      const dt = String(a.submitted_at || a.paid_at || a.period_to || a.created_at || a.requested_at || '');
      return dt.startsWith(curYearMonth);
    })
    .reduce((s, a) => s + (Number(a.current_payment_due) || 0), 0);
  const totalBilledAllTime = billedPayApps.reduce(
    (s, a) => s + (Number(a.current_payment_due) || 0),
    0
  );

  const openCoAlerts: any[] = Array.isArray(data.openCoAlerts) ? data.openCoAlerts : [];

  if (isLoading) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading your workspace...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-4">
        {denied && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-3 rounded-xl text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              You don&apos;t have permission to view that page. Contact an Admin if you need access.
            </span>
          </div>
        )}

        {savedToast && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-2.5 rounded-xl text-xs font-bold">
            {savedToast}
          </div>
        )}

        {/* Role-Scoped Search Anything Bar */}
        <GlobalSearchBar roles={profile?.roles} />

        {/* Top 10-Wide Row: Welcome (5x1) + Alerts Box (5x1) */}
        <div className="grid grid-cols-1 lg:grid-cols-10 gap-4">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
            <div>
              <h1 className="text-lg font-black text-slate-900">
                Welcome back, {profile?.full_name || 'User'}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Roles:{' '}
                <span className="font-bold text-slate-700">
                  {(profile?.roles || []).join(', ')}
                </span>{' '}
                • Partition Plus Workspace
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomize(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Customize</span>
            </button>
          </div>

          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3 shadow-2xs">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold uppercase text-amber-700 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Alerts</span>
              </div>
              {openCoAlerts.length > 0 ? (
                <div className="text-xs text-slate-700 mt-1 truncate">
                  <strong>{openCoAlerts.length}</strong> pending Change Order
                  {openCoAlerts.length === 1 ? '' : 's'} awaiting approval —{' '}
                  {openCoAlerts[0]?.job?.job_number || ''} {openCoAlerts[0]?.title}
                </div>
              ) : unassignedPayApps.length > 0 && profile?.roles?.includes('accounting') ? (
                <div className="text-xs text-slate-700 mt-1 truncate">
                  <strong>{unassignedPayApps.length}</strong> unassigned bill
                  {unassignedPayApps.length === 1 ? '' : 's'} waiting in queue.
                </div>
              ) : profile?.roles?.includes('hr') &&
                (data.hr?.invoices || []).filter((i: any) => i.status === 'pending').length > 0 ? (
                <div className="text-xs text-slate-700 mt-1 truncate">
                  <strong>
                    {(data.hr?.invoices || []).filter((i: any) => i.status === 'pending').length}
                  </strong>{' '}
                  subcontractor invoice(s) awaiting field approval.
                </div>
              ) : (
                <div className="text-xs text-slate-500 mt-1">
                  All clear — no urgent alerts right now.
                </div>
              )}
            </div>
            {profile?.roles?.includes('hr') && (
              <Link
                href="/hr"
                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold shrink-0"
              >
                Open HR Hub →
              </Link>
            )}
            {profile?.roles?.includes('accounting') && (
              <Link
                href="/accounting"
                className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold shrink-0"
              >
                Open Accounting →
              </Link>
            )}
          </div>
        </div>

        {/* Customizable 10-Wide Widget Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-10 gap-4">
          {widgets
            .filter((w) => w.enabled)
            .map((w, idx, enabledArr) => {
              const cols = w.cols ?? (w.span === 'full' ? 10 : 5);
              const prevCols = idx > 0 ? enabledArr[idx - 1].cols ?? (enabledArr[idx - 1].span === 'full' ? 10 : 5) : 0;
              const forceNewRow = cols === 5 && prevCols === 2 ? 'lg:col-start-1' : '';
              const spanClass = `${
                cols === 2 ? 'lg:col-span-2' : cols === 5 ? 'lg:col-span-5' : 'lg:col-span-10'
              } ${forceNewRow}`.trim();

              if (w.id === 'acct_my_uncompleted_count') {
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      My Uncompleted Bills
                    </div>
                    <div className="text-2xl font-black text-blue-700 mt-1">
                      {myUncompletedPayApps.length}
                    </div>
                  </div>
                );
              }

              if (w.id === 'acct_unassigned_count') {
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Unassigned Queue
                    </div>
                    <div className="text-2xl font-black text-amber-700 mt-1">
                      {unassignedPayApps.length}
                    </div>
                  </div>
                );
              }

              if (w.id === 'acct_my_billed_month') {
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      My Billed This Month
                    </div>
                    <div className="text-xl font-black text-emerald-700 mt-1 font-mono">
                      ${myBilledThisMonth.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>
                );
              }

              if (w.id === 'acct_total_billed') {
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Total Billed So Far
                    </div>
                    <div className="text-xl font-black text-slate-900 mt-1 font-mono">
                      ${totalBilledAllTime.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  </div>
                );
              }

              if (
                w.id === 'acct_my_queue' ||
                w.id === 'acct_unassigned_queue' ||
                w.id === 'acct_all_uncompleted'
              ) {
                const queueList =
                  w.id === 'acct_my_queue'
                    ? myUncompletedPayApps
                    : w.id === 'acct_unassigned_queue'
                    ? unassignedPayApps
                    : uncompletedPayApps;
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col space-y-3 min-h-[280px]`}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1.5">
                        <DollarSign className="w-4 h-4 text-emerald-600" />
                        <span>
                          {w.title} ({queueList.length})
                        </span>
                      </h2>
                      <Link href="/accounting" className="text-xs font-bold text-blue-700 hover:underline">
                        Accounting →
                      </Link>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs flex-1 overflow-y-auto max-h-72">
                      {queueList.map((a: any) => (
                        <Link
                          key={a.id}
                          href={`/accounting?jobId=${encodeURIComponent(a.job_id)}&payAppId=${encodeURIComponent(a.id)}`}
                          className="py-2.5 px-1.5 -mx-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">
                              {a.job?.job_number ? `[${a.job.job_number}] ` : ''}
                              {a.job?.project_name || 'Job'} — App #{a.application_number}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {a.job?.client_company || '—'}
                              {a.assigned_accountant ? ` • ${a.assigned_accountant}` : ' • Unassigned'}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono font-bold text-slate-900">
                              ${Number(a.current_payment_due || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </div>
                            <div className="text-[10px] font-bold uppercase text-amber-700">
                              {a.status}
                            </div>
                          </div>
                        </Link>
                      ))}
                      {queueList.length === 0 && (
                        <div className="py-8 text-slate-400 text-center">
                          No uncompleted bills in this queue.
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'hr_pay_period') {
                const ar = data.hr?.activeRound;
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Active Payroll Round
                    </div>
                    <div className="text-sm font-black text-rose-700 mt-1 truncate">
                      {ar?.period_start ? `${ar.period_start} → ${ar.period_end}` : 'Bi-Weekly Cycle'}
                    </div>
                  </div>
                );
              }

              if (w.id === 'hr_pending_invoices') {
                const pendingCnt = (data.hr?.invoices || []).filter((i: any) => i.status === 'pending').length;
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Pending Sub Invoices
                    </div>
                    <div className="text-2xl font-black text-amber-700 mt-1">{pendingCnt}</div>
                  </div>
                );
              }

              if (w.id === 'hr_cp_jobs_count') {
                const cpCnt = (data.hr?.cpJobs || []).length;
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Active CP Jobs
                    </div>
                    <div className="text-2xl font-black text-emerald-700 mt-1">{cpCnt}</div>
                  </div>
                );
              }

              if (w.id === 'hr_unreconciled_count') {
                const unrecCnt = (data.hr?.invoices || []).filter(
                  (i: any) => i.status === 'approved' && i.settlement_status === 'unsettled'
                ).length;
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Approved To Calculate
                    </div>
                    <div className="text-2xl font-black text-blue-700 mt-1">{unrecCnt}</div>
                  </div>
                );
              }

              if (w.id === 'hr_workers_count') {
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between`}
                  >
                    <div className="text-[11px] font-bold text-slate-500 uppercase">
                      Payroll Personnel
                    </div>
                    <div className="text-2xl font-black text-slate-900 mt-1">
                      {data.hr?.workersCount || 0}
                    </div>
                  </div>
                );
              }

              if (w.id === 'hr_invoice_queue') {
                const invs = data.hr?.invoices || [];
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col space-y-3 min-h-[280px]`}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase text-slate-600">
                        {w.title} ({invs.length})
                      </h2>
                      <Link href="/hr/invoices" className="text-xs font-bold text-blue-700 hover:underline">
                        Open Invoices →
                      </Link>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs flex-1 overflow-y-auto max-h-72">
                      {invs.slice(0, 8).map((inv: any) => (
                        <Link
                          key={inv.id}
                          href="/hr/invoices"
                          className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 px-1.5 -mx-1.5 rounded-lg"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">
                              {inv.job_number ? `[${inv.job_number}] ` : ''}
                              {inv.contractor_name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {inv.invoice_number} • {inv.job_name || 'Subcontractor Scope'}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono font-bold text-slate-900">
                              ${Number(inv.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </div>
                            <div className="text-[10px] font-bold uppercase text-amber-700">
                              {inv.status}
                            </div>
                          </div>
                        </Link>
                      ))}
                      {invs.length === 0 && (
                        <div className="py-8 text-slate-400 text-center">
                          No subcontractor invoices logged yet.
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'hr_cp_jobs_queue') {
                const cpJobs = data.hr?.cpJobs || [];
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 flex flex-col space-y-3 min-h-[280px]`}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase text-slate-600">
                        {w.title} ({cpJobs.length})
                      </h2>
                      <Link href="/hr/certified-payroll" className="text-xs font-bold text-blue-700 hover:underline">
                        Open CP Hub →
                      </Link>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs flex-1 overflow-y-auto max-h-72">
                      {cpJobs.slice(0, 8).map((j: any) => (
                        <Link
                          key={j.id}
                          href={`/jobs/${j.id}`}
                          className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 px-1.5 -mx-1.5 rounded-lg"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">
                              {j.job_number ? `[${j.job_number}] ` : ''}
                              {j.project_name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              Est: {j.estimator_name || '—'} • PM: {j.project_manager || 'Unassigned'}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold uppercase shrink-0">
                            {j.cp_status || (j.is_certified ? 'CP Required' : 'Review')}
                          </span>
                        </Link>
                      ))}
                      {cpJobs.length === 0 && (
                        <div className="py-8 text-slate-400 text-center">
                          No active CRM jobs currently flagged for Certified Payroll review.
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'kpis') {
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} grid grid-cols-2 sm:grid-cols-5 gap-3`}
                  >
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <div className="text-[11px] font-bold text-slate-500 uppercase">Visible Bids</div>
                      <div className="text-2xl font-black mt-1">{data.bids?.length || 0}</div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <div className="text-[11px] font-bold text-slate-500 uppercase">Active Jobs</div>
                      <div className="text-2xl font-black mt-1">{data.jobs?.length || 0}</div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <div className="text-[11px] font-bold text-slate-500 uppercase">Billing Queue</div>
                      <div className="text-2xl font-black mt-1">{data.payApps?.length || 0}</div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <div className="text-[11px] font-bold text-slate-500 uppercase">Incoming POs</div>
                      <div className="text-2xl font-black mt-1">{data.incomingPOs?.length || 0}</div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 p-4">
                      <div className="text-[11px] font-bold text-slate-500 uppercase">Installs</div>
                      <div className="text-2xl font-black mt-1">{data.upcomingInstalls?.length || 0}</div>
                    </div>
                  </div>
                );
              }

              if (w.id === 'quick_links') {
                const roles = profile?.roles || [];
                const can = (r: string) => roles.includes('admin') || roles.includes(r);
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 space-y-2`}
                  >
                    <h2 className="text-xs font-extrabold uppercase text-slate-500">{w.title}</h2>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {(can('calendar_manager') || can('estimator')) && (
                        <Link href="/estimator" className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 font-bold border border-blue-200">
                          Estimator Workspace
                        </Link>
                      )}
                      {can('pm') && (
                        <Link href="/pm" className="px-3 py-1.5 rounded-lg bg-teal-50 text-teal-800 font-bold border border-teal-200">
                          PM Portal
                        </Link>
                      )}
                      {can('accounting') && (
                        <Link href="/accounting" className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                          Accounting &amp; AIA Billing
                        </Link>
                      )}
                      {can('hr') && (
                        <Link href="/hr" className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-800 font-bold border border-rose-200">
                          HR &amp; Certified Payroll Hub
                        </Link>
                      )}
                      {can('warehouse') && (
                        <Link href="/warehouse" className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 font-bold border border-amber-200">
                          Warehouse Dock &amp; Stock
                        </Link>
                      )}
                      {(can('install_coordinator') || can('installer')) && (
                        <Link href="/install" className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-800 font-bold border border-indigo-200">
                          Install Schedule &amp; Reports
                        </Link>
                      )}
                      {roles.includes('admin') && (
                        <Link href="/admin/users" className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold">
                          Manage 30+ Users
                        </Link>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'inbox') {
                const items: any[] = data.inboxNotifications || [];
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Bell className="w-4 h-4 text-amber-500" />
                        <h2 className="text-sm font-extrabold text-slate-900">
                          My Inbox &amp; Notifications
                        </h2>
                        {items.length > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-black">
                            {items.length}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 font-medium">
                        Actionable tasks &amp; alerts for your role
                      </span>
                    </div>

                    {items.length === 0 ? (
                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                        <CheckCheck className="w-4 h-4 text-emerald-500" />
                        <span>All caught up! No pending inbox notifications right now.</span>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg overflow-hidden">
                        {items.map((item: any) => (
                          <Link
                            key={item.id}
                            href={item.href}
                            className={`flex items-center justify-between gap-3 px-4 py-3 transition ${
                              item.priority === 'high'
                                ? 'bg-amber-50/70 hover:bg-amber-50'
                                : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                                    item.priority === 'high'
                                      ? 'bg-amber-200 text-amber-950'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {item.category}
                                </span>
                                <span className="text-xs font-extrabold text-slate-900 truncate">
                                  {item.title}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5 truncate">
                                {item.message}
                              </p>
                            </div>
                            <span className="text-xs font-bold text-blue-600 shrink-0 inline-flex items-center gap-1">
                              <span>Open</span>
                              <ExternalLink className="w-3 h-3" />
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              if (w.id === 'estimator_messages') {
                const scopedList =
                  w.scope === 'mine'
                    ? (data.estimatorMessages || []).filter((m: any) => m.is_mine)
                    : data.estimatorMessages || [];
                const unreadItems = scopedList.filter((m: any) => !m.is_read);
                const visibleList =
                  estMsgFilter === 'unread' ? unreadItems : scopedList;

                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 space-y-3`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1.5">
                        <Mail className="w-4 h-4 text-indigo-600" />
                        <span>{w.title}</span>
                        {unreadItems.length > 0 && (
                          <span className="ml-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-black">
                            {unreadItems.length} new
                          </span>
                        )}
                      </h2>
                      <div className="flex items-center gap-2">
                        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => setEstMsgFilter('all')}
                            className={`px-2 py-0.5 rounded-md cursor-pointer ${
                              estMsgFilter === 'all'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            All ({scopedList.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setEstMsgFilter('unread')}
                            className={`px-2 py-0.5 rounded-md cursor-pointer ${
                              estMsgFilter === 'unread'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Unread ({unreadItems.length})
                          </button>
                        </div>
                        {unreadItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              markAllEstimatorMessagesRead(unreadItems.map((m: any) => m.id))
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Mark all read</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 text-xs max-h-80 overflow-y-auto">
                      {visibleList.slice(0, 12).map((m: any) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => openEstimatorMessage(m)}
                          className={`w-full text-left py-2.5 px-2 rounded-lg transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                            !m.is_read
                              ? 'bg-indigo-50/70 hover:bg-indigo-100/70'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0 flex items-start gap-2">
                            <span
                              className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                                !m.is_read ? 'bg-indigo-600' : 'bg-slate-200'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {m.job_number
                                  ? `${m.job_number} — `
                                  : m.contract_number
                                    ? `${m.contract_number} — `
                                    : m.bid_number
                                      ? `${m.bid_number} — `
                                      : ''}
                                {m.project_name}
                              </div>
                              <div className="text-[11px] text-slate-700 font-medium truncate">
                                {m.email_subject}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                From {m.sender_name || m.sender_email || 'Unknown'} • Confirmed by{' '}
                                {m.confirmed_by}
                                {m.confirmed_at
                                  ? ` • ${new Date(m.confirmed_at).toLocaleString()}`
                                  : ''}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-bold uppercase">
                            {m.email_label || 'Update'}
                          </span>
                        </button>
                      ))}
                      {visibleList.length === 0 && (
                        <div className="py-6 text-slate-400 text-center">
                          {estMsgFilter === 'unread'
                            ? 'No unread job email updates.'
                            : 'No confirmed job email updates yet.'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'my_bids') {
                const completedStatuses = new Set([
                  'bid_submitted',
                  'quoted',
                  'won',
                  'lost',
                  'declined',
                  'no_bid',
                ]);
                const myAssignedBids =
                  w.scope === 'mine'
                    ? (data.bids || []).filter((b: any) => {
                        const matchesId =
                          b.assigned_estimator_id &&
                          profile?.id &&
                          b.assigned_estimator_id === profile.id;
                        const matchesName =
                          myName &&
                          (
                            b.assigned_estimator_name ||
                            b.raw_payload?.assigned_estimator_name ||
                            ''
                          )
                            .trim()
                            .toLowerCase() === myName;
                        return matchesId || matchesName;
                      })
                    : data.bids || [];

                const incompleteBids = myAssignedBids.filter((b: any) => {
                  const st = String(b.estimator_status || '').toLowerCase();
                  const triage = String(b.triage_status || '').toLowerCase();
                  if (completedStatuses.has(st)) return false;
                  if (triage === 'archived' || triage === 'spam') return false;
                  return true;
                });

                const now = new Date();
                const toYmd = (d: Date) => {
                  const y = d.getFullYear();
                  const m = String(d.getMonth() + 1).padStart(2, '0');
                  const day = String(d.getDate()).padStart(2, '0');
                  return `${y}-${m}-${day}`;
                };
                const todayYmd = toYmd(now);
                const tomorrowDate = new Date(now);
                tomorrowDate.setDate(now.getDate() + 1);
                const tomorrowYmd = toYmd(tomorrowDate);
                const weekEndDate = new Date(now);
                weekEndDate.setDate(now.getDate() + 7);
                const weekEndYmd = toYmd(weekEndDate);

                const normalizeDue = (raw?: string | null) =>
                  raw ? String(raw).slice(0, 10) : '';

                const overdueCount = incompleteBids.filter((b: any) => {
                  const d = normalizeDue(b.bid_due_date);
                  return Boolean(d) && d < todayYmd;
                }).length;

                const filteredBids = incompleteBids.filter((b: any) => {
                  const d = normalizeDue(b.bid_due_date);
                  if (!d) return false;
                  if (bidDueWindow === 'today') return d === todayYmd;
                  if (bidDueWindow === 'today_tomorrow') {
                    return d === todayYmd || d === tomorrowYmd;
                  }
                  return d >= todayYmd && d <= weekEndYmd;
                });

                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 space-y-3`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1.5">
                          <FileText className="w-4 h-4 text-blue-600" />
                          <span>
                            {w.scope === 'mine' ? 'Upcoming Bids Due' : w.title}
                          </span>
                        </h2>
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-black">
                          {filteredBids.length} due
                        </span>
                        {overdueCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[10px] font-black">
                            {overdueCount} overdue
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => setBidDueWindow('today')}
                            className={`px-2 py-0.5 rounded-md cursor-pointer ${
                              bidDueWindow === 'today'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Today
                          </button>
                          <button
                            type="button"
                            onClick={() => setBidDueWindow('today_tomorrow')}
                            className={`px-2 py-0.5 rounded-md cursor-pointer ${
                              bidDueWindow === 'today_tomorrow'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Today &amp; Tomorrow
                          </button>
                          <button
                            type="button"
                            onClick={() => setBidDueWindow('this_week')}
                            className={`px-2 py-0.5 rounded-md cursor-pointer ${
                              bidDueWindow === 'this_week'
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            This Week
                          </button>
                        </div>
                        <Link href="/estimator" className="text-xs font-bold text-blue-700 hover:underline">
                          Open →
                        </Link>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 text-xs max-h-80 overflow-y-auto">
                      {filteredBids.slice(0, 12).map((b: any) => {
                        const dueYmd = normalizeDue(b.bid_due_date);
                        const isToday = dueYmd === todayYmd;
                        return (
                          <Link
                            key={b.id}
                            href="/estimator"
                            className="py-2.5 px-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 transition"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {b.bid_number ? `${b.bid_number} — ` : ''}
                                {b.project_name || 'Untitled Bid'}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {b.client_company || 'GC'} &bull; Due:{' '}
                                <span className={isToday ? 'font-bold text-red-600' : 'font-semibold text-slate-700'}>
                                  {b.bid_due_date || 'TBD'}
                                  {b.bid_due_time ? ` @ ${b.bid_due_time}` : ''}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                isToday
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {b.estimator_status || b.triage_status || 'assigned'}
                            </span>
                          </Link>
                        );
                      })}
                      {filteredBids.length === 0 && (
                        <div className="py-6 text-slate-400 text-center">
                          No incomplete bids due{' '}
                          {bidDueWindow === 'today'
                            ? 'today'
                            : bidDueWindow === 'today_tomorrow'
                              ? 'today or tomorrow'
                              : 'this week'}
                          .
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'my_jobs') {
                const list =
                  w.scope === 'mine' && myName
                    ? (data.jobs || []).filter(
                        (j: any) =>
                          (j.project_manager || '').toLowerCase() === myName ||
                          (j.estimator_name || '').toLowerCase() === myName
                      )
                    : data.jobs || [];
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 space-y-3`}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1.5">
                        <Briefcase className="w-4 h-4 text-teal-600" />
                        <span>{w.title}</span>
                      </h2>
                      <Link href="/jobs" className="text-xs font-bold text-blue-700 hover:underline">
                        All Jobs →
                      </Link>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {list.slice(0, 6).map((j: any) => (
                        <div key={j.id} className="py-2 flex items-center justify-between gap-2">
                          <Link href={`/jobs/${j.id}`} className="font-bold text-blue-700 hover:underline">
                            {j.job_number || 'JOB'} — {j.project_name}
                          </Link>
                          <span className="text-[11px] text-slate-500">
                            {j.warehouse_location || j.warehouse_status || j.status}
                          </span>
                        </div>
                      ))}
                      {list.length === 0 && (
                        <div className="py-4 text-slate-400 text-center">No jobs assigned.</div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'my_billing') {
                const list =
                  w.scope === 'mine' && myName
                    ? (data.payApps || []).filter(
                        (a: any) =>
                          !a.assigned_accountant ||
                          myName.includes(String(a.assigned_accountant).toLowerCase())
                      )
                    : data.payApps || [];
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 space-y-3`}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1.5">
                        <DollarSign className="w-4 h-4 text-emerald-600" />
                        <span>{w.title}</span>
                      </h2>
                      <Link href="/accounting" className="text-xs font-bold text-blue-700 hover:underline">
                        Accounting →
                      </Link>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {list.slice(0, 6).map((a: any) => (
                        <div key={a.id} className="py-2 flex items-center justify-between">
                          <span className="font-bold">Pay App #{a.application_number}</span>
                          <span className="text-slate-600">
                            ${Number(a.current_payment_due || 0).toLocaleString()} ({a.status})
                          </span>
                        </div>
                      ))}
                      {list.length === 0 && (
                        <div className="py-4 text-slate-400 text-center">No pending billing items.</div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'warehouse_dock') {
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 space-y-3`}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1.5">
                        <Warehouse className="w-4 h-4 text-amber-600" />
                        <span>{w.title}</span>
                      </h2>
                      <Link href="/warehouse" className="text-xs font-bold text-blue-700 hover:underline">
                        Warehouse →
                      </Link>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {(data.incomingPOs || []).slice(0, 6).map((po: any) => (
                        <div key={po.id} className="py-2 flex items-center justify-between">
                          <span className="font-mono font-bold">{po.po_number}</span>
                          <span className="text-slate-600">
                            {po.vendor} • ETA: {po.expected_delivery_date || 'TBD'}
                          </span>
                        </div>
                      ))}
                      {(data.incomingPOs || []).length === 0 && (
                        <div className="py-4 text-slate-400 text-center">No incoming POs.</div>
                      )}
                    </div>
                  </div>
                );
              }

              if (w.id === 'upcoming_installs') {
                return (
                  <div
                    key={w.id}
                    className={`${spanClass} bg-white rounded-xl border border-slate-200 p-4 space-y-3`}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-extrabold uppercase text-slate-600 flex items-center gap-1.5">
                        <CalendarCheck2 className="w-4 h-4 text-indigo-600" />
                        <span>{w.title}</span>
                      </h2>
                      <Link href="/install" className="text-xs font-bold text-blue-700 hover:underline">
                        Install Dept →
                      </Link>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {(data.upcomingInstalls || []).slice(0, 6).map((t: any) => (
                        <div key={t.id} className="py-2 flex items-center justify-between">
                          <div>
                            <div className="font-bold">
                              {t.job?.job_number} — {t.job?.project_name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Crew: {t.assigned_crew || 'Unassigned'}
                            </div>
                          </div>
                          <span className="font-bold text-indigo-700">
                            {t.confirmed_install_date || t.requested_install_date}
                          </span>
                        </div>
                      ))}
                      {(data.upcomingInstalls || []).length === 0 && (
                        <div className="py-4 text-slate-400 text-center">No upcoming installs.</div>
                      )}
                    </div>
                  </div>
                );
              }

              return null;
            })}
        </div>
      </div>

      {/* Customize Dashboard Modal */}
      {showCustomize && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">Customize Your Dashboard</h2>
              <button type="button" onClick={() => setShowCustomize(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {widgets.map((w, idx) => (
                <div key={w.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{w.title}</div>
                    <div className="text-[11px] text-slate-500">
                      Width: {w.span} {w.scope ? `• Scope: ${w.scope}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {w.scope && (
                      <button
                        type="button"
                        onClick={() => toggleScope(idx)}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 font-bold"
                      >
                        {w.scope === 'mine' ? 'Mine' : 'All'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleSpan(idx)}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 font-bold"
                    >
                      {w.span === 'full' ? 'Full' : 'Half'}
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidget(idx, -1)}
                      className="p-1.5 rounded hover:bg-slate-100"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidget(idx, 1)}
                      className="p-1.5 rounded hover:bg-slate-100"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWidget(idx)}
                      className={`p-1.5 rounded ${
                        w.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {w.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomize(false)}
                className="px-4 py-2 border rounded-lg text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveLayout}
                disabled={isSaving}
                className="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Layout'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unread Estimator Job Update Popup Notifications */}
      {(() => {
        const popupAlerts = (data.estimatorMessages || []).filter(
          (m: any) =>
            !m.is_read &&
            m.is_mine &&
            !dismissedPopupIds.includes(m.id) &&
            selectedEstMsg?.id !== m.id
        );
        if (popupAlerts.length === 0) return null;

        return (
          <div className="fixed bottom-5 right-5 z-40 w-full max-w-sm space-y-2 pointer-events-none">
            {popupAlerts.slice(0, 3).map((alert: any) => (
              <div
                key={alert.id}
                className="pointer-events-auto bg-white border-2 border-indigo-500 rounded-xl shadow-2xl p-3.5 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-3"
              >
                <div className="p-2 rounded-lg bg-indigo-100 text-indigo-700 shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <button
                  type="button"
                  onClick={() => openEstimatorMessage(alert)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-black uppercase tracking-wide text-indigo-700">
                      Job Email Update
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                      {alert.email_label || 'Update'}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5">
                    You have an update for{' '}
                    {alert.job_number
                      ? `${alert.job_number} — ${alert.project_name}`
                      : alert.contract_number
                        ? `${alert.contract_number} — ${alert.project_name}`
                        : alert.project_name}
                  </div>
                  <div className="text-[11px] text-slate-600 truncate mt-0.5">
                    {alert.email_subject}
                  </div>
                  <div className="text-[10px] font-bold text-indigo-600 mt-1">
                    Click to view details &amp; email →
                  </div>
                </button>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() =>
                    setDismissedPopupIds((prev) => [...prev, alert.id])
                  }
                  className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
            {popupAlerts.length > 3 && (
              <div className="pointer-events-auto bg-slate-900 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg shadow-lg text-center">
                +{popupAlerts.length - 3} more unread job update
                {popupAlerts.length - 3 === 1 ? '' : 's'} in your dashboard
              </div>
            )}
          </div>
        );
      })()}

      {/* Estimator Message Detail & Visual Email Modal */}
      {selectedEstMsg && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-extrabold uppercase">
                    {selectedEstMsg.email_label || 'Job Update'}
                  </span>
                  {selectedEstMsg.job_number && (
                    <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-800 text-[11px] font-mono font-bold">
                      Job #{selectedEstMsg.job_number}
                    </span>
                  )}
                  {selectedEstMsg.contract_number && (
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[11px] font-mono font-bold">
                      Contract {selectedEstMsg.contract_number}
                    </span>
                  )}
                  {selectedEstMsg.bid_number && (
                    <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 text-[11px] font-mono font-bold">
                      Bid {selectedEstMsg.bid_number}
                    </span>
                  )}
                </div>
                <h3 className="text-base font-black text-slate-900 truncate">
                  {selectedEstMsg.project_name}
                </h3>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {selectedEstMsg.client_company && (
                    <span>GC / Client: {selectedEstMsg.client_company}</span>
                  )}
                  <span>
                    Confirmed by {selectedEstMsg.confirmed_by}
                    {selectedEstMsg.confirmed_at
                      ? ` on ${new Date(selectedEstMsg.confirmed_at).toLocaleString()}`
                      : ''}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/estimator"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                >
                  <span>Open Estimator</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
                {selectedEstMsg.job_id &&
                  ((profile?.roles || []).includes('admin') ||
                    (profile?.roles || []).includes('pm') ||
                    (profile?.roles || []).includes('calendar_manager') ||
                    (profile?.roles || []).includes('hr') ||
                    (profile?.roles || []).includes('warehouse') ||
                    (profile?.roles || []).includes('install_coordinator')) && (
                  <Link
                    href="/jobs"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                  >
                    <span>Jobs</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedEstMsg(null);
                    setSelectedEstEmail(null);
                  }}
                  className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {loadingEstEmail ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  <span>Loading visual email &amp; attachments...</span>
                </div>
              ) : selectedEstEmail ? (
                <EmailDocumentViewer
                  id={selectedEstEmail.id}
                  subject={selectedEstEmail.email_subject || selectedEstMsg.email_subject}
                  senderName={selectedEstEmail.sender_name || selectedEstMsg.sender_name || ''}
                  senderEmail={selectedEstEmail.sender_email || selectedEstMsg.sender_email || ''}
                  receivedAt={
                    selectedEstEmail.email_received_at
                      ? new Date(selectedEstEmail.email_received_at).toLocaleString()
                      : ''
                  }
                  isForwarded={Boolean(selectedEstEmail.raw_payload?.isForwarded)}
                  forwardedBy={selectedEstEmail.raw_payload?.forwardedBy || null}
                  originalSenderName={selectedEstEmail.raw_payload?.originalSenderName || null}
                  originalSenderEmail={selectedEstEmail.raw_payload?.originalSenderEmail || null}
                  bodyText={
                    selectedEstEmail.email_body_text ||
                    selectedEstEmail.raw_payload?.bodyText ||
                    selectedEstEmail.raw_payload?.body ||
                    null
                  }
                  bodyHtml={
                    selectedEstEmail.email_body_html ||
                    selectedEstEmail.raw_payload?.bodyHtml ||
                    null
                  }
                  attachments={selectedEstEmail.raw_payload?.attachments || []}
                  maxHeight="h-[520px]"
                />
              ) : (
                <div className="py-8 text-center text-sm text-slate-500">
                  Could not load email body for this update.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-slate-500">Loading...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
