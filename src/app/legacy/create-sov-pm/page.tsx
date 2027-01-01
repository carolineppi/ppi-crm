'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  X,
  Save,
  Trash2,
  Plus,
  CheckCircle2,
  Loader2,
  ArrowUp,
  ArrowDown,
  Filter,
} from 'lucide-react';
import AirtableBlueHeader from '@/components/forms/AirtableBlueHeader';
import { LegacyFileUploadField } from '@/components/forms/LegacyFormPrimitives';
import { FormAttachment } from '@/lib/forms/fieldForms';
import { parseSovMeta } from '@/lib/accounting/sovMeta';

function fmtMoney(n: number | null | undefined): string {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface SovLineDraft {
  id: string;
  description: string;
  type: 'Line Item' | 'CO';
  scheduledValue: number;
  workFromPrevious: number;
  workThisPeriod: number;
  materialsStored: number;
  retainagePercent: number;
}

function normalizeLines(raw: any[], defaultRetPct: number): SovLineDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((it: any, idx: number) => ({
    id: String(it.id || `line-${idx}`),
    description: String(it.description || it.overrideName || it.name || `Item ${idx + 1}`),
    type: it.type === 'CO' || it.source === 'co' || it.source === 'change_order' ? 'CO' : 'Line Item',
    scheduledValue: Number(it.scheduledValue) || 0,
    workFromPrevious: Number(it.workFromPrevious ?? it.fromPreviousApplication) || 0,
    workThisPeriod: Number(it.workThisPeriod ?? it.thisPeriod) || 0,
    materialsStored: Number(it.materialsStored ?? it.materialPresentlyStored) || 0,
    retainagePercent:
      it.retainagePercent !== undefined && it.retainagePercent !== null
        ? Number(it.retainagePercent)
        : defaultRetPct,
  }));
}

