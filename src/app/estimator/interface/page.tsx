'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  Paperclip,
  Save,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  Image as ImageIcon,
} from 'lucide-react';

interface JobLineItem {
  id: string;
  scope_item: string;
  section: string;
  supplier: string;
  material_cost: number;
  freight_cost: number;
  tax_cost: number;
  labor_cost: number;
  sell_price: number;
}

function normalizeLineItems(raw: any): JobLineItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item: any, idx: number) => ({
    id: String(item.id || `li-${idx}-${Date.now()}`),
    scope_item: String(item.scope_item ?? item.description ?? item.name ?? ''),
    section: String(item.section ?? item.category ?? ''),
    supplier: String(item.supplier ?? item.vendor ?? ''),
    material_cost: Number(item.material_cost ?? item.material ?? 0) || 0,
    freight_cost: Number(item.freight_cost ?? item.freight ?? 0) || 0,
    tax_cost: Number(item.tax_cost ?? item.tax ?? 0) || 0,
    labor_cost: Number(item.labor_cost ?? item.labor ?? 0) || 0,
    sell_price: Number(item.sell_price ?? item.total_price ?? item.amount ?? 0) || 0,
  }));
}

function fmtMoney(n: number): string {
  return `$${n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function EstimatorInterfacePage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [totalJobs, setTotalJobs] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [estimatorContact, setEstimatorContact] = useState<{
    email?: string | null;
    phone?: string | null;
  } | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const [form, setForm] = useState<Record<string, any>>({});
  const [lineItems, setLineItems] = useState<JobLineItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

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
    setSaveNotice(null);
    try {
      const res = await fetch(`/api/jobs/${id}`);
      const data = await res.json();
      if (res.ok && data.job) {
        setSelectedJob(data.job);
        setSelectedCustomer(data.customer || null);
        setEstimatorContact(data.estimatorContact || null);
        setForm({
          ...data.job,
          date_created_override: data.job.date_created_override
            ? String(data.job.date_created_override).slice(0, 10)
            : '',
        });
        setLineItems(normalizeLineItems(data.job.line_items));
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

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedId) return;
    setIsSaving(true);
    setSaveNotice(null);
    try {
      const totalsSell = lineItems.reduce((s, li) => s + (Number(li.sell_price) || 0), 0);
      const payload = {
        jobNameOverride: form.job_name_override || null,
        contractStatus: form.contract_status || null,
        jobDetailSheetUrl: form.job_detail_sheet_url || null,
        jobDetailSheetFilename: form.job_detail_sheet_filename || null,
        addressStreet: form.address_street || null,
        addressCity: form.address_city || null,
        addressState: form.address_state || null,
        addressZip: form.address_zip || null,
        estimatorNotes: form.estimator_notes || null,
        dateCreatedOverride: form.date_created_override || null,
        pocFirstName: form.poc_first_name || null,
        pocLastName: form.poc_last_name || null,
        clientEmail: form.client_email || null,
        pocTitle: form.poc_title || null,
        clientPhone: form.client_phone || null,
        pocMailingAddress: form.poc_mailing_address || null,
        lineItemsComplete: Boolean(form.line_items_complete),
        lineItems,
        quoteAmount: lineItems.length > 0 ? totalsSell : form.quote_amount ?? null,
        isBond: Boolean(form.is_bond),
        isCertified: Boolean(form.is_certified),
        isUnion: Boolean(form.is_union),
        ccipOcip: form.ccip_ocip || null,
        billToName: form.bill_to_name || null,
        taxStatus: form.tax_status || null,
        billingSystem: form.billing_system || null,
        carpenterHourlyRate:
          form.carpenter_hourly_rate !== '' && form.carpenter_hourly_rate != null
            ? Number(form.carpenter_hourly_rate)
            : null,
        laborHourlyRate:
          form.labor_hourly_rate !== '' && form.labor_hourly_rate != null
            ? Number(form.labor_hourly_rate)
            : null,
        customerJobNumber: form.customer_job_number || null,
      };

      const res = await fetch(`/api/jobs/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.job) {
        setSelectedJob(data.job);
        setForm({
          ...data.job,
          date_created_override: data.job.date_created_override
            ? String(data.job.date_created_override).slice(0, 10)
            : '',
        });
        setLineItems(normalizeLineItems(data.job.line_items));
        setSaveNotice('Saved job contract details.');
        setTimeout(() => setSaveNotice(null), 4000);
        fetchJobs();
      } else {
        setSaveNotice(`Error: ${data.error || 'Failed to save'}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDetailSheetUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setForm((prev) => ({
        ...prev,
        job_detail_sheet_url: result,
        job_detail_sheet_filename: file.name,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleAddLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      {
        id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        scope_item: '',
        section: '',
        supplier: '',
        material_cost: 0,
        freight_cost: 0,
        tax_cost: 0,
        labor_cost: 0,
        sell_price: 0,
      },
    ]);
  };

  const updateLineItem = (id: string, field: keyof JobLineItem, value: any) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const moveLineItem = (idx: number, dir: -1 | 1) => {
    setLineItems((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const deleteLineItem = (id: string) => {
    setLineItems((prev) => prev.filter((item) => item.id !== id));
  };

  const sums = useMemo(() => {
    let material = 0;
    let freight = 0;
    let tax = 0;
    let labor = 0;
    let sell = 0;
    for (const li of lineItems) {
      material += Number(li.material_cost) || 0;
      freight += Number(li.freight_cost) || 0;
      tax += Number(li.tax_cost) || 0;
      labor += Number(li.labor_cost) || 0;
      sell += Number(li.sell_price) || 0;
    }
    const totalCosts = material + freight + tax + labor;
    const totalProfit = sell - totalCosts;
    const profitPct = sell > 0 ? (totalProfit / sell) * 100 : null;
    return { material, freight, tax, labor, totalCosts, sell, totalProfit, profitPct };
  }, [lineItems]);

  const buildJobTitle = (j: any) => {
    if (!j) return '';
    const namePart = j.job_name_override || j.project_name || 'Untitled Job';
    const cityState = [j.address_city, j.address_state].filter(Boolean).join(', ');
    return [j.job_number, namePart, j.client_company, cityState].filter(Boolean).join(' - ');
  };

  return (
    <div className="-mx-4 -my-8 sm:-mx-6 lg:-mx-8 bg-white min-h-[calc(100vh-56px)] text-slate-900 flex flex-col lg:flex-row">
      {/* Left Jobs Sidebar */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-[calc(100vh-56px)]">
        <div className="px-4 py-3.5 border-b border-slate-200">
          <h1 className="text-sm font-bold text-slate-900">Jobs</h1>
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
                  className={`w-full text-left px-3 py-3 transition flex items-start gap-2.5 cursor-pointer ${
                    isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                    {j.job_detail_sheet_url && String(j.job_detail_sheet_url).startsWith('data:image') ? (
                      <img
                        src={j.job_detail_sheet_url}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-slate-300" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[11px] font-semibold text-slate-900 leading-snug line-clamp-2">
                      {buildJobTitle(j)}
                    </div>
                    <span className="inline-block px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-[10px] font-medium">
                      {badge}
                    </span>
                  </div>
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

      {/* Right Estimator Interface Pane */}
      <div className="flex-1 bg-white overflow-y-auto lg:max-h-[calc(100vh-56px)]">
        {saveNotice && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {saveNotice}
            </span>
            <button onClick={() => setSaveNotice(null)} className="text-emerald-700 hover:underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {!selectedJob || isLoadingDetail ? (
          <div className="p-16 text-center text-xs text-slate-400">
            {isLoadingDetail ? 'Loading job contract...' : 'Select a job on the left to open the Estimator Interface.'}
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex flex-col">
            {/* Top Job Title Bar */}
            <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {buildJobTitle(form)}
              </h2>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>

            <div className="p-6 max-w-6xl space-y-6 text-xs">
              {/* 1. Blue Card: Job Name Override & Contract Status */}
              <div className="rounded-xl bg-[#e6f3ff] p-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                      Job Name Override
                    </label>
                    <input
                      type="text"
                      value={form.job_name_override || ''}
                      onChange={(e) => setForm({ ...form, job_name_override: e.target.value })}
                      placeholder={form.project_name || ''}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                      Contract Status
                    </label>
                    <select
                      value={form.contract_status || 'Contract Received'}
                      onChange={(e) => setForm({ ...form, contract_status: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="Contract Received">Contract Received</option>
                      <option value="Pending Contract">Pending Contract</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Complete">Complete</option>
                      <option value="On Hold">On Hold</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 2. Gray Card: Estimator, Customer, Job Detail Sheet + Address */}
              <div className="rounded-xl bg-[#f3f5f8] p-5 space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                  {/* Estimator Card */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                      Estimator
                    </label>
                    <div className="rounded-lg bg-white border border-slate-200/80 p-3 space-y-2">
                      <div className="font-semibold text-slate-900 text-sm">
                        {form.estimator_name || 'Unassigned'}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <div className="text-slate-400 text-[10px]">Email</div>
                          <div className="text-slate-700 truncate">
                            {estimatorContact?.email || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[10px]">Cell</div>
                          <div className="text-slate-700 truncate">
                            {estimatorContact?.phone || '—'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Customer Card */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                      Customer
                    </label>
                    <div className="rounded-lg bg-white border border-slate-200/80 p-3 space-y-2">
                      <div className="font-semibold text-slate-900 text-sm">
                        {selectedCustomer?.name || form.client_company || 'Unlinked'}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div>
                          <div className="text-slate-400 text-[10px]">Type</div>
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {selectedCustomer?.customer_type || 'Contractor'}
                          </span>
                        </div>
                        <div>
                          <div className="text-slate-400 text-[10px]">Standing</div>
                          <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-slate-800 text-white text-[10px] font-semibold">
                            {selectedCustomer?.standing || 'No History'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Job Detail Sheet */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Job Detail Sheet
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Attach file</span>
                      <input
                        type="file"
                        accept="image/*,.pdf"
                        onChange={handleDetailSheetUpload}
                        className="hidden"
                      />
                    </label>
                    {form.job_detail_sheet_url && (
                      <div className="rounded-lg bg-white border border-slate-200 p-2 space-y-1.5">
                        {String(form.job_detail_sheet_url).startsWith('data:image') && (
                          <img
                            src={form.job_detail_sheet_url}
                            alt={form.job_detail_sheet_filename || 'Job Detail Sheet'}
                            className="w-full h-28 object-contain rounded bg-slate-50"
                          />
                        )}
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span className="truncate">{form.job_detail_sheet_filename || 'Attached file'}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                job_detail_sheet_url: null,
                                job_detail_sheet_filename: null,
                              })
                            }
                            className="text-rose-600 hover:underline ml-2 shrink-0 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Job Address 2x2 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Job Address - Street
                    </label>
                    <input
                      type="text"
                      value={form.address_street || ''}
                      onChange={(e) => setForm({ ...form, address_street: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Job Address - City
                    </label>
                    <input
                      type="text"
                      value={form.address_city || ''}
                      onChange={(e) => setForm({ ...form, address_city: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Job Address - State
                    </label>
                    <input
                      type="text"
                      value={form.address_state || ''}
                      onChange={(e) => setForm({ ...form, address_state: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Job Address - ZIP
                    </label>
                    <input
                      type="text"
                      value={form.address_zip || ''}
                      onChange={(e) => setForm({ ...form, address_zip: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Estimator Notes & Date Created Override */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
                <div className="lg:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                    Estimator Notes
                  </label>
                  <textarea
                    rows={3}
                    value={form.estimator_notes || ''}
                    onChange={(e) => setForm({ ...form, estimator_notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                    Date Created Override
                  </label>
                  <input
                    type="date"
                    value={form.date_created_override || ''}
                    onChange={(e) => setForm({ ...form, date_created_override: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Edit here only if you need to change month/year assigned
                  </p>
                </div>
              </div>

              {/* 4. Contact Information */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <h3 className="text-xl font-bold text-slate-900">Contact Information</h3>
                <div className="rounded-xl bg-[#f3f5f8] p-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Job POC First Name
                      </label>
                      <input
                        type="text"
                        value={form.poc_first_name || ''}
                        onChange={(e) => setForm({ ...form, poc_first_name: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Job POC Last Name
                      </label>
                      <input
                        type="text"
                        value={form.poc_last_name || ''}
                        onChange={(e) => setForm({ ...form, poc_last_name: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Job POC Email
                      </label>
                      <input
                        type="email"
                        value={form.client_email || ''}
                        onChange={(e) => setForm({ ...form, client_email: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Job POC Title
                      </label>
                      <input
                        type="text"
                        value={form.poc_title || ''}
                        onChange={(e) => setForm({ ...form, poc_title: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Job POC Phone
                      </label>
                      <input
                        type="text"
                        value={form.client_phone || ''}
                        onChange={(e) => setForm({ ...form, client_phone: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Job POC Mailing Address
                      </label>
                      <textarea
                        rows={2}
                        value={form.poc_mailing_address || ''}
                        onChange={(e) => setForm({ ...form, poc_mailing_address: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 5. Add Line Item Blue Banner + Line Items Table */}
              <div className="border-t border-slate-200 pt-5 space-y-4">
                <div className="rounded-xl bg-[#e6f3ff] p-5 grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
                  <div className="space-y-2.5">
                    <h3 className="text-xl font-bold text-slate-900">Add Line Item</h3>
                    <button
                      type="button"
                      onClick={handleAddLineItem}
                      className="w-full sm:w-72 px-4 py-2.5 rounded-lg bg-[#1b73e8] hover:bg-[#155ec0] text-white text-xs font-bold cursor-pointer"
                    >
                      Add a Line Item
                    </button>
                  </div>
                  <div className="space-y-3">
                    <p className="text-[11px] text-slate-700 leading-relaxed">
                      Click on the &ldquo;Add Line Item&rdquo; button to add line items below, inputting the same information you would put on the green sheet.
                    </p>
                    <label className="flex items-center gap-3 cursor-pointer select-none">
                      <span className="text-sm font-bold text-slate-900">
                        Are Line Items Complete? Check Here!
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(form.line_items_complete)}
                        onChange={(e) =>
                          setForm({ ...form, line_items_complete: e.target.checked })
                        }
                        className="w-5 h-5 rounded border-slate-300 text-blue-600"
                      />
                    </label>
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="px-2 py-2 w-8">#</th>
                        <th className="px-2 py-2 min-w-[90px]">Job #</th>
                        <th className="px-2 py-2 min-w-[140px]">Scope Item</th>
                        <th className="px-2 py-2 min-w-[110px]">Section</th>
                        <th className="px-2 py-2 min-w-[120px]">Supplier</th>
                        <th className="px-2 py-2 w-24">Material $</th>
                        <th className="px-2 py-2 w-24">Freight $</th>
                        <th className="px-2 py-2 w-24">Tax $</th>
                        <th className="px-2 py-2 w-24">Labor $</th>
                        <th className="px-2 py-2 w-24 text-right">Total Costs</th>
                        <th className="px-2 py-2 w-24">Sell Price $</th>
                        <th className="px-2 py-2 w-24 text-right">Profit $</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lineItems.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="px-3 py-5 text-center text-slate-400">
                            No line items yet. Click &ldquo;Add a Line Item&rdquo; above to add one.
                          </td>
                        </tr>
                      ) : (
                        lineItems.map((li, idx) => {
                          const rowCost =
                            (Number(li.material_cost) || 0) +
                            (Number(li.freight_cost) || 0) +
                            (Number(li.tax_cost) || 0) +
                            (Number(li.labor_cost) || 0);
                          const rowProfit = (Number(li.sell_price) || 0) - rowCost;
                          return (
                            <tr key={li.id} className="hover:bg-slate-50/70">
                              <td className="px-2 py-1.5 text-slate-400">{idx + 1}</td>
                              <td className="px-2 py-1.5 font-mono text-slate-700">
                                {form.job_number || '—'}
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="text"
                                  value={li.scope_item}
                                  onChange={(e) =>
                                    updateLineItem(li.id, 'scope_item', e.target.value)
                                  }
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white"
                                />
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="text"
                                  value={li.section}
                                  onChange={(e) =>
                                    updateLineItem(li.id, 'section', e.target.value)
                                  }
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white"
                                />
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="text"
                                  value={li.supplier}
                                  onChange={(e) =>
                                    updateLineItem(li.id, 'supplier', e.target.value)
                                  }
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white"
                                />
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={li.material_cost}
                                  onChange={(e) =>
                                    updateLineItem(li.id, 'material_cost', Number(e.target.value) || 0)
                                  }
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white text-right font-mono"
                                />
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={li.freight_cost}
                                  onChange={(e) =>
                                    updateLineItem(li.id, 'freight_cost', Number(e.target.value) || 0)
                                  }
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white text-right font-mono"
                                />
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={li.tax_cost}
                                  onChange={(e) =>
                                    updateLineItem(li.id, 'tax_cost', Number(e.target.value) || 0)
                                  }
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white text-right font-mono"
                                />
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={li.labor_cost}
                                  onChange={(e) =>
                                    updateLineItem(li.id, 'labor_cost', Number(e.target.value) || 0)
                                  }
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white text-right font-mono"
                                />
                              </td>
                              <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-800">
                                {fmtMoney(rowCost)}
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={li.sell_price}
                                  onChange={(e) =>
                                    updateLineItem(li.id, 'sell_price', Number(e.target.value) || 0)
                                  }
                                  className="w-full px-1.5 py-1 rounded border border-slate-200 bg-white text-right font-mono"
                                />
                              </td>
                              <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-800">
                                {fmtMoney(rowProfit)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 border-t border-slate-200 text-[11px] font-semibold text-slate-600">
                        <td colSpan={5} className="px-2 py-2">
                          {lineItems.length} item{lineItems.length === 1 ? '' : 's'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.material)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.freight)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.tax)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.labor)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.totalCosts)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.sell)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.totalProfit)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Contract Totals Gray Card */}
                <div className="rounded-xl bg-[#f3f5f8] p-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600">Contract Total Costs</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono">
                      {fmtMoney(sums.totalCosts)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600">Contract Sell Price</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono">
                      {fmtMoney(sums.sell)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600">Contract Total Profit</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono">
                      {sums.sell > 0 || sums.totalCosts > 0 ? fmtMoney(sums.totalProfit) : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600">Contract Total Profit %</div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5 font-mono">
                      {sums.profitPct !== null ? `${sums.profitPct.toFixed(1)}%` : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* 6. Delete or Reorder Line Items Here */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900">
                  Delete or Reorder Line Items Here
                </h3>
                <div className="text-[11px] font-semibold text-slate-500">Line Items</div>
                <div className="space-y-2">
                  {lineItems.map((li, idx) => (
                    <div
                      key={li.id}
                      className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-slate-900">
                          {form.job_number || 'Job'} - {li.scope_item || 'Untitled Scope Item'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {li.section || 'No section'}
                          {li.supplier ? ` • ${li.supplier}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveLineItem(idx, -1)}
                          className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === lineItems.length - 1}
                          onClick={() => moveLineItem(idx, 1)}
                          className="p-1 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteLineItem(li.id)}
                          className="p-1 rounded border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                          title="Delete item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleAddLineItem}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add item</span>
                </button>
              </div>

              {/* 7. Billing Details */}
              <div className="border-t border-slate-200 pt-5 space-y-4">
                <h3 className="text-xl font-bold text-slate-900">Billing Details</h3>

                {/* Checkboxes Row */}
                <div className="rounded-xl bg-[#f3f5f8] p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="flex flex-col gap-1.5 cursor-pointer select-none">
                    <span className="text-[11px] font-semibold text-slate-700">Bond</span>
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_bond)}
                      onChange={(e) => setForm({ ...form, is_bond: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 cursor-pointer select-none">
                    <span className="text-[11px] font-semibold text-slate-700">Certified Payroll</span>
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_certified)}
                      onChange={(e) => setForm({ ...form, is_certified: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 cursor-pointer select-none">
                    <span className="text-[11px] font-semibold text-slate-700">Union</span>
                    <input
                      type="checkbox"
                      checked={Boolean(form.is_union)}
                      onChange={(e) => setForm({ ...form, is_union: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600"
                    />
                  </label>
                </div>

                {/* CCIP/OCIP & Bill to Name */}
                <div className="rounded-xl bg-[#f3f5f8] p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      CCIP/OCIP
                    </label>
                    <select
                      value={form.ccip_ocip || ''}
                      onChange={(e) => setForm({ ...form, ccip_ocip: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    >
                      <option value="">Select...</option>
                      <option value="None">None</option>
                      <option value="CCIP">CCIP</option>
                      <option value="OCIP">OCIP</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Bill to Name
                    </label>
                    <input
                      type="text"
                      value={form.bill_to_name || ''}
                      onChange={(e) => setForm({ ...form, bill_to_name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    />
                  </div>
                </div>

                {/* Tax, Billing System, Rates, Customer Job Number */}
                <div className="rounded-xl bg-[#f3f5f8] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Tax
                    </label>
                    <select
                      value={form.tax_status || ''}
                      onChange={(e) => setForm({ ...form, tax_status: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    >
                      <option value="">Select...</option>
                      <option value="Taxable">Taxable</option>
                      <option value="Tax Exempt">Tax Exempt</option>
                      <option value="Resale Certificate">Resale Certificate</option>
                      <option value="Out of State">Out of State</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Billing System
                    </label>
                    <select
                      value={form.billing_system || ''}
                      onChange={(e) => setForm({ ...form, billing_system: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    >
                      <option value="">Select...</option>
                      <option value="Email">Email</option>
                      <option value="Textura">Textura</option>
                      <option value="Procore">Procore</option>
                      <option value="GCPay">GCPay</option>
                      <option value="Oracle Textura">Oracle Textura</option>
                      <option value="Portal">Portal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Carpenter Hourly Rate
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.carpenter_hourly_rate ?? ''}
                      onChange={(e) =>
                        setForm({ ...form, carpenter_hourly_rate: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Labor Hourly Rate
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.labor_hourly_rate ?? ''}
                      onChange={(e) => setForm({ ...form, labor_hourly_rate: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Customer Job Number
                    </label>
                    <input
                      type="text"
                      value={form.customer_job_number || ''}
                      onChange={(e) =>
                        setForm({ ...form, customer_job_number: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
