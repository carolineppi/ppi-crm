'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  FileSpreadsheet,
  AlertTriangle,
  Plus,
  Printer,
  Download,
  RefreshCw,
  Save,
  Trash2,
  CheckCircle2,
  Briefcase,
  Upload,
  Mail,
  Clock,
  ExternalLink,
} from 'lucide-react';
import AIAG702PrintModal from '@/components/AIAG702PrintModal';
import AccountingQueueView from '@/components/hr/AccountingQueueView';
import {
  G703Line,
  calculateG702AndG703,
  round2,
} from '@/lib/accounting/aia-helpers';
import {
  BILLING_PLATFORM_OPTIONS,
  SOV_WORKFLOW_STATUS_OPTIONS,
  SovAttachment,
  PhaseTimestamp,
  encodeSovMeta,
  getNextDayYmd,
  parseSovMeta,
} from '@/lib/accounting/sovMeta';
import { parseWarehouseMeta } from '@/lib/warehouse/poLifecycle';

function fmt(n: number | null | undefined) {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function AccountingPage() {
  const [activeView, setActiveView] = useState<'aia' | 'payroll'>('aia');
  const [queue, setQueue] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [openCoAlerts, setOpenCoAlerts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [accountantFilter, setAccountantFilter] = useState('ALL');

  // Selected job & pay app workspace
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [sovItems, setSovItems] = useState<any[]>([]);
  const [jobPayApps, setJobPayApps] = useState<any[]>([]);
  const [activePayApp, setActivePayApp] = useState<any | null>(null);
  const [g703Lines, setG703Lines] = useState<G703Line[]>([]);
  const [completedRetPct, setCompletedRetPct] = useState('10');
  const [storedRetPct, setStoredRetPct] = useState('10');
  const [isRetainageRelease, setIsRetainageRelease] = useState(false);
  const [periodTo, setPeriodTo] = useState(new Date().toISOString().slice(0, 10));
  const [periodFrom, setPeriodFrom] = useState('');
  const [assignedAccountant, setAssignedAccountant] = useState('');
  const [payAppNotes, setPayAppNotes] = useState('');
  const [sovStatus, setSovStatus] = useState('draft');
  const [showRetainageEdit, setShowRetainageEdit] = useState(false);
  const [finalBill, setFinalBill] = useState(false);
  const [billToName, setBillToName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerCity, setCustomerCity] = useState('');
  const [customerState, setCustomerState] = useState('');
  const [customerZip, setCustomerZip] = useState('');
  const [customerContractNumber, setCustomerContractNumber] = useState('');
  const [invoiceDateOverride, setInvoiceDateOverride] = useState('');
  const [billingPlatform, setBillingPlatform] = useState('');
  const [billUploads, setBillUploads] = useState<SovAttachment[]>([]);
  const [invoiceSentUploads, setInvoiceSentUploads] = useState<SovAttachment[]>([]);
  const [sovPhaseHistory, setSovPhaseHistory] = useState<PhaseTimestamp[]>([]);
  const [isUploadingBill, setIsUploadingBill] = useState(false);
  const [isUploadingSentInv, setIsUploadingSentInv] = useState(false);
  const [employeesList, setEmployeesList] = useState<Array<{ fullName: string; email: string }>>([]);
  const [accountantsFromDb, setAccountantsFromDb] = useState<string[]>([]);
  const [jobCustomer, setJobCustomer] = useState<any>(null);

  // Add SOV row inline
  const [newSovDesc, setNewSovDesc] = useState('');
  const [newSovVal, setNewSovVal] = useState('');
  // Add Pay App G703 line item inline
  const [newPayLineNum, setNewPayLineNum] = useState('');
  const [newPayLineDesc, setNewPayLineDesc] = useState('');
  const [newPayLineScheduled, setNewPayLineScheduled] = useState('');
  const [newPayLineSource, setNewPayLineSource] = useState<'contract' | 'change_order'>('contract');
  const [isBusy, setIsBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [isAccountingOnly, setIsAccountingOnly] = useState(false);
  const [jobDetails, setJobDetails] = useState<any>(null);
  const [jobPOs, setJobPOs] = useState<any[]>([]);
  const [jobCOs, setJobCOs] = useState<any[]>([]);
  const [refTab, setRefTab] = useState<'sov' | 'warehouse_install' | 'pos' | 'cos'>('sov');

  const fetchAccounting = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (accountantFilter !== 'ALL') params.set('accountant', accountantFilter);
      const res = await fetch(`/api/accounting?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setQueue(data.queue || []);
        setJobs(data.jobs || []);
        setOpenCoAlerts(data.openCoAlerts || []);
      } else {
        setLoadError(data.error || `Failed to load accounting queue (HTTP ${res.status}).`);
      }
    } catch {
      setLoadError('Network error loading accounting queue.');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, accountantFilter]);

  useEffect(() => {
    fetchAccounting();
  }, [fetchAccounting]);

  useEffect(() => {
    fetch('/api/me')
      .then((r) => r.json())
      .then((d) => {
        const roles: string[] = Array.isArray(d?.profile?.roles) ? d.profile.roles : [];
        setIsAccountingOnly(roles.includes('accounting') && !roles.includes('admin'));
      })
      .catch(() => {});

    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const qJobId = sp.get('jobId');
      const qPayAppId = sp.get('payAppId');
      if (qJobId) {
        loadJobWorkspace(qJobId, qPayAppId || undefined);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadJobWorkspace = async (jobId: string, openPayAppId?: string) => {
    setSelectedJobId(jobId);
    if (!jobId) return;
    const [sovRes, appsRes, jobRes] = await Promise.all([
      fetch(`/api/jobs/${jobId}/sov`),
      fetch(`/api/jobs/${jobId}/pay-applications`),
      fetch(`/api/jobs/${jobId}`),
    ]);
    const [sovData, appsData, jobData] = await Promise.all([
      sovRes.json(),
      appsRes.json(),
      jobRes.json(),
    ]);
    setSovItems(sovData.sovItems || []);
    setJobDetails(jobData?.job || null);
    setJobCustomer(jobData?.customer || null);
    setJobPOs(Array.isArray(jobData?.purchaseOrders) ? jobData.purchaseOrders : []);
    setJobCOs(Array.isArray(jobData?.changeOrders) ? jobData.changeOrders : []);
    const apps = appsData.payApplications || [];
    setJobPayApps(apps);

    const target = openPayAppId
      ? apps.find((a: any) => a.id === openPayAppId) || apps[0] || null
      : apps[0] || null;
    selectPayAppForEditing(target, jobData?.job || null, jobData?.customer || null);
  };

  const selectPayAppForEditing = (app: any | null, jobRef?: any, custRef?: any) => {
    setActivePayApp(app);
    if (!app) {
      setG703Lines([]);
      return;
    }
    const { meta, plainNotes } = parseSovMeta(app.notes);
    const j = jobRef ?? jobDetails;
    const c = custRef ?? jobCustomer;
    setG703Lines(Array.isArray(app.g703_lines) ? app.g703_lines : []);
    setCompletedRetPct(String(app.completed_retainage_percent ?? 10));
    setStoredRetPct(String(app.stored_retainage_percent ?? 10));
    setIsRetainageRelease(Boolean(app.is_retainage_release));
    setPeriodTo(app.period_to || new Date().toISOString().slice(0, 10));
    setPeriodFrom(meta.periodFrom || getNextDayYmd(null));
    setAssignedAccountant(app.assigned_accountant || '');
    setPayAppNotes(plainNotes);
    setSovStatus(app.status || 'draft');
    setShowRetainageEdit(false);
    setFinalBill(Boolean(meta.finalBill));
    setBillToName(meta.billToName || c?.bill_to_name || c?.name || j?.client_name || j?.client_company || '');
    setCustomerAddress(meta.customerAddress || c?.address_street || c?.billing_postal_address || j?.address_street || '');
    setCustomerCity(meta.customerCity || c?.address_city || j?.address_city || '');
    setCustomerState(meta.customerState || c?.address_state || j?.address_state || '');
    setCustomerZip(meta.customerZip || c?.address_zip || j?.address_zip || '');
    setCustomerContractNumber(meta.customerContractNumber || '');
    setInvoiceDateOverride(meta.invoiceDateOverride || '');
    setBillingPlatform(meta.billingPlatform || c?.billing_platform || '');
    setBillUploads(Array.isArray(meta.billUploads) ? meta.billUploads : []);
    setInvoiceSentUploads(Array.isArray(meta.invoiceSentUploads) ? meta.invoiceSentUploads : []);
    setSovPhaseHistory(Array.isArray(meta.phaseHistory) ? meta.phaseHistory : []);
  };

  useEffect(() => {
    fetch('/api/employees')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.employees)) setEmployeesList(d.employees);
        if (Array.isArray(d?.accountants)) setAccountantsFromDb(d.accountants);
      })
      .catch(() => {});
  }, []);

  const accountantOptions = useMemo(() => {
    const set = new Set<string>(accountantsFromDb);
    queue.forEach((a) => {
      if (a?.assigned_accountant) set.add(String(a.assigned_accountant));
    });
    jobs.forEach((j) => {
      if (j?.assigned_accountant) set.add(String(j.assigned_accountant));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [accountantsFromDb, queue, jobs]);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || null,
    [jobs, selectedJobId]
  );

  const liveSummary = useMemo(() => {
    if (!activePayApp) return null;
    return calculateG702AndG703({
      lines: g703Lines,
      completedRetainagePercent: Number(completedRetPct) || 0,
      storedRetainagePercent: Number(storedRetPct) || 0,
      lessPreviousCertificates: Number(activePayApp.less_previous_certificates) || 0,
      isRetainageRelease,
    });
  }, [activePayApp, g703Lines, completedRetPct, storedRetPct, isRetainageRelease]);

  const handleImportSovFromQuote = async () => {
    if (!selectedJobId) return;
    setIsBusy(true);
    try {
      const res = await fetch(`/api/jobs/${selectedJobId}/sov`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import_from_quote' }),
      });
      const data = await res.json();
      if (res.ok) {
        setSovItems(data.sovItems || []);
        setStatusMsg('Imported Schedule of Values from Quote Cart / Job Scope & synced approved COs.');
        await fetchAccounting();
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddSovRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJobId || !newSovDesc.trim()) return;
    setIsBusy(true);
    try {
      const res = await fetch(`/api/jobs/${selectedJobId}/sov`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: newSovDesc.trim(),
          scheduledValue: Number(newSovVal) || 0,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSovItems(data.sovItems || []);
        setNewSovDesc('');
        setNewSovVal('');
        await fetchAccounting();
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteSovRow = async (itemId: string) => {
    if (!selectedJobId) return;
    await fetch(`/api/jobs/${selectedJobId}/sov?itemId=${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    });
    await loadJobWorkspace(selectedJobId, activePayApp?.id);
    await fetchAccounting();
  };

  const handleCreatePayApp = async (releaseRetainage = false) => {
    if (!selectedJobId) return;
    setIsBusy(true);
    try {
      const res = await fetch(`/api/jobs/${selectedJobId}/pay-applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'draft',
          isRetainageRelease: releaseRetainage,
          assignedAccountant: assignedAccountant || selectedJob?.assigned_accountant || null,
        }),
      });
      const data = await res.json();
      if (res.ok && data.payApplication) {
        setStatusMsg(`Created Pay Application #${data.payApplication.application_number}.`);
        await loadJobWorkspace(selectedJobId, data.payApplication.id);
        await fetchAccounting();
      }
    } finally {
      setIsBusy(false);
    }
  };

  const buildCurrentSovMeta = () => ({
    billToName: billToName.trim() || null,
    customerAddress: customerAddress.trim() || null,
    customerCity: customerCity.trim() || null,
    customerState: customerState.trim() || null,
    customerZip: customerZip.trim() || null,
    customerContractNumber: customerContractNumber.trim() || null,
    periodFrom: periodFrom || null,
    invoiceDateOverride: invoiceDateOverride || null,
    billingPlatform: billingPlatform.trim() || null,
    finalBill,
    billUploads,
    invoiceSentUploads,
    phaseHistory: sovPhaseHistory,
  });

  const handleUploadSovFile = async (
    files: FileList | null,
    kind: 'bill' | 'invoice_sent'
  ) => {
    if (!files || files.length === 0 || !selectedJobId || !activePayApp) return;
    if (kind === 'bill') setIsUploadingBill(true);
    else setIsUploadingSentInv(true);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append('jobId', selectedJobId);
        fd.append('payAppId', activePayApp.id);
        fd.append('kind', kind);
        fd.append('file', file);
        const res = await fetch('/api/accounting/upload', { method: 'POST', body: fd });
        const data = await res.json();
        if (res.ok && data.attachment) {
          if (kind === 'bill') setBillUploads((prev) => [...prev, data.attachment]);
          else setInvoiceSentUploads((prev) => [...prev, data.attachment]);
        }
      }
    } finally {
      if (kind === 'bill') setIsUploadingBill(false);
      else setIsUploadingSentInv(false);
    }
  };

  const handleSavePayApp = async (nextStatus?: string) => {
    if (!selectedJobId || !activePayApp) return;
    setIsBusy(true);
    try {
      const targetStatus = nextStatus || sovStatus || activePayApp.status;
      const res = await fetch(`/api/jobs/${selectedJobId}/pay-applications`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payAppId: activePayApp.id,
          periodTo,
          completedRetainagePercent: Number(completedRetPct) || 0,
          storedRetainagePercent: Number(storedRetPct) || 0,
          isRetainageRelease,
          assignedAccountant: assignedAccountant || null,
          plainNotes: payAppNotes,
          sovMeta: buildCurrentSovMeta(),
          g703Lines,
          status: targetStatus,
        }),
      });
      const data = await res.json();
      if (res.ok && data.payApplication) {
        setStatusMsg(
          `Saved SOV #${data.payApplication.application_number}${
            targetStatus ? ` (${targetStatus})` : ''
          }.`
        );
        await loadJobWorkspace(selectedJobId, data.payApplication.id);
        await fetchAccounting();
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeletePayApp = async (payAppId: string, appNumber: number | string) => {
    if (!selectedJobId) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`Delete Pay Application #${appNumber}? This cannot be undone.`)
    ) {
      return;
    }
    setIsBusy(true);
    try {
      const res = await fetch(
        `/api/jobs/${selectedJobId}/pay-applications?payAppId=${encodeURIComponent(payAppId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setStatusMsg(`Deleted Pay Application #${appNumber}.`);
        await loadJobWorkspace(selectedJobId);
        await fetchAccounting();
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportQuickBooksCsv = () => {
    const rows = [
      ['Customer', 'Job Number', 'Project', 'App #', 'Period To', 'Status', 'Current Payment Due', 'Retainage', 'Accountant'],
      ...queue.map((a) => [
        a.job?.client_company || '',
        a.job?.job_number || '',
        a.job?.project_name || '',
        String(a.application_number || ''),
        a.period_to || '',
        a.status || '',
        String(a.current_payment_due ?? 0),
        String(a.retainage_amount ?? 0),
        a.assigned_accountant || '',
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `partition-plus-billing-queue-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateG703LineField = (
    idx: number,
    field: 'scheduledValue' | 'thisPeriod' | 'storedMaterials',
    val: number
  ) => {
    setG703Lines((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: round2(val) };
      return next;
    });
  };

  const updateG703LineText = (
    idx: number,
    field: 'itemNumber' | 'description',
    val: string
  ) => {
    setG703Lines((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  };

  const removeG703Line = (idx: number) => {
    setG703Lines((prev) => prev.filter((_, i) => i !== idx));
  };

  const clearAllG703Lines = () => {
    setG703Lines([]);
  };

  const addCustomG703Line = () => {
    const desc = newPayLineDesc.trim();
    if (!desc) return;
    const itemNum =
      newPayLineNum.trim() || String(g703Lines.length + 1).padStart(2, '0');
    const scheduled = round2(Number(newPayLineScheduled) || 0);
    setG703Lines((prev) => [
      ...prev,
      {
        sovItemId: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemNumber: itemNum,
        description: desc,
        source: newPayLineSource,
        scheduledValue: scheduled,
        previousCompleted: 0,
        thisPeriod: 0,
        storedMaterials: 0,
        totalCompletedAndStored: 0,
        percentComplete: 0,
        balanceToFinish: scheduled,
      },
    ]);
    setNewPayLineNum('');
    setNewPayLineDesc('');
    setNewPayLineScheduled('');
    setNewPayLineSource('contract');
  };

  const pullG703FromOriginalSov = () => {
    if (!sovItems || sovItems.length === 0) return;
    setG703Lines((prev) => {
      const prevById = new Map<string, G703Line>();
      for (const line of prev) {
        if (line.sovItemId) prevById.set(line.sovItemId, line);
      }
      return sovItems.map((s: any) => {
        const existing = prevById.get(s.id);
        if (existing) return existing;
        const scheduledValue = round2(Number(s.scheduled_value) || 0);
        return {
          sovItemId: s.id,
          itemNumber: s.item_number || '01',
          description: s.description || 'Scope Item',
          source: s.source === 'change_order' ? 'change_order' : 'contract',
          scheduledValue,
          previousCompleted: 0,
          thisPeriod: 0,
          storedMaterials: 0,
          totalCompletedAndStored: 0,
          percentComplete: 0,
          balanceToFinish: scheduledValue,
        };
      });
    });
  };

  const setG703LinePercent = (idx: number, targetPct: number) => {
    setG703Lines((prev) => {
      const next = [...prev];
      const l = next[idx];
      const targetTotal = round2((l.scheduledValue * targetPct) / 100);
      const thisPeriod = round2(targetTotal - l.previousCompleted - l.storedMaterials);
      next[idx] = { ...l, thisPeriod };
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="bg-slate-900 text-white px-6 py-4 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <DollarSign className="w-6 h-6 text-emerald-400" />
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">
                Accounting, SOV &amp; AIA G702/G703 Billing
              </h1>
              <p className="text-xs text-slate-400">
                Billing Queue • Change Order SOV Sync • Progress &amp; Retainage Pay Apps
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link href="/" className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
              Calendar
            </Link>
            <Link href="/estimator" className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
              Estimator
            </Link>
            <Link href="/jobs" className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
              Jobs
            </Link>
            <Link href="/customers" className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
              Customers
            </Link>
            <Link href="/warehouse" className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700">
              Warehouse
            </Link>
            <button
              type="button"
              onClick={handleExportQuickBooksCsv}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export QuickBooks CSV</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl p-1.5 w-fit shadow-sm">
          <button
            type="button"
            onClick={() => setActiveView('aia')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
              activeView === 'aia'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            AIA Billing &amp; Pay Apps
          </button>
          <button
            type="button"
            onClick={() => setActiveView('payroll')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition ${
              activeView === 'payroll'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Payroll &amp; ConnectPay Queue
          </button>
        </div>

        {activeView === 'payroll' ? (
          <AccountingQueueView />
        ) : (
          <>
        {loadError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              {loadError}
            </span>
            <button onClick={fetchAccounting} className="text-red-700 hover:underline font-bold">
              Retry
            </button>
          </div>
        )}

        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {statusMsg}
            </span>
            <button onClick={() => setStatusMsg(null)} className="text-emerald-700 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Open Change Order Alerts */}
        {openCoAlerts.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1.5">
            <div className="font-extrabold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Open / Pending Change Orders ({openCoAlerts.length}) — Review before billing</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {openCoAlerts.map((co) => (
                <Link
                  key={co.id}
                  href={`/jobs/${co.job_id}/change-orders`}
                  className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-semibold"
                >
                  {co.job?.job_number || 'Job'} • {co.co_number}: {co.title} ({co.type === 'deduction' ? '-' : '+'}
                  {fmt(co.amount)})
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Accountant Queue Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-bold text-slate-500 mr-1">Accountant Queue:</span>
            {['ALL', ...accountantOptions, 'UNASSIGNED'].map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setAccountantFilter(name)}
                className={`px-3 py-1 rounded-full font-bold border transition ${
                  accountantFilter === name
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {name === 'ALL' ? 'All' : name === 'UNASSIGNED' ? 'Unassigned' : name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold"
            >
              <option value="ALL">All Statuses</option>
              {SOV_WORKFLOW_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={fetchAccounting}
              className="p-2 rounded-xl border border-slate-300 hover:bg-slate-50"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Billing Queue & Jobs */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-extrabold uppercase text-slate-600">
                Billing Queue ({queue.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {queue.length === 0 ? (
                  <div className="p-5 text-center text-xs text-slate-400">
                    No pay applications in this queue yet.
                  </div>
                ) : (
                  queue.map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => loadJobWorkspace(app.job_id, app.id)}
                      className={`w-full text-left px-4 py-2.5 hover:bg-blue-50/50 transition text-xs ${
                        activePayApp?.id === app.id ? 'bg-blue-50 border-l-4 border-l-blue-600' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 truncate">
                          {app.job?.job_number ? `[${app.job.job_number}] ` : ''}
                          {app.job?.project_name || 'Job'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                          {app.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex justify-between">
                        <span>
                          App #{app.application_number} • {app.assigned_accountant || 'Unassigned'}
                        </span>
                        <strong className="text-slate-900">{fmt(app.current_payment_due)}</strong>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-extrabold uppercase text-slate-600">
                All Active Jobs ({jobs.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {jobs.map((j) => (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => loadJobWorkspace(j.id)}
                    className={`w-full text-left px-4 py-2.5 hover:bg-slate-50 transition text-xs ${
                      selectedJobId === j.id ? 'bg-emerald-50 border-l-4 border-l-emerald-600' : ''
                    }`}
                  >
                    <div className="font-bold text-slate-900 truncate">
                      {j.job_number ? `[${j.job_number}] ` : ''}
                      {j.project_name}
                    </div>
                    <div className="text-[11px] text-slate-500 flex justify-between mt-0.5">
                      <span className="truncate">{j.client_company || '—'}</span>
                      <span>
                        SOV: {j.sov_summary?.count || 0} ({fmt(j.sov_summary?.total || j.quote_amount)})
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Job SOV & AIA G702/G703 Workspace */}
          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-5">
            {!selectedJob ? (
              <div className="p-12 text-center text-slate-400 text-xs">
                Select a Pay Application or Job on the left to manage its Schedule of Values (SOV) and generate AIA G702 / G703 bills.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-emerald-600" />
                      <span>
                        {selectedJob.job_number ? `[${selectedJob.job_number}] ` : ''}
                        {selectedJob.project_name}
                      </span>
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selectedJob.client_company || '—'} • Contract Quote: {fmt(selectedJob.quote_amount)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {!isAccountingOnly && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleImportSovFromQuote}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Import SOV from Quote / Scope</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleCreatePayApp(false)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Pay App</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleCreatePayApp(true)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
                    >
                      Bill Retainage
                    </button>
                  </div>
                </div>

                {/* Uneditable Job Reference Tabs: Original SOV, Warehouse & Install, POs, COs */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setRefTab('sov')}
                        className={`px-3 py-1.5 rounded-lg font-bold border ${
                          refTab === 'sov'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Original SOV ({sovItems.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRefTab('warehouse_install')}
                        className={`px-3 py-1.5 rounded-lg font-bold border ${
                          refTab === 'warehouse_install'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Warehouse &amp; Install (Read-Only)
                      </button>
                      <button
                        type="button"
                        onClick={() => setRefTab('pos')}
                        className={`px-3 py-1.5 rounded-lg font-bold border ${
                          refTab === 'pos'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Purchase Orders ({jobPOs.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRefTab('cos')}
                        className={`px-3 py-1.5 rounded-lg font-bold border ${
                          refTab === 'cos'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        Change Orders ({jobCOs.length})
                      </button>
                    </div>
                    {!isAccountingOnly && (
                      <Link
                        href={`/jobs/${selectedJob.id}/change-orders`}
                        className="text-[11px] font-bold text-blue-700 hover:underline"
                      >
                        Manage Change Orders →
                      </Link>
                    )}
                  </div>

                  {refTab === 'sov' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-extrabold uppercase text-slate-700">
                          Original Schedule of Values — Uneditable ({sovItems.length} lines • Total:{' '}
                          {fmt(sovItems.reduce((s, i) => s + (Number(i.scheduled_value) || 0), 0))})
                        </h3>
                      </div>

                      <div className="rounded-xl border border-slate-200 overflow-hidden text-xs">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="p-2 w-16">#</th>
                              <th className="p-2">Description</th>
                              <th className="p-2 w-28">Source</th>
                              <th className="p-2 w-32 text-right">Scheduled Value</th>
                              {!isAccountingOnly && <th className="p-2 w-10"></th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {sovItems.map((it) => (
                              <tr key={it.id}>
                                <td className="p-2 font-mono">{it.item_number}</td>
                                <td className="p-2 font-semibold">{it.description}</td>
                                <td className="p-2">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                      it.source === 'change_order'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {it.source === 'change_order' ? 'Change Order' : 'Contract'}
                                  </span>
                                </td>
                                <td className="p-2 text-right font-mono font-bold">
                                  {fmt(it.scheduled_value)}
                                </td>
                                {!isAccountingOnly && (
                                  <td className="p-2 text-right">
                                    {it.source !== 'change_order' && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteSovRow(it.id)}
                                        className="text-slate-400 hover:text-rose-600"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {!isAccountingOnly && (
                        <form onSubmit={handleAddSovRow} className="flex items-center gap-2 text-xs">
                          <input
                            type="text"
                            value={newSovDesc}
                            onChange={(e) => setNewSovDesc(e.target.value)}
                            placeholder="Add SOV line description (e.g. Toilet Partitions - Furnish & Install)..."
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300"
                          />
                          <input
                            type="number"
                            step="0.01"
                            value={newSovVal}
                            onChange={(e) => setNewSovVal(e.target.value)}
                            placeholder="Scheduled $"
                            className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono"
                          />
                          <button
                            type="submit"
                            disabled={isBusy || !newSovDesc.trim()}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold disabled:opacity-50"
                          >
                            + Add Line
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {refTab === 'warehouse_install' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          Warehouse Updates (Uneditable)
                        </div>
                        <div>
                          Status:{' '}
                          <strong className="uppercase">
                            {jobDetails?.warehouse_status || 'pending'}
                          </strong>
                        </div>
                        <div>
                          Staging Bay / Location:{' '}
                          <strong>{jobDetails?.warehouse_location || '—'}</strong>
                        </div>
                        <div>
                          Material ETA: <strong>{jobDetails?.material_eta || '—'}</strong>
                        </div>
                        <div>
                          Staged At:{' '}
                          <strong>
                            {jobDetails?.material_staged_at
                              ? new Date(jobDetails.material_staged_at).toLocaleDateString()
                              : '—'}
                          </strong>
                        </div>
                        <div>
                          Loaded At:{' '}
                          <strong>
                            {jobDetails?.material_loaded_at
                              ? new Date(jobDetails.material_loaded_at).toLocaleDateString()
                              : '—'}
                          </strong>
                        </div>
                        {jobDetails?.warehouse_notes && (
                          <div className="text-slate-600 pt-1 border-t border-slate-200">
                            Notes: {jobDetails.warehouse_notes}
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          Install Updates (Uneditable)
                        </div>
                        <div>
                          Install Status:{' '}
                          <strong className="uppercase">
                            {jobDetails?.install_request_status || 'not_requested'}
                          </strong>
                        </div>
                        <div>
                          Requested Install Date:{' '}
                          <strong>{jobDetails?.requested_install_date || '—'}</strong>
                        </div>
                        <div>
                          Site Available Range:{' '}
                          <strong>{jobDetails?.site_available_range || '—'}</strong>
                        </div>
                        {jobDetails?.install_availability_notes && (
                          <div className="text-slate-600 pt-1 border-t border-slate-200">
                            Notes: {jobDetails.install_availability_notes}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {refTab === 'pos' && (
                    <div className="rounded-xl border border-slate-200 overflow-hidden text-xs">
                      {jobPOs.length === 0 ? (
                        <div className="p-4 text-center text-slate-400">
                          No purchase orders for this job.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {jobPOs.map((po) => (
                            <div key={po.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 mr-2">
                                  {po.po_number}
                                </span>
                                <span className="font-bold text-slate-900">{po.vendor}</span>
                                <span className="ml-2 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                  {po.status}
                                </span>
                                {po.expected_delivery_date && (
                                  <span className="ml-2 text-slate-500">
                                    ETA: {po.expected_delivery_date}
                                  </span>
                                )}
                              </div>
                              <div className="font-mono font-bold text-slate-900">
                                {fmt(po.total_cost)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {refTab === 'cos' && (
                    <div className="rounded-xl border border-slate-200 overflow-hidden text-xs">
                      {jobCOs.length === 0 ? (
                        <div className="p-4 text-center text-slate-400">
                          No change orders for this job.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {jobCOs.map((co) => (
                            <div key={co.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-mono font-bold px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 mr-2">
                                  {co.co_number}
                                </span>
                                <span className="font-bold text-slate-900">{co.title}</span>
                                <span className="ml-2 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                  {co.status}
                                </span>
                              </div>
                              <div
                                className={`font-mono font-bold ${
                                  co.type === 'deduction' ? 'text-rose-700' : 'text-emerald-700'
                                }`}
                              >
                                {co.type === 'deduction' ? '-' : '+'}
                                {fmt(co.amount)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Pay Application Selector & G702/G703 Editor */}
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold uppercase text-slate-700">
                        Pay Applications:
                      </span>
                      {jobPayApps.map((a) => (
                        <div key={a.id} className="inline-flex items-center">
                          <button
                            type="button"
                            onClick={() => selectPayAppForEditing(a)}
                            className={`px-2.5 py-1 rounded-l-lg text-xs font-bold border ${
                              activePayApp?.id === a.id
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-slate-50 text-slate-700 border-slate-300'
                            }`}
                          >
                            App #{a.application_number} ({a.status})
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeletePayApp(a.id, a.application_number)}
                            title={`Delete Pay Application #${a.application_number}`}
                            className={`px-1.5 py-1 rounded-r-lg border-y border-r text-xs transition-colors disabled:opacity-50 ${
                              activePayApp?.id === a.id
                                ? 'bg-blue-700 hover:bg-rose-600 text-white border-blue-600'
                                : 'bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 border-slate-300'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {activePayApp && liveSummary && (() => {
                    const pmName = (jobDetails?.project_manager || selectedJob?.project_manager || '').trim();
                    const pmEmp = employeesList.find(
                      (e) => e.fullName.trim().toLowerCase() === pmName.toLowerCase()
                    );
                    const originalEstimateAmount = round2(Number(jobDetails?.quote_amount ?? selectedJob?.quote_amount) || 0);
                    const originalCoAmount = round2(
                      jobCOs
                        .filter((co) => co.status === 'approved' || co.status === 'billed')
                        .reduce(
                          (s, co) =>
                            s + (co.type === 'deduction' ? -Math.abs(Number(co.amount) || 0) : Math.abs(Number(co.amount) || 0)),
                          0
                        )
                    );
                    const originalEstPlusCos = round2(originalEstimateAmount + originalCoAmount);
                    const balanceToFinishPlusRet = round2(
                      liveSummary.contractSumToDate - liveSummary.totalEarnedLessRetainage
                    );
                    const warehousePhotos = jobPOs.flatMap((po) => {
                      const { meta } = parseWarehouseMeta(po.notes);
                      return [
                        ...(meta.receivedPhotos || []).map((ph) => ({ ...ph, poNumber: po.po_number, kind: 'Received' })),
                        ...(meta.returnPhotos || []).map((ph) => ({ ...ph, poNumber: po.po_number, kind: 'Returned' })),
                      ];
                    });
                    const invoiceDateDisplay =
                      invoiceDateOverride ||
                      (activePayApp.created_at
                        ? new Date(activePayApp.created_at).toLocaleDateString()
                        : new Date().toLocaleDateString());

                    return (
                    <div className="space-y-4 text-xs">
                      {/* Dynamic SOV Header Title */}
                      <div className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
                        {selectedJob.job_number ? `${selectedJob.job_number}-` : ''}SOV{' '}
                        {activePayApp.application_number} ({periodFrom || '—'} to {periodTo || '—'}){' '}
                        {selectedJob.project_name}
                        {finalBill && (
                          <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-100 text-rose-800 border border-rose-200 align-middle">
                            Final Bill
                          </span>
                        )}
                      </div>

                      {/* Card 1: Job / Estimator / Accountant / Retainage / Status / Actions */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-sky-50/80 border border-sky-200 rounded-2xl p-4">
                        {/* Left */}
                        <div className="space-y-2.5">
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-500">Job</div>
                            <div className="font-bold text-slate-900">
                              {selectedJob.job_number ? `${selectedJob.job_number} - ` : ''}
                              {selectedJob.project_name}
                              {selectedJob.client_company ? ` - ${selectedJob.client_company}` : ''}
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              Estimator:{' '}
                              <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold">
                                {jobDetails?.estimator_name || 'Unassigned'}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="flex-1 min-w-[130px]">
                              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                                Accountant
                              </label>
                              <select
                                value={assignedAccountant}
                                onChange={(e) => setAssignedAccountant(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold"
                              >
                                <option value="">Unassigned</option>
                                {accountantOptions.map((name) => (
                                  <option key={name} value={name}>
                                    {name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex flex-col gap-1 pt-3">
                              <Link
                                href={`/jobs/${selectedJob.id}`}
                                className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 text-[10px] font-bold inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Job Overview</span>
                              </Link>
                              <Link
                                href="/customers"
                                className="px-2.5 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-900 border border-sky-300 text-[10px] font-bold inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Customer Info</span>
                              </Link>
                            </div>
                          </div>
                        </div>

                        {/* Center: Retainage & Final Bill */}
                        <div className="space-y-2.5 md:border-x md:border-sky-200/80 md:px-4">
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-500">
                              Retainage
                            </div>
                            <div className="text-lg font-black text-slate-900">
                              {completedRetPct}%
                              {storedRetPct !== completedRetPct && (
                                <span className="text-xs font-semibold text-slate-500 ml-1">
                                  ({storedRetPct}% stored)
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowRetainageEdit((v) => !v)}
                              className="mt-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-[11px] font-bold"
                            >
                              {showRetainageEdit ? 'Hide Retainage Editor' : 'Change Retainage'}
                            </button>
                            {showRetainageEdit && (
                              <div className="grid grid-cols-2 gap-2 mt-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500">
                                    Completed %
                                  </label>
                                  <input
                                    type="number"
                                    step="0.5"
                                    min={0}
                                    value={completedRetPct}
                                    onChange={(e) => setCompletedRetPct(e.target.value)}
                                    className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono text-right"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-slate-500">
                                    Stored %
                                  </label>
                                  <input
                                    type="number"
                                    step="0.5"
                                    min={0}
                                    value={storedRetPct}
                                    onChange={(e) => setStoredRetPct(e.target.value)}
                                    className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono text-right"
                                  />
                                </div>
                              </div>
                            )}
                          </div>

                          <label className="flex items-start gap-2 cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={finalBill}
                              onChange={(e) => setFinalBill(e.target.checked)}
                              className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                            />
                            <span className="font-bold text-slate-800 leading-tight">
                              Final Bill this Job
                              <span className="block text-[10px] font-normal text-slate-500">
                                Auto-updates job status when submitted/paid.
                              </span>
                            </span>
                          </label>
                        </div>

                        {/* Right: Status, Email PM, Print AIA, Bill Retainage */}
                        <div className="space-y-2.5">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                              Status
                            </label>
                            <select
                              value={sovStatus}
                              onChange={(e) => setSovStatus(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                            >
                              {SOV_WORKFLOW_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="text-[11px] text-slate-700 flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span>Email PM:</span>
                            {pmEmp?.email ? (
                              <a
                                href={`mailto:${pmEmp.email}`}
                                className="text-blue-700 font-semibold hover:underline truncate"
                              >
                                {pmEmp.email}
                              </a>
                            ) : (
                              <span className="text-slate-500">{pmName || 'Unassigned'}</span>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => setShowPrintModal(true)}
                              className="w-full px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-1.5"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Print AIA</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCreatePayApp(true)}
                              className="w-full px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-900 font-bold"
                            >
                              Bill Retainage
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Card 2: Bill-To Address */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-sky-50/50 border border-sky-200 rounded-2xl p-3.5">
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            Bill to Name
                          </label>
                          <input
                            type="text"
                            value={billToName}
                            onChange={(e) => setBillToName(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            Customer Address
                          </label>
                          <input
                            type="text"
                            value={customerAddress}
                            onChange={(e) => setCustomerAddress(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            City
                          </label>
                          <input
                            type="text"
                            value={customerCity}
                            onChange={(e) => setCustomerCity(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-1">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            State
                          </label>
                          <input
                            type="text"
                            value={customerState}
                            onChange={(e) => setCustomerState(e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            Zip
                          </label>
                          <input
                            type="text"
                            value={customerZip}
                            onChange={(e) => setCustomerZip(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                      </div>

                      {/* Card 3: Application #, Customer Contract #, Invoice Date, Period From/To, Retainage Only */}
                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 bg-sky-50/50 border border-sky-200 rounded-2xl p-3.5 items-end">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            Application #
                          </label>
                          <div className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono font-bold text-slate-900">
                            {activePayApp.application_number}
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            Customer Contract #
                          </label>
                          <input
                            type="text"
                            value={customerContractNumber}
                            onChange={(e) => setCustomerContractNumber(e.target.value)}
                            placeholder="Optional"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            Invoice Date
                          </label>
                          <div className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-100 font-semibold text-slate-700">
                            {invoiceDateDisplay}
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            Period From
                          </label>
                          <input
                            type="date"
                            value={periodFrom}
                            onChange={(e) => setPeriodFrom(e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                            Period To
                          </label>
                          <input
                            type="date"
                            value={periodTo}
                            onChange={(e) => setPeriodTo(e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                        </div>
                        <label className="flex items-center gap-2 font-bold text-amber-800 cursor-pointer pb-1.5">
                          <input
                            type="checkbox"
                            checked={isRetainageRelease}
                            onChange={(e) => setIsRetainageRelease(e.target.checked)}
                          />
                          <span>Retainage Only</span>
                        </label>
                      </div>

                      {/* Notice if an existing pay app is missing original estimator contract lines */}
                      {g703Lines.every((l) => l.source === 'change_order') &&
                        sovItems.some((s: any) => s.source !== 'change_order') && (
                          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                              This Pay Application is missing the original estimate SOV categories.
                            </span>
                            <button
                              type="button"
                              onClick={pullG703FromOriginalSov}
                              className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
                            >
                              Pull Original SOV Lines
                            </button>
                          </div>
                        )}

                      {/* G703 Customization Toolbar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-500">
                          Broad estimate sections &amp; Change Orders — enter either $ or % Charged This Period.
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={pullG703FromOriginalSov}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                          >
                            Pull Original SOV
                          </button>
                          <button
                            type="button"
                            onClick={clearAllG703Lines}
                            disabled={g703Lines.length === 0}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold disabled:opacity-40"
                          >
                            Remove All Items
                          </button>
                        </div>
                      </div>

                      {/* G703 Editable Table matching Screenshot 1 */}
                      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead className="bg-slate-100 text-[10px] uppercase text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="p-2">Name / Description</th>
                              <th className="p-2 text-right">Scheduled Value</th>
                              <th className="p-2 text-right">From Previous</th>
                              <th className="p-2 text-right">$ Charged</th>
                              <th className="p-2 text-right">% Charged</th>
                              <th className="p-2 text-right">This Period</th>
                              <th className="p-2 text-right">Material Stored</th>
                              <th className="p-2 text-right">Total Comp.</th>
                              <th className="p-2 text-right">Balance to Finish</th>
                              <th className="p-2 text-center">Del</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {liveSummary.lines.length === 0 ? (
                              <tr>
                                <td colSpan={10} className="p-4 text-center text-slate-400">
                                  No items in this SOV yet. Add custom line items below or click Pull Original SOV.
                                </td>
                              </tr>
                            ) : (
                              liveSummary.lines.map((l, idx) => {
                                const periodPct =
                                  l.scheduledValue !== 0
                                    ? Math.round((l.thisPeriod / l.scheduledValue) * 1000) / 10
                                    : 0;
                                return (
                                  <tr key={l.sovItemId || idx} className="hover:bg-slate-50/70">
                                    <td className="p-2">
                                      <input
                                        type="text"
                                        value={g703Lines[idx]?.description ?? ''}
                                        onChange={(e) =>
                                          updateG703LineText(idx, 'description', e.target.value)
                                        }
                                        className="w-full min-w-[200px] px-1.5 py-1 rounded border border-slate-300 font-medium"
                                      />
                                    </td>
                                    <td className="p-2 text-right">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={g703Lines[idx]?.scheduledValue ?? 0}
                                        onChange={(e) =>
                                          updateG703LineField(
                                            idx,
                                            'scheduledValue',
                                            Number(e.target.value)
                                          )
                                        }
                                        className="w-24 px-1.5 py-1 rounded border border-slate-300 text-right font-mono font-semibold"
                                      />
                                    </td>
                                    <td className="p-2 text-right font-mono text-slate-600 whitespace-nowrap">
                                      {fmt(l.previousCompleted)}
                                    </td>
                                    <td className="p-2 text-right">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={g703Lines[idx]?.thisPeriod ?? 0}
                                        onChange={(e) =>
                                          updateG703LineField(
                                            idx,
                                            'thisPeriod',
                                            Number(e.target.value)
                                          )
                                        }
                                        className="w-24 px-1.5 py-1 rounded border border-blue-300 bg-blue-50/30 text-right font-mono font-semibold"
                                      />
                                    </td>
                                    <td className="p-2 text-right">
                                      <div className="inline-flex items-center gap-0.5">
                                        <input
                                          type="number"
                                          step="1"
                                          min={0}
                                          max={100}
                                          value={periodPct}
                                          onChange={(e) => {
                                            const p = Number(e.target.value) || 0;
                                            const amt = round2((l.scheduledValue * p) / 100);
                                            updateG703LineField(idx, 'thisPeriod', amt);
                                          }}
                                          className="w-16 px-1.5 py-1 rounded border border-blue-300 bg-blue-50/30 text-right font-mono"
                                        />
                                        <span className="text-slate-400">%</span>
                                      </div>
                                    </td>
                                    <td className="p-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                                      {fmt(l.thisPeriod)}
                                    </td>
                                    <td className="p-2 text-right">
                                      <input
                                        type="number"
                                        step="0.01"
                                        value={g703Lines[idx]?.storedMaterials ?? 0}
                                        onChange={(e) =>
                                          updateG703LineField(
                                            idx,
                                            'storedMaterials',
                                            Number(e.target.value)
                                          )
                                        }
                                        className="w-24 px-1.5 py-1 rounded border border-slate-300 text-right font-mono"
                                      />
                                    </td>
                                    <td className="p-2 text-right font-mono font-bold whitespace-nowrap">
                                      {fmt(l.totalCompletedAndStored)}
                                    </td>
                                    <td className="p-2 text-right font-mono text-slate-700 whitespace-nowrap">
                                      {fmt(l.balanceToFinish)}
                                    </td>
                                    <td className="p-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() => removeG703Line(idx)}
                                        className="p-1 text-slate-400 hover:text-rose-600"
                                        title="Remove item from SOV"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>

                        {/* Add Custom Pay App Line Item */}
                        <div className="p-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-2 text-[11px]">
                          <input
                            type="text"
                            placeholder="Item #"
                            value={newPayLineNum}
                            onChange={(e) => setNewPayLineNum(e.target.value)}
                            className="w-20 px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                          />
                          <input
                            type="text"
                            placeholder="Custom line description (e.g. Shipping, Toilet Partitions)..."
                            value={newPayLineDesc}
                            onChange={(e) => setNewPayLineDesc(e.target.value)}
                            className="flex-1 min-w-[200px] px-2 py-1 rounded border border-slate-300 bg-white"
                          />
                          <input
                            type="number"
                            step="0.01"
                            placeholder="Scheduled ($)"
                            value={newPayLineScheduled}
                            onChange={(e) => setNewPayLineScheduled(e.target.value)}
                            className="w-28 px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                          />
                          <select
                            value={newPayLineSource}
                            onChange={(e) =>
                              setNewPayLineSource(
                                e.target.value === 'change_order' ? 'change_order' : 'contract'
                              )
                            }
                            className="px-2 py-1 rounded border border-slate-300 bg-white font-semibold"
                          >
                            <option value="contract">Contract</option>
                            <option value="change_order">Change Order</option>
                          </select>
                          <button
                            type="button"
                            onClick={addCustomG703Line}
                            disabled={!newPayLineDesc.trim()}
                            className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1 disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Line</span>
                          </button>
                        </div>
                      </div>

                      {/* 3x3 AIA G702 Summary Grid (matching Screenshot 2) */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-sky-50/80 border border-sky-200">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Original Contract Sum</div>
                          <div className="font-mono font-bold text-slate-900 text-sm">{fmt(liveSummary.originalContractSum)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Change Order Amount</div>
                          <div className="font-mono font-bold text-slate-900 text-sm">{fmt(liveSummary.netChangeOrders)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Contract Sum to Date</div>
                          <div className="font-mono font-black text-slate-900 text-sm">{fmt(liveSummary.contractSumToDate)}</div>
                        </div>

                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Total Completed and Stored</div>
                          <div className="font-mono font-bold text-slate-900 text-sm">{fmt(liveSummary.totalCompletedAndStored)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Less {completedRetPct}% Retainage</div>
                          <div className="font-mono font-bold text-amber-700 text-sm">{fmt(liveSummary.retainageAmount)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Total Earned Less Retainer</div>
                          <div className="font-mono font-bold text-slate-900 text-sm">{fmt(liveSummary.totalEarnedLessRetainage)}</div>
                        </div>

                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Previously Billed</div>
                          <div className="font-mono font-bold text-slate-700 text-sm">{fmt(liveSummary.lessPreviousCertificates)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Current Payment Due</div>
                          <div className="font-mono font-black text-emerald-700 text-base">{fmt(liveSummary.currentPaymentDue)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Balance to Finish, Plus Retainage</div>
                          <div className="font-mono font-bold text-slate-900 text-sm">{fmt(balanceToFinishPlusRet)}</div>
                        </div>
                      </div>

                      {/* Original Estimate and CO Amounts (Read-Only Reference) */}
                      <div className="space-y-1.5">
                        <h3 className="text-sm font-black text-slate-900">
                          Original Estimate and CO Amounts
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-500">Original Estimate Contract Amount</div>
                            <div className="font-mono font-bold text-slate-900">{fmt(originalEstimateAmount)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-500">Original CO Amount</div>
                            <div className="font-mono font-bold text-slate-900">{fmt(originalCoAmount)}</div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold uppercase text-slate-500">Original Estimate Contract Amount + COs</div>
                            <div className="font-mono font-black text-slate-900">{fmt(originalEstPlusCos)}</div>
                          </div>
                        </div>
                      </div>

                      {/* Notes, Billing Platform (presets + custom text), & Invoice Date Override */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Notes
                          </label>
                          <textarea
                            rows={3}
                            value={payAppNotes}
                            onChange={(e) => setPayAppNotes(e.target.value)}
                            placeholder="Internal accounting or billing notes..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="space-y-2.5">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Billing Platform
                            </label>
                            <input
                              type="text"
                              list="billing-platform-presets"
                              value={billingPlatform}
                              onChange={(e) => setBillingPlatform(e.target.value)}
                              placeholder="Select or type custom..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                            />
                            <datalist id="billing-platform-presets">
                              {BILLING_PLATFORM_OPTIONS.map((opt) => (
                                <option key={opt} value={opt} />
                              ))}
                            </datalist>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Invoice Date Override
                            </label>
                            <input
                              type="date"
                              value={invoiceDateOverride}
                              onChange={(e) => setInvoiceDateOverride(e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Attachments (Bill Upload, Warehouse Receiving Photos, Invoice Sent to Customer) */}
                      <div className="space-y-2">
                        <h3 className="text-sm font-black text-slate-900 bg-sky-50 border border-sky-200 px-3.5 py-2 rounded-xl">
                          Attachments
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {/* Bill Upload */}
                          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
                            <div className="font-bold text-slate-700">Bill Upload</div>
                            <label className="flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer text-[11px] font-semibold text-slate-600">
                              <Upload className="w-3.5 h-3.5 text-blue-600" />
                              <span>{isUploadingBill ? 'Uploading...' : 'Drop or click to upload bill'}</span>
                              <input
                                type="file"
                                multiple
                                disabled={isUploadingBill}
                                onChange={(e) => {
                                  handleUploadSovFile(e.target.files, 'bill');
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                            {billUploads.map((att, i) => (
                              <div key={`bill-${i}`} className="flex items-center justify-between gap-2 text-[11px] bg-blue-50 px-2 py-1 rounded border border-blue-200">
                                <a href={att.url} target="_blank" rel="noreferrer" className="text-blue-800 font-semibold hover:underline truncate">
                                  {att.filename}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => setBillUploads((prev) => prev.filter((_, idx) => idx !== i))}
                                  className="text-blue-600 hover:text-rose-600 font-bold"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>

                          {/* Receiving Photos (from Warehouse) */}
                          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
                            <div className="font-bold text-slate-700">
                              Receiving Photos (from Warehouse)
                            </div>
                            {warehousePhotos.length === 0 ? (
                              <div className="text-[11px] text-slate-400 italic py-2">
                                No receiving photos uploaded on this job&apos;s POs yet.
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {warehousePhotos.map((ph, i) => (
                                  <a
                                    key={`wh-${i}`}
                                    href={ph.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold hover:underline"
                                  >
                                    {ph.poNumber} • {ph.kind} #{i + 1}
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Invoice Sent to Customer */}
                          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
                            <div className="font-bold text-slate-700">Invoice Sent to Customer</div>
                            <label className="flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer text-[11px] font-semibold text-slate-600">
                              <Upload className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{isUploadingSentInv ? 'Uploading...' : 'Drop or click to upload invoice'}</span>
                              <input
                                type="file"
                                multiple
                                disabled={isUploadingSentInv}
                                onChange={(e) => {
                                  handleUploadSovFile(e.target.files, 'invoice_sent');
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>
                            {invoiceSentUploads.map((att, i) => (
                              <div key={`sent-${i}`} className="flex items-center justify-between gap-2 text-[11px] bg-emerald-50 px-2 py-1 rounded border border-emerald-200">
                                <a href={att.url} target="_blank" rel="noreferrer" className="text-emerald-800 font-semibold hover:underline truncate">
                                  {att.filename}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => setInvoiceSentUploads((prev) => prev.filter((_, idx) => idx !== i))}
                                  className="text-emerald-600 hover:text-rose-600 font-bold"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Phase Timestamps Audit Strip */}
                      {sovPhaseHistory.length > 0 && (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                          <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Phase Transition Timestamps</span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {sovPhaseHistory.map((ph, i) => (
                              <span
                                key={`ph-${i}`}
                                className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-700"
                              >
                                <strong className="uppercase">{ph.phase}</strong> •{' '}
                                {new Date(ph.timestamp).toLocaleString()}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Save & Action Buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy || isUploadingBill || isUploadingSentInv}
                            onClick={() => handleSavePayApp()}
                            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Save SOV</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSavePayApp('submitted')}
                            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
                          >
                            Mark Submitted
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSavePayApp('paid')}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                          >
                            Mark Paid
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowPrintModal(true)}
                          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print AIA G702 / G703</span>
                        </button>
                      </div>
                    </div>
                    );
                  })()}
                </div>
              </>
            )}
          </div>
        </div>
          </>
        )}
      </main>

      <AIAG702PrintModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        job={selectedJob}
        payApp={
          activePayApp
            ? {
                ...activePayApp,
                period_to: periodTo,
                completed_retainage_percent: Number(completedRetPct) || 0,
                stored_retainage_percent: Number(storedRetPct) || 0,
                is_retainage_release: isRetainageRelease,
                g703_lines: g703Lines,
                notes: encodeSovMeta(buildCurrentSovMeta(), payAppNotes),
              }
            : null
        }
      />
    </div>
  );
}
