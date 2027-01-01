'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  X,
  Plus,
  Printer,
  ExternalLink,
  MapPin,
  Save,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import AirtableBlueHeader from '@/components/forms/AirtableBlueHeader';
import PurchaseOrderPrintModal from '@/components/PurchaseOrderPrintModal';
import { LegacyFileUploadField } from '@/components/forms/LegacyFormPrimitives';
import { FormAttachment } from '@/lib/forms/fieldForms';
import { parseWarehouseMetaFromRow } from '@/lib/warehouse/poLifecycle';

function fmtMoney(n: number | null | undefined): string {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDate(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(raw);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

function daysSince(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return String(Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000)));
}

export default function LegacyNewJobOverviewPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const [detail, setDetail] = useState<{
    job: any;
    customer: any;
    customerContacts: any[];
    pmContact: any;
    purchaseOrders: any[];
    changeOrders: any[];
  } | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const [dashboardNotes, setDashboardNotes] = useState('');
  const [miscAttachments, setMiscAttachments] = useState<FormAttachment[]>([]);
  const [jobBilledComplete, setJobBilledComplete] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [printingPo, setPrintingPo] = useState<any | null>(null);

  const loadJobs = useCallback(async (q: string) => {
    setIsLoadingList(true);
    try {
      const params = new URLSearchParams({ pageSize: '80', lite: '1' });
      if (q.trim()) params.set('search', q.trim());
      const res = await fetch(`/api/jobs?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.jobs)) {
        setJobs(data.jobs);
        setSelectedJobId((prev) => {
          if (prev && data.jobs.some((j: any) => j.id === prev)) return prev;
          return data.jobs[0]?.id || null;
        });
      }
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadJobs(search);
    }, 200);
    return () => clearTimeout(t);
  }, [search, loadJobs]);

  useEffect(() => {
    if (!selectedJobId) {
      setDetail(null);
      return;
    }
    setIsLoadingDetail(true);
    fetch(`/api/jobs/${selectedJobId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.job) {
          setDetail({
            job: d.job,
            customer: d.customer || null,
            customerContacts: Array.isArray(d.customerContacts) ? d.customerContacts : [],
            pmContact: d.pmContact || null,
            purchaseOrders: Array.isArray(d.purchaseOrders) ? d.purchaseOrders : [],
            changeOrders: Array.isArray(d.changeOrders) ? d.changeOrders : [],
          });
          setDashboardNotes(d.job.dashboard_notes || '');
          setMiscAttachments(
            Array.isArray(d.job.miscellaneous_attachments) ? d.job.miscellaneous_attachments : []
          );
          setJobBilledComplete(Boolean(d.job.job_billed_complete));
        }
      })
      .finally(() => setIsLoadingDetail(false));
  }, [selectedJobId]);

  const handleQuickSave = async () => {
    if (!selectedJobId) return;
    setIsSaving(true);
    setSaveNotice(null);
    try {
      const res = await fetch(`/api/jobs/${selectedJobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notes: detail?.job?.notes ?? null,
        }),
      });
      if (res.ok) {
        setSaveNotice('Saved.');
        setTimeout(() => setSaveNotice(null), 2500);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const job = detail?.job || null;
  const customer = detail?.customer || null;
  const contacts = detail?.customerContacts || [];
  const pos = detail?.purchaseOrders || [];
  const cos = detail?.changeOrders || [];

  const fullAddress = useMemo(() => {
    if (!job) return '';
    return [
      job.address_street,
      [job.address_city, job.address_state].filter(Boolean).join(', '),
      job.address_zip,
    ]
      .filter(Boolean)
      .join(' ');
  }, [job]);

  const googleMapsUrl = fullAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`
    : null;

  const contractAmount = Number(job?.contract_amount ?? job?.quote_amount ?? 0) || 0;
  const scopeItems: any[] = Array.isArray(job?.scope_items) ? job.scope_items : [];
  const totalCosts = scopeItems.reduce(
    (s, it) =>
      s +
      (Number(it.material_cost) || 0) +
      (Number(it.freight_cost) || 0) +
      (Number(it.tax_cost) || 0) +
      (Number(it.labor_cost) || 0),
    0
  );
  const profitDollar = contractAmount - totalCosts;
  const profitPct =
    contractAmount > 0 ? `${((profitDollar / contractAmount) * 100).toFixed(1)}%` : '—';

  const poTotals = useMemo(
    () => ({
      grand: pos.reduce((s, p) => s + (Number(p.total_cost) || 0), 0),
      tax: pos.reduce((s, p) => s + (Number(p.tax_amount) || 0), 0),
      freight: pos.reduce((s, p) => s + (Number(p.freight_amount) || 0), 0),
      other: pos.reduce((s, p) => s + (Number(p.other_adjustment_amount) || 0), 0),
    }),
    [pos]
  );

  const coTotalPrice = useMemo(
    () =>
      cos.reduce((s, c) => {
        const amt = Math.abs(Number(c.amount) || 0);
        return s + (c.type === 'deduction' ? -amt : amt);
      }, 0),
    [cos]
  );

  const primaryContacts = contacts.filter((c) => c.is_primary);
  const fieldContacts = contacts.filter((c) => !c.is_primary);

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col lg:flex-row font-sans">
      <AirtableBlueHeader title="Jobs" />

      {/* Middle Jobs List */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-screen">
        <div className="px-4 py-3.5 border-b border-slate-200">
          <h1 className="text-sm font-bold text-slate-900">Jobs</h1>
        </div>
        <div className="px-3 py-2.5 border-b border-slate-200">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search jobs..."
              className="w-full pl-8 pr-7 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-64 lg:max-h-none">
          {isLoadingList ? (
            <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading jobs...</span>
            </div>
          ) : jobs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No jobs matched</div>
          ) : (
            jobs.map((j) => {
              const active = j.id === selectedJobId;
              const title = [j.job_number, j.project_name, j.client_company]
                .filter(Boolean)
                .join(' - ');
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => setSelectedJobId(j.id)}
                  className={`w-full text-left px-3.5 py-2.5 transition cursor-pointer ${
                    active ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 leading-snug">{title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {j.project_manager || 'Unassigned'}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Job Overview Workspace */}
      <main className="flex-1 min-w-0 bg-white overflow-y-auto lg:max-h-screen">
        {isLoadingDetail || !job ? (
          <div className="p-16 text-center text-xs text-slate-400">
            {isLoadingDetail ? 'Loading job overview...' : 'Select a job on the left.'}
          </div>
        ) : (
          <div className="p-6 space-y-6 text-xs">
            {/* Title */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <h2 className="text-xl font-bold text-slate-900">
                {[job.job_number, job.project_name, job.client_company].filter(Boolean).join(' - ')}
              </h2>
              <div className="flex items-center gap-2">
                {saveNotice && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {saveNotice}
                  </span>
                )}
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleQuickSave}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </div>

            {/* Top Job Metadata Card */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Status</div>
                <div className="font-semibold text-slate-900 capitalize">{job.status || 'Open'}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Sections</div>
                <div className="text-slate-900">{job.scope_of_work || '—'}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">
                  Job Created Date
                </div>
                <div className="text-slate-900">{fmtDate(job.created_at)}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Estimator</div>
                <div className="text-slate-900">{job.estimator_name || '—'}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Age (Days)</div>
                <div className="text-slate-900">{daysSince(job.created_at)}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">PM</div>
                <div className="text-slate-900">{job.project_manager || 'Unassigned'}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Project Folder</div>
                {job.google_drive_folder_url ? (
                  <a
                    href={job.google_drive_folder_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold"
                  >
                    <span>Open Folder</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">
                  Job Billed Complete?
                </div>
                <input
                  type="checkbox"
                  checked={jobBilledComplete}
                  onChange={(e) => setJobBilledComplete(e.target.checked)}
                  className="accent-blue-600"
                />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Box Number</div>
                <div className="text-slate-900">{job.box_number || '—'}</div>
              </div>
            </div>

            {/* Accounting Hold Banner */}
            <div
              className={`p-3.5 rounded-lg border text-center space-y-1 ${
                job.accounting_hold
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-950'
              }`}
            >
              <div className="font-bold text-sm">
                {job.accounting_hold
                  ? 'ACCOUNTING HOLD'
                  : '🟢🟢🟢🟢🟢No Accounting Hold🟢🟢🟢🟢🟢'}
              </div>
              <div className="text-[11px]">
                If you have an accounting hold please check with accounting for deposit terms before
                creating a ticket. You will receive an email when accounting has received the
                deposit.
              </div>
            </div>

            {/* Dashboard Notes & Full Job Address */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Dashboard Notes
                </label>
                <textarea
                  rows={3}
                  value={dashboardNotes}
                  onChange={(e) => setDashboardNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="text-[11px] font-semibold text-slate-600">Full Job Address</div>
                <div className="text-slate-900 font-medium">{fullAddress || '—'}</div>
                {googleMapsUrl && (
                  <a
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-blue-700"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Google Maps</span>
                  </a>
                )}
              </div>
            </div>

            {/* Customer & Contacts */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-900 text-sm">Customer</div>
                  <div className="flex items-center gap-1.5">
                    <Link
                      href="/legacy/add-customer"
                      className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[10.5px] font-semibold"
                    >
                      Add customer
                    </Link>
                    <Link
                      href="/customers"
                      className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[10.5px] font-semibold"
                    >
                      Edit Customer
                    </Link>
                  </div>
                </div>
                <div className="font-bold text-slate-900">
                  {customer?.name || job.client_company || '—'}
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <div className="text-slate-500">Type</div>
                    <div className="font-medium">{customer?.customer_type || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Standing</div>
                    <div className="font-medium">{customer?.standing || 'No History'}</div>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="font-bold text-slate-900">Primary Contacts</div>
                {primaryContacts.length === 0 ? (
                  <div className="text-slate-400 text-[11px]">No primary contacts listed.</div>
                ) : (
                  primaryContacts.map((c: any) => (
                    <div key={c.id} className="text-[11px] bg-white p-2 rounded border border-slate-200">
                      <div className="font-semibold">{c.full_name}</div>
                      {c.email && <div className="text-slate-600">{c.email}</div>}
                      {c.phone && <div className="text-slate-600">{c.phone}</div>}
                    </div>
                  ))
                )}
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="font-bold text-slate-900">Field Contacts</div>
                {fieldContacts.length === 0 ? (
                  <div className="text-slate-400 text-[11px]">No field contacts listed.</div>
                ) : (
                  fieldContacts.map((c: any) => (
                    <div key={c.id} className="text-[11px] bg-white p-2 rounded border border-slate-200">
                      <div className="font-semibold">{c.full_name}</div>
                      {c.email && <div className="text-slate-600">{c.email}</div>}
                      {c.phone && <div className="text-slate-600">{c.phone}</div>}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Photos and Documents */}
            <section className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">Photos and Documents</h3>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <LegacyFileUploadField
                  label="Project Documents & Attachments"
                  attachments={miscAttachments}
                  onChange={setMiscAttachments}
                />
                <div>
                  <div className="text-[11px] font-semibold text-slate-600 mb-1">
                    Field Report Photos
                  </div>
                  <div className="text-slate-400 text-[11px]">No attachments</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600 mb-1">
                    Delivery Report Photos
                  </div>
                  <div className="text-slate-400 text-[11px]">No attachments</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600 mb-1">
                    Field Measurement PDF
                  </div>
                  <div className="text-slate-400 text-[11px]">No attachments</div>
                </div>
              </div>
            </section>

            {/* Estimate, POC & Project Bill Day */}
            <section className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">Estimate</h3>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Contract Amount</div>
                  <div className="text-sm font-bold">{fmtMoney(contractAmount)}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Total Costs</div>
                  <div className="text-sm font-bold">
                    {scopeItems.length > 0 ? fmtMoney(totalCosts) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Profit $</div>
                  <div className="text-sm font-bold">
                    {scopeItems.length > 0 ? fmtMoney(profitDollar) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Profit %</div>
                  <div className="text-sm font-bold">{profitPct}</div>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 sm:grid-cols-5 gap-4">
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Job POC First Name</div>
                  <div>{job.poc_first_name || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Job POC Last Name</div>
                  <div>{job.poc_last_name || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Job POC Title</div>
                  <div>{job.poc_title || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Job POC Email</div>
                  <div className="break-all">{job.client_email || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Job POC Phone</div>
                  <div>{job.client_phone || '—'}</div>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-3 gap-4">
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Customer Bill Day</div>
                  <div className="font-semibold">{customer?.bill_day || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">
                    Project Bill Day (Override)
                  </div>
                  <div className="font-semibold">—</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-slate-600">Bill Day Being Used</div>
                  <div className="font-semibold">{customer?.bill_day || '—'}</div>
                </div>
              </div>
            </section>

            {/* Purchase Orders Section */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Purchase Orders</h3>
                  <p className="text-[11px] text-slate-500">
                    Green vertical bar = received · Yellow vertical bar = released, not yet received
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/pm/purchase-orders/legacy?jobId=${job.id}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add a PO</span>
                  </Link>
                  {pos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPrintingPo(pos[0])}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print POs</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 overflow-x-auto bg-white">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Name</th>
                      <th className="py-2 px-3 font-semibold text-right">Grand Total</th>
                      <th className="py-2 px-3 font-semibold">Created</th>
                      <th className="py-2 px-3 font-semibold">View &amp; Edit Full PO</th>
                      <th className="py-2 px-3 font-semibold">Supplier</th>
                      <th className="py-2 px-3 font-semibold text-right">Shipping</th>
                      <th className="py-2 px-3 font-semibold text-right">Tax</th>
                      <th className="py-2 px-3 font-semibold text-right">Other</th>
                      <th className="py-2 px-3 font-semibold">Comments</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pos.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-6 text-center text-slate-400">
                          0 records
                        </td>
                      </tr>
                    ) : (
                      pos.map((p) => {
                        const isReceived = p.status === 'received' || Boolean(p.date_received);
                        const { plainNotes } = parseWarehouseMetaFromRow(p);
                        return (
                          <tr key={p.id}>
                            <td
                              className={`py-2 px-3 font-semibold border-l-4 ${
                                isReceived ? 'border-l-emerald-500' : 'border-l-amber-400'
                              }`}
                            >
                              {p.po_number}
                            </td>
                            <td className="py-2 px-3 text-right font-mono">
                              {fmtMoney(p.total_cost)}
                            </td>
                            <td className="py-2 px-3">{fmtDate(p.created_at)}</td>
                            <td className="py-2 px-3">
                              <Link
                                href="/legacy/edit-po"
                                className="text-blue-600 hover:underline font-semibold"
                              >
                                View &amp; Edit PO
                              </Link>
                            </td>
                            <td className="py-2 px-3">{p.vendor}</td>
                            <td className="py-2 px-3 text-right font-mono">
                              {fmtMoney(p.freight_amount)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono">
                              {fmtMoney(p.tax_amount)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono">
                              {fmtMoney(p.other_adjustment_amount)}
                            </td>
                            <td className="py-2 px-3 max-w-[180px] truncate">
                              {plainNotes || '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
                    <tr>
                      <td className="py-1.5 px-3">{pos.length} record(s)</td>
                      <td className="py-1.5 px-3 text-right font-mono">
                        Sum {fmtMoney(poTotals.grand)}
                      </td>
                      <td colSpan={3} />
                      <td className="py-1.5 px-3 text-right font-mono">
                        Sum {fmtMoney(poTotals.freight)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono">
                        Sum {fmtMoney(poTotals.tax)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono">
                        Sum {fmtMoney(poTotals.other)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {/* Change Orders Section */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Change Orders</h3>
                <Link
                  href={`/pm/change-orders/legacy?jobId=${job.id}`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add a CO</span>
                </Link>
              </div>
              <div className="rounded-lg border border-slate-200 overflow-x-auto bg-white">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Name</th>
                      <th className="py-2 px-3 font-semibold">CO Status</th>
                      <th className="py-2 px-3 font-semibold text-right">CO Price</th>
                      <th className="py-2 px-3 font-semibold">Brief Description</th>
                      <th className="py-2 px-3 font-semibold">Material Ordered?</th>
                      <th className="py-2 px-3 font-semibold">CO Created Date</th>
                      <th className="py-2 px-3 font-semibold">CO Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cos.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400">
                          0 orders
                        </td>
                      </tr>
                    ) : (
                      cos.map((c) => {
                        const signed =
                          c.type === 'deduction'
                            ? -Math.abs(Number(c.amount) || 0)
                            : Math.abs(Number(c.amount) || 0);
                        return (
                          <tr key={c.id}>
                            <td className="py-2 px-3 font-semibold">{c.co_number}</td>
                            <td className="py-2 px-3 capitalize">{c.status}</td>
                            <td className="py-2 px-3 text-right font-mono">{fmtMoney(signed)}</td>
                            <td className="py-2 px-3">{c.title}</td>
                            <td className="py-2 px-3">{c.material_ordered || '—'}</td>
                            <td className="py-2 px-3">{fmtDate(c.created_at)}</td>
                            <td className="py-2 px-3 max-w-[200px] truncate">{c.reason || '—'}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
                    <tr>
                      <td className="py-1.5 px-3" colSpan={2}>
                        {cos.length} order(s)
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono">
                        Sum {fmtMoney(coTotalPrice)}
                      </td>
                      <td colSpan={4} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {/* Credit Card Logs */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">Credit Card Logs</h3>
                <Link
                  href="/pm/cc-purchases"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add a Credit Card Charge</span>
                </Link>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 text-center text-slate-500 text-[11px]">
                View all credit card charges for this job in{' '}
                <Link href="/pm/cc-purchases/log" className="text-blue-600 hover:underline font-semibold">
                  Credit Card Transaction Log
                </Link>
                .
              </div>
            </section>
          </div>
        )}
      </main>

      <PurchaseOrderPrintModal
        isOpen={Boolean(printingPo)}
        onClose={() => setPrintingPo(null)}
        job={job}
        po={printingPo}
        pmContact={detail?.pmContact}
      />
    </div>
  );
}
