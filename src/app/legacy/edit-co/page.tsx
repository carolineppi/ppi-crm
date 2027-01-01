'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  Save,
  Trash2,
  Printer,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import AirtableBlueHeader from '@/components/forms/AirtableBlueHeader';
import ChangeOrderPrintModal from '@/components/ChangeOrderPrintModal';
import { LegacyFileUploadField } from '@/components/forms/LegacyFormPrimitives';
import { FormAttachment } from '@/lib/forms/fieldForms';

function formatDateTime(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${d
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    .toLowerCase()
    .replace(' ', '')}`;
}

export default function LegacyEditAllCosPage() {
  const [cos, setCos] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedCoId, setSelectedCoId] = useState<string | null>(null);

  // Editable fields
  const [coPrice, setCoPrice] = useState('');
  const [coPocName, setCoPocName] = useState('');
  const [briefDescription, setBriefDescription] = useState('');
  const [coPocPhone, setCoPocPhone] = useState('');
  const [coStatus, setCoStatus] = useState('pending');
  const [coPocEmail, setCoPocEmail] = useState('');
  const [coNumber, setCoNumber] = useState('');
  const [coNotes, setCoNotes] = useState('');
  const [materialOrdered, setMaterialOrdered] = useState('');
  const [materialPos, setMaterialPos] = useState('');
  const [customerPromptFiles, setCustomerPromptFiles] = useState<FormAttachment[]>([]);
  const [ppiPricingFiles, setPpiPricingFiles] = useState<FormAttachment[]>([]);
  const [backupFiles, setBackupFiles] = useState<FormAttachment[]>([]);

  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

  const loadCos = useCallback(async (q: string) => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('search', q.trim());
      const res = await fetch(`/api/legacy/cos?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.changeOrders)) {
        setCos(data.changeOrders);
        setSelectedCoId((prev) => {
          if (prev && data.changeOrders.some((c: any) => c.id === prev)) return prev;
          return data.changeOrders[0]?.id || null;
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadCos(search);
    }, 200);
    return () => clearTimeout(t);
  }, [search, loadCos]);

  const selectedCo = useMemo(
    () => cos.find((c) => c.id === selectedCoId) || null,
    [cos, selectedCoId]
  );

  // Group COs by Job for the middle sidebar
  const groupedByJob = useMemo(() => {
    const groups: Array<{ jobLabel: string; items: any[] }> = [];
    const map = new Map<string, { jobLabel: string; items: any[] }>();
    for (const c of cos) {
      const label = c.job
        ? [c.job.job_number, c.job.project_name, c.job.client_company].filter(Boolean).join(' - ')
        : 'Unlinked Job';
      let g = map.get(label);
      if (!g) {
        g = { jobLabel: label, items: [] };
        map.set(label, g);
        groups.push(g);
      }
      g.items.push(c);
    }
    return groups;
  }, [cos]);

  useEffect(() => {
    if (!selectedCo) return;
    const signedAmt =
      selectedCo.type === 'deduction'
        ? -Math.abs(Number(selectedCo.amount) || 0)
        : Math.abs(Number(selectedCo.amount) || 0);
    setCoPrice(String(signedAmt));
    setCoPocName(selectedCo.co_poc_name || '');
    setBriefDescription(selectedCo.title || '');
    setCoPocPhone(selectedCo.co_poc_phone || '');
    setCoStatus((selectedCo.status || 'pending').toLowerCase());
    setCoPocEmail(selectedCo.co_poc_email || '');
    setCoNumber(selectedCo.co_number || '');
    setCoNotes(selectedCo.reason || '');
    setMaterialOrdered(selectedCo.material_ordered || '');
    setMaterialPos(selectedCo.material_po_numbers || '');

    try {
      setCustomerPromptFiles(
        selectedCo.customer_prompt ? JSON.parse(selectedCo.customer_prompt) : []
      );
    } catch {
      setCustomerPromptFiles([]);
    }
    try {
      setPpiPricingFiles(selectedCo.ppi_pricing ? JSON.parse(selectedCo.ppi_pricing) : []);
    } catch {
      setPpiPricingFiles([]);
    }
    setBackupFiles(Array.isArray(selectedCo.attachments) ? selectedCo.attachments : []);
    setErrorMsg(null);
    setSaveNotice(null);
  }, [selectedCo]);

  const handleSave = async () => {
    if (!selectedCo) return;
    setIsSaving(true);
    setErrorMsg(null);
    setSaveNotice(null);
    try {
      const priceNum = Number(coPrice) || 0;
      const res = await fetch(`/api/jobs/${selectedCo.job_id}/change-orders`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          coId: selectedCo.id,
          coNumber: coNumber.trim() || selectedCo.co_number,
          title: briefDescription.trim() || 'Change Order',
          type: priceNum < 0 ? 'deduction' : 'addition',
          amount: Math.abs(priceNum),
          status: coStatus,
          reason: coNotes.trim() || null,
          coPocName: coPocName.trim() || null,
          coPocPhone: coPocPhone.trim() || null,
          coPocEmail: coPocEmail.trim() || null,
          materialOrdered: materialOrdered || null,
          materialPoNumbers: materialPos.trim() || null,
          customerPrompt:
            customerPromptFiles.length > 0 ? JSON.stringify(customerPromptFiles) : null,
          ppiPricing: ppiPricingFiles.length > 0 ? JSON.stringify(ppiPricingFiles) : null,
          attachments: backupFiles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save change order');
        return;
      }
      setSaveNotice('Saved CO changes.');
      await loadCos(search);
      setTimeout(() => setSaveNotice(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedCo) return;
    if (!window.confirm(`Delete ${selectedCo.co_number}? This cannot be undone.`)) return;
    const res = await fetch(
      `/api/jobs/${selectedCo.job_id}/change-orders?coId=${encodeURIComponent(selectedCo.id)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      await loadCos(search);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col lg:flex-row font-sans">
      <AirtableBlueHeader title="Jobs" />

      {/* Middle CO List grouped by Job */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-screen">
        <div className="px-4 py-3.5 border-b border-slate-200">
          <h1 className="text-sm font-bold text-slate-900">CO</h1>
        </div>
        <div className="px-3 py-2.5 border-b border-slate-200">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search CO #, description..."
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

        <div className="flex-1 overflow-y-auto max-h-64 lg:max-h-none">
          {isLoading ? (
            <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading COs...</span>
            </div>
          ) : groupedByJob.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No change orders found</div>
          ) : (
            groupedByJob.map((grp) => (
              <div key={grp.jobLabel} className="border-b border-slate-200">
                <div className="px-3.5 py-2 bg-slate-50 text-[11px] font-semibold text-slate-600 border-b border-slate-100">
                  <div>Job:</div>
                  <div className="text-slate-900 truncate">{grp.jobLabel}</div>
                </div>
                <div className="divide-y divide-slate-100">
                  {grp.items.map((c) => {
                    const active = c.id === selectedCoId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCoId(c.id)}
                        className={`w-full text-left px-3.5 py-2.5 transition cursor-pointer ${
                          active ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900">{c.co_number}</div>
                        <div className="text-[11px] text-slate-700 truncate">{c.title}</div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">
                          {formatDateTime(c.created_at)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Right Edit CO Workspace */}
      <main className="flex-1 min-w-0 bg-white overflow-y-auto lg:max-h-screen">
        {!selectedCo ? (
          <div className="p-16 text-center text-xs text-slate-400">
            Select a Change Order on the left to view and edit.
          </div>
        ) : (
          <div className="max-w-5xl mx-auto p-6 space-y-6 text-xs">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <h2 className="text-xl font-bold text-slate-900">{selectedCo.co_number}</h2>
              <div className="flex items-center gap-2">
                {saveNotice && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {saveNotice}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowPrintModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print CO</span>
                </button>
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

            {/* Top Job & Delete Row */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-4 items-center">
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-1">Job</div>
                <div className="font-semibold text-slate-900">
                  {selectedCo.job
                    ? [
                        selectedCo.job.job_number,
                        selectedCo.job.project_name,
                        selectedCo.job.client_company,
                      ]
                        .filter(Boolean)
                        .join(' - ')
                    : '—'}
                </div>
              </div>
              <div className="flex flex-col items-start sm:items-end">
                <div className="text-[11px] font-semibold text-slate-600 mb-1">Delete?</div>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete CO</span>
                </button>
              </div>
            </div>

            {/* 3-Column Field Grid matching MHTML */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  CO Price
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={coPrice}
                  onChange={(e) => setCoPrice(e.target.value)}
                  placeholder="Format: $"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  CO PoC Name
                </label>
                <input
                  type="text"
                  value={coPocName}
                  onChange={(e) => setCoPocName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-1">
                  CO Created Date
                </div>
                <div className="text-slate-900 py-1.5">{formatDateTime(selectedCo.created_at)}</div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Brief Description
                </label>
                <input
                  type="text"
                  value={briefDescription}
                  onChange={(e) => setBriefDescription(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  CO PoC Phone
                </label>
                <input
                  type="text"
                  value={coPocPhone}
                  onChange={(e) => setCoPocPhone(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-1">
                  Status Last Modified Date
                </div>
                <div className="text-slate-900 py-1.5">
                  {formatDateTime(selectedCo.updated_at || selectedCo.created_at)}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  CO Status
                </label>
                <select
                  value={coStatus}
                  onChange={(e) => setCoStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white font-semibold"
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="billed">Billed</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  CO PoC Email
                </label>
                <input
                  type="email"
                  value={coPocEmail}
                  onChange={(e) => setCoPocEmail(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  CO #
                </label>
                <input
                  type="text"
                  value={coNumber}
                  onChange={(e) => setCoNumber(e.target.value)}
                  placeholder="Format: Integer"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>
            </div>

            {/* CO Notes & Material Info */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  CO Notes
                </label>
                <textarea
                  rows={3}
                  value={coNotes}
                  onChange={(e) => setCoNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Material Ordered?
                  </label>
                  <select
                    value={materialOrdered}
                    onChange={(e) => setMaterialOrdered(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                  >
                    <option value="">Select</option>
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                    <option value="N/A">N/A</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Material PO(s)
                  </label>
                  <input
                    type="text"
                    value={materialPos}
                    onChange={(e) => setMaterialPos(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                  />
                </div>
              </div>
            </div>

            {/* 3 Attachment Dropzones */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-1 md:grid-cols-3 gap-4">
              <LegacyFileUploadField
                label='"Customer Prompt"'
                attachments={customerPromptFiles}
                onChange={setCustomerPromptFiles}
                onError={setErrorMsg}
              />
              <LegacyFileUploadField
                label="PPI Pricing"
                attachments={ppiPricingFiles}
                onChange={setPpiPricingFiles}
                onError={setErrorMsg}
              />
              <LegacyFileUploadField
                label="Backup"
                attachments={backupFiles}
                onChange={setBackupFiles}
                onError={setErrorMsg}
              />
            </div>
          </div>
        )}
      </main>

      <ChangeOrderPrintModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        job={selectedCo?.job || {}}
        co={{
          ...selectedCo,
          co_number: coNumber,
          title: briefDescription,
          amount: Math.abs(Number(coPrice) || 0),
          type: (Number(coPrice) || 0) < 0 ? 'deduction' : 'addition',
          reason: coNotes,
        }}
        pmContact={{
          fullName: selectedCo?.job?.project_manager || selectedCo?.requested_by || 'Project Manager',
          email: selectedCo?.pm_email || null,
        }}
      />
    </div>
  );
}
