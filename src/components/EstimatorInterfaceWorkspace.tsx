'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  Paperclip,
  Save,
  Plus,
  Trash2,
  GripVertical,
  Star,
  CheckCircle2,
  Image as ImageIcon,
  AlertTriangle,
} from 'lucide-react';
import { groupItemsBySection } from '@/lib/pricing/quote-sections';
import AirtableBlueHeader from '@/components/forms/AirtableBlueHeader';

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

interface AttachedContact {
  id: string;
  name: string;
  title: string;
  email: string;
  phone: string;
  notes: string;
  is_primary: boolean;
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

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function extractScopeItemsFromQuoteCart(cart: any, fallbackSovItems: any[] = []): JobLineItem[] {
  if (cart && Array.isArray(cart.items) && cart.items.length > 0) {
    const grouped = groupItemsBySection(
      cart.items,
      Array.isArray(cart.sections) ? cart.sections : [],
      Number(cart.markup_percent) || 0
    );
    const out: JobLineItem[] = [];
    for (const g of grouped) {
      const suppliers = Array.from(
        new Set(
          (g.items || [])
            .map((it: any) => String(it?.manufacturer || '').trim())
            .filter(Boolean)
        )
      ).join(', ');
      const matCost = round2(g.totals.materialCost);
      const freightCost = round2(g.totals.freight);
      const taxRate = (Number(g.config.taxPercent) || 0) / 100;
      const taxCost = round2((matCost + freightCost) * taxRate);
      const laborCost = round2(g.config.installCost);

      if (g.config.pricingMode === 'furnish_and_install') {
        out.push({
          id: `scope-${g.config.id}-fi-${Date.now()}-${out.length}`,
          scope_item: `Furnish and Install — ${g.sectionName}`,
          section: g.sectionName,
          supplier: suppliers,
          material_cost: matCost,
          freight_cost: freightCost,
          tax_cost: taxCost,
          labor_cost: laborCost,
          sell_price: round2(g.totals.furnishSell + g.totals.installSell),
        });
      } else {
        out.push({
          id: `scope-${g.config.id}-fo-${Date.now()}-${out.length}`,
          scope_item: `Furnish Only — ${g.sectionName}`,
          section: g.sectionName,
          supplier: suppliers,
          material_cost: matCost,
          freight_cost: freightCost,
          tax_cost: taxCost,
          labor_cost: 0,
          sell_price: round2(g.totals.furnishSell),
        });
        if (g.totals.installSell > 0 || laborCost > 0) {
          out.push({
            id: `scope-${g.config.id}-in-${Date.now()}-${out.length}`,
            scope_item: `Installation — ${g.sectionName}`,
            section: g.sectionName,
            supplier: '',
            material_cost: 0,
            freight_cost: 0,
            tax_cost: 0,
            labor_cost: laborCost,
            sell_price: round2(g.totals.installSell),
          });
        }
      }

      for (const addon of g.config.addons || []) {
        const label = String(addon?.label || '').trim();
        const amount = round2(Number(addon?.amount) || 0);
        if (!label && amount === 0) continue;
        out.push({
          id: `scope-${g.config.id}-addon-${addon.id || out.length}-${Date.now()}`,
          scope_item: `${g.sectionName} — ${label || 'Add-On'}`,
          section: g.sectionName,
          supplier: '',
          material_cost: 0,
          freight_cost: 0,
          tax_cost: 0,
          labor_cost: 0,
          sell_price: amount,
        });
      }
    }
    if (out.length > 0) return out;
  }

  // Fallback to existing Billing SOV contract items if present
  const contractSov = (fallbackSovItems || []).filter((s: any) => s.source !== 'change_order');
  if (contractSov.length > 0) {
    return contractSov.map((s: any, idx: number) => ({
      id: `sov-${s.id || idx}-${Date.now()}`,
      scope_item: String(s.description || `Scope ${idx + 1}`),
      section: String(s.item_number || ''),
      supplier: '',
      material_cost: 0,
      freight_cost: 0,
      tax_cost: 0,
      labor_cost: 0,
      sell_price: round2(Number(s.scheduled_value) || 0),
    }));
  }

  return [];
}

function normalizeContacts(raw: any): AttachedContact[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((c: any, idx: number) => ({
    id: String(c.id || `cnt-${idx}-${Date.now()}`),
    name: String(c.name ?? c.full_name ?? ''),
    title: String(c.title ?? c.role ?? ''),
    email: String(c.email ?? ''),
    phone: String(c.phone ?? ''),
    notes: String(c.notes ?? ''),
    is_primary: Boolean(c.is_primary),
  }));
}

function fmtMoney(n: number): string {
  return `$${n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function EstimatorInterfaceWorkspace({
  mode = 'estimator',
}: {
  mode?: 'estimator' | 'jaci';
}) {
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
  const [customerContacts, setCustomerContacts] = useState<any[]>([]);
  const [quoteCarts, setQuoteCarts] = useState<any[]>([]);
  const [sovItems, setSovItems] = useState<any[]>([]);
  const [estimatorContact, setEstimatorContact] = useState<{
    email?: string | null;
    phone?: string | null;
  } | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const [form, setForm] = useState<Record<string, any>>({});
  const [lineItems, setLineItems] = useState<JobLineItem[]>([]);
  const [attachedContacts, setAttachedContacts] = useState<AttachedContact[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Add Contact row state
  const [newContactName, setNewContactName] = useState('');
  const [newContactTitle, setNewContactTitle] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactNotes, setNewContactNotes] = useState('');

  // Drag-and-drop state for Scope Line Items
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Delete Scope Item confirmation modal state
  const [pendingDeleteItem, setPendingDeleteItem] = useState<JobLineItem | null>(null);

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
        setCustomerContacts(Array.isArray(data.customerContacts) ? data.customerContacts : []);
        setQuoteCarts(Array.isArray(data.quoteCarts) ? data.quoteCarts : []);
        setSovItems(Array.isArray(data.sovItems) ? data.sovItems : []);
        setEstimatorContact(data.estimatorContact || null);
        setForm({
          ...data.job,
          date_created_override: data.job.date_created_override
            ? String(data.job.date_created_override).slice(0, 10)
            : '',
        });
        const existingItems = normalizeLineItems(data.job.scope_items);
        if (existingItems.length > 0) {
          setLineItems(existingItems);
        } else {
          setLineItems(
            extractScopeItemsFromQuoteCart(
              Array.isArray(data.quoteCarts) ? data.quoteCarts[0] : null,
              Array.isArray(data.sovItems) ? data.sovItems : []
            )
          );
        }
        setAttachedContacts(normalizeContacts(data.job.contacts));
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
        projectName: form.project_name || null,
        contractStatus: form.contract_status || null,
        jobDetailSheetUrl: form.job_detail_sheet_url || null,
        jobDetailSheetFilename: form.job_detail_sheet_filename || null,
        addressStreet: form.address_street || null,
        addressCity: form.address_city || null,
        addressState: form.address_state || null,
        addressZip: form.address_zip || null,
        estimatorNotes: form.estimator_notes || null,
        dateCreatedOverride: form.date_created_override || null,
        contacts: attachedContacts,
        lineItemsComplete: Boolean(form.line_items_complete),
        scopeItems: lineItems,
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
        completedRetainagePercent:
          form.completed_retainage_percent !== '' && form.completed_retainage_percent != null
            ? Number(form.completed_retainage_percent)
            : null,
        depositRequired: form.deposit_required || null,
        holdTerms: form.hold_terms || null,
        jaciContractAmount:
          form.jaci_contract_amount !== '' && form.jaci_contract_amount != null
            ? Number(form.jaci_contract_amount)
            : null,
        billingAddress: form.billing_address || null,
        billingCity: form.billing_city || null,
        billingState: form.billing_state || null,
        billingZip: form.billing_zip || null,
        billingEmail: form.billing_email || null,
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
        setLineItems(normalizeLineItems(data.job.scope_items));
        setAttachedContacts(normalizeContacts(data.job.contacts));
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

  const handleAddScopeItem = () => {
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

  const handleImportQuoteScope = () => {
    const extracted = extractScopeItemsFromQuoteCart(quoteCarts[0] || null, sovItems);
    if (extracted.length > 0) {
      setLineItems(extracted);
    }
  };

  const updateLineItem = (id: string, field: keyof JobLineItem, value: any) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleDropRow = (dropIdx: number) => {
    if (dragIndex === null || dragIndex === dropIdx) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    setLineItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(dropIdx, 0, moved);
      return next;
    });
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const confirmDeleteScopeItem = () => {
    if (!pendingDeleteItem) return;
    setLineItems((prev) => prev.filter((item) => item.id !== pendingDeleteItem.id));
    setPendingDeleteItem(null);
  };

  const handleAddAttachedContact = () => {
    if (!newContactName.trim() && !newContactEmail.trim() && !newContactPhone.trim()) return;
    setAttachedContacts((prev) => [
      ...prev,
      {
        id: `cnt-${Date.now()}`,
        name: newContactName.trim(),
        title: newContactTitle.trim(),
        email: newContactEmail.trim(),
        phone: newContactPhone.trim(),
        notes: newContactNotes.trim(),
        is_primary: prev.length === 0,
      },
    ]);
    setNewContactName('');
    setNewContactTitle('');
    setNewContactEmail('');
    setNewContactPhone('');
    setNewContactNotes('');
  };

  const handleAttachFromCustomer = (ccId: string) => {
    const cc = customerContacts.find((c) => c.id === ccId);
    if (!cc) return;
    const name = cc.full_name || [cc.first_name, cc.last_name].filter(Boolean).join(' ') || '';
    if (
      attachedContacts.some(
        (ac) =>
          (cc.email && ac.email.toLowerCase() === cc.email.toLowerCase()) ||
          (name && ac.name.toLowerCase() === name.toLowerCase())
      )
    ) {
      return;
    }
    setAttachedContacts((prev) => [
      ...prev,
      {
        id: `cnt-${Date.now()}`,
        name,
        title: cc.role || '',
        email: cc.email || '',
        phone: cc.phone || '',
        notes: cc.notes || '',
        is_primary: prev.length === 0 || Boolean(cc.is_primary),
      },
    ]);
  };

  const updateAttachedContact = (
    id: string,
    field: keyof AttachedContact,
    value: any
  ) => {
    setAttachedContacts((prev) =>
      prev.map((c) => {
        if (field === 'is_primary' && value === true) {
          return { ...c, is_primary: c.id === id };
        }
        return c.id === id ? { ...c, [field]: value } : c;
      })
    );
  };

  const removeAttachedContact = (id: string) => {
    setAttachedContacts((prev) => prev.filter((c) => c.id !== id));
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
    const namePart = j.project_name || 'Untitled Job';
    const cityState = [j.address_city, j.address_state].filter(Boolean).join(', ');
    return [j.job_number, namePart, j.client_company, cityState].filter(Boolean).join(' - ');
  };

  return (
    <div className="bg-white min-h-screen text-slate-900 flex flex-col lg:flex-row">
      <AirtableBlueHeader title="Jobs" />

      {/* Left Jobs Sidebar */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-screen">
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
      <div className="flex-1 bg-white overflow-y-auto lg:max-h-screen">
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
              {/* 1. Blue Card: Job Name & Contract Status */}
              <div className="rounded-xl bg-[#e6f3ff] p-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                      Job Name
                    </label>
                    <input
                      type="text"
                      value={form.project_name || ''}
                      onChange={(e) => setForm({ ...form, project_name: e.target.value })}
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

              {/* 4. Attached Contacts Table */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xl font-bold text-slate-900">
                    Attached Contacts ({attachedContacts.length})
                  </h3>
                  {customerContacts.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) handleAttachFromCustomer(e.target.value);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                    >
                      <option value="">+ Attach from Customer Contacts...</option>
                      {customerContacts.map((cc) => {
                        const label =
                          cc.full_name ||
                          [cc.first_name, cc.last_name].filter(Boolean).join(' ') ||
                          cc.email;
                        return (
                          <option key={cc.id} value={cc.id}>
                            {label} {cc.role ? `(${cc.role})` : ''}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Title / Role</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">Phone</th>
                        <th className="px-3 py-2">Notes</th>
                        <th className="px-3 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {attachedContacts.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-4 text-center text-slate-400">
                            No contacts attached to this job yet.
                          </td>
                        </tr>
                      ) : (
                        attachedContacts.map((c) => (
                          <tr key={c.id} className="hover:bg-slate-50/70">
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={c.name}
                                onChange={(e) => updateAttachedContact(c.id, 'name', e.target.value)}
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs font-semibold"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={c.title}
                                onChange={(e) => updateAttachedContact(c.id, 'title', e.target.value)}
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="email"
                                value={c.email}
                                onChange={(e) => updateAttachedContact(c.id, 'email', e.target.value)}
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs text-blue-600"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={c.phone}
                                onChange={(e) => updateAttachedContact(c.id, 'phone', e.target.value)}
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={c.notes}
                                onChange={(e) => updateAttachedContact(c.id, 'notes', e.target.value)}
                                placeholder="e.g. Billing, Site Super..."
                                className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => updateAttachedContact(c.id, 'is_primary', !c.is_primary)}
                                className={`px-2 py-1 rounded text-[10px] font-bold mr-1 cursor-pointer ${
                                  c.is_primary
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-100 text-slate-500 hover:text-slate-800'
                                }`}
                                title="Set Primary Contact"
                              >
                                <Star className="w-3 h-3 inline mr-0.5" />
                                {c.is_primary ? 'Primary' : 'Set Primary'}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeAttachedContact(c.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Remove contact"
                              >
                                <Trash2 className="w-3.5 h-3.5 inline" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Inline Add Contact Row */}
                <div className="rounded-lg bg-[#f3f5f8] p-3 grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                  <input
                    type="text"
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    placeholder="Contact Name"
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={newContactTitle}
                    onChange={(e) => setNewContactTitle(e.target.value)}
                    placeholder="Title / Role"
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs"
                  />
                  <input
                    type="email"
                    value={newContactEmail}
                    onChange={(e) => setNewContactEmail(e.target.value)}
                    placeholder="Email"
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={newContactPhone}
                    onChange={(e) => setNewContactPhone(e.target.value)}
                    placeholder="Phone"
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={newContactNotes}
                    onChange={(e) => setNewContactNotes(e.target.value)}
                    placeholder="Notes"
                    className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddAttachedContact}
                    className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    + Add Contact
                  </button>
                </div>
              </div>

              {/* 5. Scope Line Items (Quote Scope) with Drag & Drop + Delete Confirmation */}
              <div className="border-t border-slate-200 pt-5 space-y-4">
                <div className="rounded-xl bg-[#e6f3ff] p-5 grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
                  <div className="space-y-2.5">
                    <h3 className="text-xl font-bold text-slate-900">Scope Line Items</h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAddScopeItem}
                        className="px-4 py-2.5 rounded-lg bg-[#1b73e8] hover:bg-[#155ec0] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Scope Item</span>
                      </button>
                      {(quoteCarts.length > 0 || sovItems.length > 0) && (
                        <button
                          type="button"
                          onClick={handleImportQuoteScope}
                          className="px-3.5 py-2.5 rounded-lg bg-white hover:bg-slate-50 text-[#1b73e8] border border-blue-200 text-xs font-bold cursor-pointer"
                        >
                          Pull Scope from Quote / SOV
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-3">
                    <p className="text-[11px] text-slate-700 leading-relaxed">
                      Original quote scopes (e.g. Toilet Partitions, Accessories, Fire Extinguishers). Drag rows by the grip handle to reorder.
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

                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="px-2 py-2 w-8"></th>
                        <th className="px-2 py-2 min-w-[90px]">Job #</th>
                        <th className="px-2 py-2 min-w-[150px]">Scope Item</th>
                        <th className="px-2 py-2 min-w-[110px]">Section</th>
                        <th className="px-2 py-2 min-w-[120px]">Supplier</th>
                        <th className="px-2 py-2 w-24">Material $</th>
                        <th className="px-2 py-2 w-24">Freight $</th>
                        <th className="px-2 py-2 w-24">Tax $</th>
                        <th className="px-2 py-2 w-24">Labor $</th>
                        <th className="px-2 py-2 w-24 text-right">Total Costs</th>
                        <th className="px-2 py-2 w-28">Scheduled Value $</th>
                        <th className="px-2 py-2 w-24 text-right">Profit $</th>
                        <th className="px-2 py-2 w-10 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lineItems.length === 0 ? (
                        <tr>
                          <td colSpan={13} className="px-3 py-5 text-center text-slate-400">
                            No scope items yet. Click &ldquo;Add Scope Item&rdquo; above to add one.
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
                          const isDragTarget = dragOverIndex === idx && dragIndex !== idx;
                          return (
                            <tr
                              key={li.id}
                              draggable
                              onDragStart={() => setDragIndex(idx)}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDragOverIndex(idx);
                              }}
                              onDrop={() => handleDropRow(idx)}
                              onDragEnd={() => {
                                setDragIndex(null);
                                setDragOverIndex(null);
                              }}
                              className={`transition-colors ${
                                isDragTarget
                                  ? 'bg-blue-50 border-t-2 border-t-blue-500'
                                  : 'hover:bg-slate-50/70'
                              }`}
                            >
                              <td
                                className="px-2 py-1.5 text-slate-400 cursor-grab active:cursor-grabbing"
                                title="Drag to reorder"
                              >
                                <GripVertical className="w-4 h-4" />
                              </td>
                              <td className="px-2 py-1.5 font-mono text-slate-700">
                                {form.job_number || '—'}
                              </td>
                              <td className="px-1.5 py-1">
                                <input
                                  type="text"
                                  value={li.scope_item}
                                  placeholder="e.g. Toilet Partitions"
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
                                  placeholder="e.g. Div 10"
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
                              <td className="px-2 py-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteItem(li)}
                                  className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Delete scope item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 border-t border-slate-200 text-[11px] font-semibold text-slate-600">
                        <td colSpan={5} className="px-2 py-2">
                          {lineItems.length} scope item{lineItems.length === 1 ? '' : 's'}
                        </td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.material)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.freight)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.tax)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.labor)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.totalCosts)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.sell)}</td>
                        <td className="px-2 py-2 text-right font-mono">Sum {fmtMoney(sums.totalProfit)}</td>
                        <td />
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

              {/* 6. Billing Details */}
              {mode === 'jaci' ? (
                <div className="border-t border-slate-200 pt-5 space-y-4">
                  <div className="rounded-xl bg-[#e6f3ff] px-5 py-3.5">
                    <h3 className="text-xl font-bold text-slate-900">Billing Details</h3>
                  </div>

                  {/* Row 1: Bond, Certified Payroll, Union, Contract Number / Customer Job Number */}
                  <div className="rounded-xl bg-[#f3f5f8] p-4 grid grid-cols-1 sm:grid-cols-6 gap-4 items-center">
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
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Contract Number / Customer Job Number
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

                  {/* Row 2: CCIP/OCIP, Tax, Deposit Required (Per Job), Hold Terms, Billing System */}
                  <div className="rounded-xl bg-[#f3f5f8] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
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
                        Deposit Required (Per Job)
                      </label>
                      <select
                        value={form.deposit_required || ''}
                        onChange={(e) => setForm({ ...form, deposit_required: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      >
                        <option value="">Select...</option>
                        <option value="None">None</option>
                        <option value="50% Upfront and Balance on Completion">
                          50% Upfront and Balance on Completion
                        </option>
                        <option value="25% Upfront">25% Upfront</option>
                        <option value="100% Upfront">100% Upfront</option>
                        <option value="Net 30">Net 30</option>
                        <option value="COD">COD</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Hold Terms
                      </label>
                      <textarea
                        rows={2}
                        value={form.hold_terms || ''}
                        onChange={(e) => setForm({ ...form, hold_terms: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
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
                  </div>

                  {/* Row 3: Carpenter Rate, Labor Rate, Contract Amount (Jaci's Use Only), % Retainage */}
                  <div className="rounded-xl bg-[#f3f5f8] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                        Contract Amount (for Jaci&apos;s Use Only)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={form.jaci_contract_amount ?? ''}
                        onChange={(e) =>
                          setForm({ ...form, jaci_contract_amount: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        % Retainage
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={form.completed_retainage_percent ?? 10}
                        onChange={(e) =>
                          setForm({ ...form, completed_retainage_percent: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Row 4: Bill to Name, Billing Address, Billing City, Billing State, Billing Zip, Billing Email */}
                  <div className="rounded-xl bg-[#f3f5f8] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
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
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Billing Address
                      </label>
                      <input
                        type="text"
                        value={form.billing_address || ''}
                        onChange={(e) => setForm({ ...form, billing_address: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Billing City
                      </label>
                      <input
                        type="text"
                        value={form.billing_city || ''}
                        onChange={(e) => setForm({ ...form, billing_city: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Billing State
                      </label>
                      <input
                        type="text"
                        value={form.billing_state || ''}
                        onChange={(e) => setForm({ ...form, billing_state: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Billing Zip
                      </label>
                      <input
                        type="text"
                        value={form.billing_zip || ''}
                        onChange={(e) => setForm({ ...form, billing_zip: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-1">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Billing Email
                      </label>
                      <input
                        type="email"
                        value={form.billing_email || ''}
                        onChange={(e) => setForm({ ...form, billing_email: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="border-t border-slate-200 pt-5 space-y-4">
                  <h3 className="text-xl font-bold text-slate-900">Billing Details</h3>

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
              )}
            </div>
          </form>
        )}
      </div>

      {/* Delete Scope Item Confirmation Modal */}
      {pendingDeleteItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-rose-100 text-rose-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Delete Scope Item?</h3>
                <p className="text-slate-600 mt-1">
                  Are you sure you want to delete{' '}
                  <strong>{pendingDeleteItem.scope_item || 'this scope item'}</strong>?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteItem(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteScopeItem}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