export default function LegacyCreateSovPmPage() {
  const [sovs, setSovs] = useState<any[]>([]);
  const [pmOptions, setPmOptions] = useState<string[]>([]);
  const [pmFilter, setPmFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Editable state
  const [applicationNumber, setApplicationNumber] = useState('1');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [periodFrom, setPeriodFrom] = useState('');
  const [periodTo, setPeriodTo] = useState('');
  const [finalBill, setFinalBill] = useState(false);
  const [submitToAccounting, setSubmitToAccounting] = useState(false);
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<FormAttachment[]>([]);
  const [lines, setLines] = useState<SovLineDraft[]>([]);

  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSovs = useCallback(async (pm: string, q: string) => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (pm && pm !== 'all') params.set('pm', pm);
      if (q.trim()) params.set('search', q.trim());
      const res = await fetch(`/api/legacy/sovs?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.sovs)) {
        setSovs(data.sovs);
        if (Array.isArray(data.pmOptions)) setPmOptions(data.pmOptions);
        setSelectedId((prev) => {
          if (prev && data.sovs.some((s: any) => s.id === prev)) return prev;
          return data.sovs[0]?.id || null;
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadSovs(pmFilter, search);
    }, 180);
    return () => clearTimeout(t);
  }, [pmFilter, search, loadSovs]);

  const selectedSov = useMemo(
    () => sovs.find((s) => s.id === selectedId) || null,
    [sovs, selectedId]
  );

  useEffect(() => {
    if (!selectedSov) return;
    setApplicationNumber(String(selectedSov.application_number ?? 1));
    setInvoiceDate(selectedSov.invoice_date || '');
    setInvoiceNumber(selectedSov.invoice_number || '');
    setPeriodFrom(selectedSov.period_from || '');
    setPeriodTo(selectedSov.period_to || '');
    setFinalBill(Boolean(selectedSov.final_bill));
    setSubmitToAccounting(
      selectedSov.status === 'submitted' || selectedSov.status === 'paid'
    );
    const { plainNotes } = parseSovMeta(selectedSov.notes || '');
    setNotes(plainNotes || '');
    setAttachments(Array.isArray(selectedSov.attachments) ? selectedSov.attachments : []);
    const retPct =
      selectedSov.completed_retainage_percent !== undefined &&
      selectedSov.completed_retainage_percent !== null
        ? Number(selectedSov.completed_retainage_percent)
        : Number(selectedSov.job?.completed_retainage_percent ?? 10);
    setLines(normalizeLines(selectedSov.g703_lines || [], retPct));
    setSaveNotice(null);
    setErrorMsg(null);
  }, [selectedSov]);

  const updateLine = (idx: number, patch: Partial<SovLineDraft>) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const moveLine = (idx: number, dir: -1 | 1) => {
    setLines((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const addLine = () => {
    const retPct = Number(selectedSov?.completed_retainage_percent ?? 10);
    setLines((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}`,
        description: '',
        type: 'Line Item',
        scheduledValue: 0,
        workFromPrevious: 0,
        workThisPeriod: 0,
        materialsStored: 0,
        retainagePercent: retPct,
      },
    ]);
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const totals = useMemo(() => {
    let scheduled = 0;
    let prev = 0;
    let thisPeriod = 0;
    let stored = 0;
    let totalCompleted = 0;
    let balance = 0;
    let retainage = 0;
    let pctSum = 0;

    lines.forEach((l) => {
      const comp = l.workFromPrevious + l.workThisPeriod + l.materialsStored;
      const bal = l.scheduledValue - comp;
      const ret = comp * ((l.retainagePercent || 0) / 100);
      const pct = l.scheduledValue !== 0 ? (l.workThisPeriod / l.scheduledValue) * 100 : 0;
      scheduled += l.scheduledValue;
      prev += l.workFromPrevious;
      thisPeriod += l.workThisPeriod;
      stored += l.materialsStored;
      totalCompleted += comp;
      balance += bal;
      retainage += ret;
      pctSum += pct;
    });

    return {
      scheduled,
      prev,
      thisPeriod,
      stored,
      totalCompleted,
      balance,
      retainage,
      avgPct: lines.length > 0 ? pctSum / lines.length : 0,
    };
  }, [lines]);

  const handleSave = async () => {
    if (!selectedSov) return;
    setIsSaving(true);
    setErrorMsg(null);
    setSaveNotice(null);
    try {
      const serializedLines = lines.map((l) => {
        const totalCompletedAndStored =
          l.workFromPrevious + l.workThisPeriod + l.materialsStored;
        const balanceToFinish = l.scheduledValue - totalCompletedAndStored;
        const retainage = totalCompletedAndStored * ((l.retainagePercent || 0) / 100);
        return {
          ...l,
          totalCompletedAndStored: Math.round(totalCompletedAndStored * 100) / 100,
          balanceToFinish: Math.round(balanceToFinish * 100) / 100,
          retainage: Math.round(retainage * 100) / 100,
        };
      });

      const res = await fetch('/api/legacy/sovs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedSov.id,
          applicationNumber: Number(applicationNumber) || 1,
          invoiceDate: invoiceDate || null,
          invoiceNumber: invoiceNumber || null,
          periodFrom: periodFrom || null,
          periodTo: periodTo || null,
          finalBill,
          status: submitToAccounting ? 'submitted' : 'draft',
          notes: notes || null,
          attachments,
          g703Lines: serializedLines,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save SOV');
        return;
      }
      setSaveNotice('Saved SOV changes.');
      await loadSovs(pmFilter, search);
      setTimeout(() => setSaveNotice(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedSov) return;
    if (!window.confirm('Delete this SOV / bill? This cannot be undone.')) return;
    const res = await fetch(`/api/legacy/sovs?id=${encodeURIComponent(selectedSov.id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadSovs(pmFilter, search);
    }
  };

  const sovTitle = selectedSov
    ? selectedSov.sov_name ||
      `${selectedSov.job?.job_number || 'JOB'}-SOV ${selectedSov.application_number || 1}${
        selectedSov.job?.project_name ? ` ${selectedSov.job.project_name}` : ''
      }`
    : '';

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col lg:flex-row font-sans">
      <AirtableBlueHeader title="Jobs" />

      {/* Middle SOV List with PM Filter at top */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-screen">
        <div className="px-4 py-3 border-b border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-bold text-slate-900">SOV</h1>
            <span className="text-[11px] font-semibold text-slate-500">{sovs.length}</span>
          </div>

          {/* PM Filter */}
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={pmFilter}
              onChange={(e) => setPmFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-label="Filter bills by Project Manager"
            >
              <option value="all">All PMs</option>
              {pmOptions.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SOV, job, invoice..."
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
          {isLoading ? (
            <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading SOVs...</span>
            </div>
          ) : sovs.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No bills found for this PM.
            </div>
          ) : (
            sovs.map((s) => {
              const active = s.id === selectedId;
              const label =
                s.sov_name ||
                `${s.job?.job_number || 'JOB'}-SOV ${s.application_number || 1}${
                  s.job?.project_name ? ` ${s.job.project_name}` : ''
                }`;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`w-full text-left px-3.5 py-2.5 transition cursor-pointer ${
                    active ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="text-[10.5px] font-semibold text-slate-500">
                    PM: {s.pm_name || 'Unassigned'}
                  </div>
                  <div className="text-xs font-bold text-slate-900 mt-0.5 leading-snug">
                    {label}
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        s.status === 'paid'
                          ? 'bg-emerald-100 text-emerald-800'
                          : s.status === 'submitted'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {s.status || 'draft'}
                    </span>
                    {s.invoice_number && (
                      <span className="text-[10.5px] font-mono text-slate-500">
                        {s.invoice_number}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Create SOV PM Workspace */}
      <main className="flex-1 min-w-0 bg-white overflow-y-auto lg:max-h-screen">
        {!selectedSov ? (
          <div className="p-16 text-center text-xs text-slate-400">
            Select a bill / SOV on the left to view and edit.
          </div>
        ) : (
          <div className="p-6 space-y-5 text-xs">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">{sovTitle}</h2>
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
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                {errorMsg}
              </div>
            )}

            {/* Job / Estimator / Quick Links */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-1 md:grid-cols-[1fr_180px_auto] gap-4 items-center">
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Job</div>
                <div className="font-semibold text-slate-900">
                  {selectedSov.job
                    ? [
                        selectedSov.job.job_number,
                        selectedSov.job.project_name,
                        selectedSov.job.client_company,
                      ]
                        .filter(Boolean)
                        .join(' - ')
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Estimator</div>
                <div className="text-slate-900">{selectedSov.job?.estimator_name || '—'}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedSov.job?.id && (
                  <Link
                    href={`/jobs/${selectedSov.job.id}`}
                    className="px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800"
                  >
                    ✏️ Job Overview
                  </Link>
                )}
                <Link
                  href="/customers"
                  className="px-2.5 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800"
                >
                  ✏️ Customer Info
                </Link>
              </div>
            </div>

            {/* Application #, Dates, Delete */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 md:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Application #
                </label>
                <input
                  type="number"
                  value={applicationNumber}
                  onChange={(e) => setApplicationNumber(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Invoice Date
                </label>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Invoice Number
                </label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Period From
                </label>
                <input
                  type="date"
                  value={periodFrom}
                  onChange={(e) => setPeriodFrom(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Period To
                </label>
                <input
                  type="date"
                  value={periodTo}
                  onChange={(e) => setPeriodTo(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete?</span>
                </button>
              </div>
            </div>

            {/* Bill To Address */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 md:grid-cols-5 gap-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Bill to Name</div>
                <div className="text-slate-900">{selectedSov.job?.bill_to_name || '—'}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">
                  Customer Address
                </div>
                <div className="text-slate-900">
                  {selectedSov.job?.billing_address || selectedSov.job?.address_street || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Customer City</div>
                <div className="text-slate-900">
                  {selectedSov.job?.billing_city || selectedSov.job?.address_city || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">
                  Customer State
                </div>
                <div className="text-slate-900">
                  {selectedSov.job?.billing_state || selectedSov.job?.address_state || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">Customer Zip</div>
                <div className="text-slate-900">
                  {selectedSov.job?.billing_zip || selectedSov.job?.address_zip || '—'}
                </div>
              </div>
            </div>

            {/* Final Bill & Submit to Accounting */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={finalBill}
                  onChange={(e) => setFinalBill(e.target.checked)}
                  className="mt-0.5 accent-blue-600"
                />
                <span>
                  <span className="font-bold text-slate-900 block">Final Bill this Job</span>
                  <span className="text-[11px] text-slate-500">
                    When this is the final invoice that needs to be sent for this job, select this
                    option after filling in your values.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={submitToAccounting}
                  onChange={(e) => setSubmitToAccounting(e.target.checked)}
                  className="mt-0.5 accent-blue-600"
                />
                <span>
                  <span className="font-bold text-slate-900 block">Submit to Accounting</span>
                  <span className="text-[11px] text-slate-500">
                    When you&apos;ve completed your value inputs for this Invoice, select this
                    option (this includes when you&apos;ve selected &ldquo;Final Bill this
                    Job&rdquo;).
                  </span>
                </span>
              </label>
            </div>

            {/* SOV Line Items Spreadsheet Table */}
            <div className="rounded-lg border border-slate-200 overflow-x-auto bg-white">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="py-2 px-2.5 font-semibold border-r border-slate-200 min-w-[200px]">
                      Name
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-slate-200 text-right w-24">
                      Scheduled Value
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-slate-200 text-right w-24">
                      From Previous
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-slate-200 text-right w-24">
                      $ Charged this SOV
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-slate-200 text-right w-20">
                      % Charged
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-slate-200 text-right w-24">
                      Material Stored
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-slate-200 text-right w-24">
                      Total Completed
                    </th>
                    <th className="py-2 px-2.5 font-semibold border-r border-slate-200 text-right w-24">
                      Balance to Finish
                    </th>
                    <th className="py-2 px-2.5 font-semibold text-right w-24">Retainage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        No SOV items yet. Add one below.
                      </td>
                    </tr>
                  ) : (
                    lines.map((l, idx) => {
                      const comp = l.workFromPrevious + l.workThisPeriod + l.materialsStored;
                      const bal = l.scheduledValue - comp;
                      const ret = comp * ((l.retainagePercent || 0) / 100);
                      const pct =
                        l.scheduledValue !== 0 ? (l.workThisPeriod / l.scheduledValue) * 100 : 0;
                      return (
                        <tr key={l.id}>
                          <td className="py-1.5 px-2.5 border-r border-slate-200 font-medium">
                            {idx + 1}. {l.description || 'Untitled'}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={l.scheduledValue}
                              onChange={(e) =>
                                updateLine(idx, { scheduledValue: Number(e.target.value) || 0 })
                              }
                              className="w-20 text-right font-mono bg-transparent focus:bg-blue-50 px-1 rounded"
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono">
                            {fmtMoney(l.workFromPrevious)}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={l.workThisPeriod}
                              onChange={(e) =>
                                updateLine(idx, { workThisPeriod: Number(e.target.value) || 0 })
                              }
                              className="w-20 text-right font-mono bg-blue-50/60 focus:bg-blue-100 px-1 rounded"
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono">
                            {pct.toFixed(0)}%
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={l.materialsStored}
                              onChange={(e) =>
                                updateLine(idx, { materialsStored: Number(e.target.value) || 0 })
                              }
                              className="w-20 text-right font-mono bg-transparent focus:bg-blue-50 px-1 rounded"
                            />
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono font-semibold">
                            {fmtMoney(comp)}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-200 text-right font-mono">
                            {fmtMoney(bal)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono">{fmtMoney(ret)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-700">
                  <tr>
                    <td className="py-2 px-2.5 border-r border-slate-200">
                      Summary ({lines.length} items)
                    </td>
                    <td className="py-2 px-2 border-r border-slate-200 text-right font-mono">
                      {fmtMoney(totals.scheduled)}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-200 text-right font-mono">
                      {fmtMoney(totals.prev)}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-200 text-right font-mono">
                      {fmtMoney(totals.thisPeriod)}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-200 text-right font-mono">
                      {totals.avgPct.toFixed(0)}%
                    </td>
                    <td className="py-2 px-2 border-r border-slate-200 text-right font-mono">
                      {fmtMoney(totals.stored)}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-200 text-right font-mono">
                      {fmtMoney(totals.totalCompleted)}
                    </td>
                    <td className="py-2 px-2 border-r border-slate-200 text-right font-mono">
                      {fmtMoney(totals.balance)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono">
                      {fmtMoney(totals.retainage)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Notes & Bill Upload */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-600">Notes</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80">
                <LegacyFileUploadField
                  label="Bill Upload"
                  attachments={attachments}
                  onChange={setAttachments}
                  onError={setErrorMsg}
                />
              </div>
            </div>

            {/* Drag-Drop-Add-Delete SOV Descriptions */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                Drag-Drop-Add-Delete SOV Descriptions
              </h3>
              <div className="space-y-2">
                {lines.map((l, idx) => (
                  <div
                    key={l.id}
                    className="p-2.5 rounded-lg border border-slate-200 bg-white flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={l.description}
                      onChange={(e) => updateLine(idx, { description: e.target.value })}
                      placeholder="Description / Override Name"
                      className="flex-1 min-w-[200px] px-2.5 py-1 rounded border border-slate-200"
                    />
                    <select
                      value={l.type}
                      onChange={(e) =>
                        updateLine(idx, { type: e.target.value as 'Line Item' | 'CO' })
                      }
                      className="px-2 py-1 rounded border border-slate-200 bg-slate-50 text-[11px] font-semibold"
                    >
                      <option value="Line Item">Line Item</option>
                      <option value="CO">CO</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => moveLine(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveLine(idx, 1)}
                      disabled={idx === lines.length - 1}
                      className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeLine(idx)}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add item</span>
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
