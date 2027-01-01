'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  Save,
  CheckCircle2,
  Loader2,
  FileText,
  Printer,
} from 'lucide-react';
import AirtablePinkSidebar from '@/components/forms/AirtablePinkSidebar';
import WarehouseLabelPrintModal from '@/components/forms/WarehouseLabelPrintModal';
import { LegacyFileUploadField } from '@/components/forms/LegacyFormPrimitives';
import { FormAttachment } from '@/lib/forms/fieldForms';

type WarehouseStageKey = 'expected' | 'received' | 'dispatched' | 'returned';

const STAGE_TITLES: Record<WarehouseStageKey, string> = {
  expected: 'Expected Material',
  received: 'Received Material',
  dispatched: 'Dispatched Material',
  returned: 'Returned Material',
};

function fmtMoney(n: number | null | undefined): string {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function LegacyWarehouseWorkspace({
  stage,
}: {
  stage: WarehouseStageKey;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Editable state
  const [materialStatus, setMaterialStatus] = useState('Ordered');
  const [problems, setProblems] = useState('');
  const [dateReceived, setDateReceived] = useState('');
  const [piecesReceived, setPiecesReceived] = useState('');
  const [receivingNotes, setReceivingNotes] = useState('');
  const [materialDispatched, setMaterialDispatched] = useState('No');
  const [dispatchDate, setDispatchDate] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [reasonReturned, setReasonReturned] = useState('');
  const [dateReturned, setDateReturned] = useState('');
  const [receivedPhotos, setReceivedPhotos] = useState<FormAttachment[]>([]);
  const [dispatchPhotos, setDispatchPhotos] = useState<FormAttachment[]>([]);
  const [returnPhotos, setReturnPhotos] = useState<FormAttachment[]>([]);

  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [labelModalType, setLabelModalType] = useState<'warehouse_label' | 'dispatch_label' | null>(null);

  const loadItems = useCallback(
    async (q: string) => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams({ stage });
        if (q.trim()) params.set('search', q.trim());
        const res = await fetch(`/api/legacy/warehouse?${params.toString()}`);
        const data = await res.json();
        if (res.ok && Array.isArray(data.items)) {
          setItems(data.items);
          setSelectedId((prev) => {
            if (prev && data.items.some((i: any) => i.id === prev)) return prev;
            return data.items[0]?.id || null;
          });
        }
      } finally {
        setIsLoading(false);
      }
    },
    [stage]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      loadItems(search);
    }, 180);
    return () => clearTimeout(t);
  }, [search, loadItems]);

  const selected = useMemo(
    () => items.find((i) => i.id === selectedId) || null,
    [items, selectedId]
  );

  const groupedByJob = useMemo(() => {
    const out: Array<{ label: string; rows: any[] }> = [];
    const map = new Map<string, { label: string; rows: any[] }>();
    for (const r of items) {
      const label = r.job
        ? [r.job.job_number, r.job.project_name, r.job.client_company]
            .filter(Boolean)
            .join(' - ')
        : 'Unlinked Job';
      let grp = map.get(label);
      if (!grp) {
        grp = { label, rows: [] };
        map.set(label, grp);
        out.push(grp);
      }
      grp.rows.push(r);
    }
    return out;
  }, [items]);

  useEffect(() => {
    if (!selected) return;
    const meta = selected.wh_meta || {};
    const statusLabel =
      selected.warehouse_stage === 'returned' || selected.return_date
        ? 'Returned'
        : selected.status === 'received' || selected.warehouse_stage === 'received' || selected.date_received
        ? 'Fully Received'
        : selected.status === 'partial'
        ? 'Partially Received'
        : 'Ordered';

    setMaterialStatus(statusLabel);
    setProblems(selected.problems_with_material || '');
    setDateReceived(selected.date_received || meta.dateReceived || '');
    setPiecesReceived(
      meta.piecesReceived !== undefined && meta.piecesReceived !== null
        ? String(meta.piecesReceived)
        : ''
    );
    setReceivingNotes(meta.receivingNotes || 'No additional notes.');
    setMaterialDispatched(
      String(selected.material_dispatched || '').toLowerCase() === 'yes' ||
        selected.warehouse_stage === 'dispatched'
        ? 'Yes'
        : 'No'
    );
    setDispatchDate(selected.dispatch_date || meta.dispatchDate || '');
    setDispatchNotes(meta.dispatchNotes || 'No additional notes.');
    setReasonReturned(meta.returnReason || '');
    setDateReturned(selected.return_date || meta.returnDate || '');
    setReceivedPhotos(Array.isArray(meta.receivedPhotos) ? meta.receivedPhotos : []);
    setDispatchPhotos(Array.isArray(meta.dispatchPhotos) ? meta.dispatchPhotos : []);
    setReturnPhotos(Array.isArray(meta.returnPhotos) ? meta.returnPhotos : []);
    setSaveNotice(null);
    setErrorMsg(null);
  }, [selected]);

  const handleSave = async () => {
    if (!selected) return;
    setIsSaving(true);
    setSaveNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/legacy/warehouse', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poId: selected.id,
          materialStatus,
          problemsWithMaterial: problems || null,
          dateReceived: dateReceived || null,
          piecesReceived: piecesReceived !== '' ? Number(piecesReceived) : null,
          receivingNotes: receivingNotes || null,
          materialDispatched,
          dispatchDate: dispatchDate || null,
          dispatchNotes: dispatchNotes || null,
          returnReason: reasonReturned || null,
          returnDate: dateReturned || null,
          receivedPhotos,
          dispatchPhotos,
          returnPhotos,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save');
        return;
      }
      setSaveNotice('Saved.');
      await loadItems(search);
      setTimeout(() => setSaveNotice(null), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const associatedPdfs: any[] = Array.isArray(selected?.attachments) ? selected.attachments : [];

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col lg:flex-row font-sans">
      <AirtablePinkSidebar />

      {/* Middle Material List grouped by Job */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-screen">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h1 className="text-sm font-bold text-slate-900">{STAGE_TITLES[stage]}</h1>
          <span className="text-[11px] font-semibold text-slate-500">{items.length}</span>
        </div>
        <div className="px-3 py-2.5 border-b border-slate-200">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search PO, vendor, job..."
              className="w-full pl-8 pr-7 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-500"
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
              <span>Loading...</span>
            </div>
          ) : groupedByJob.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No {STAGE_TITLES[stage].toLowerCase()}.
            </div>
          ) : (
            groupedByJob.map((grp) => (
              <div key={grp.label} className="border-b border-slate-200">
                <div className="px-3.5 py-2 bg-slate-50 text-[11px] font-semibold text-slate-600 border-b border-slate-100">
                  <div>Job:</div>
                  <div className="text-slate-900 truncate">{grp.label}</div>
                </div>
                <div className="divide-y divide-slate-100">
                  {grp.rows.map((r) => {
                    const active = r.id === selectedId;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedId(r.id)}
                        className={`w-full text-left px-3.5 py-2.5 transition cursor-pointer ${
                          active ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900">{r.po_number}</div>
                        <div className="text-[11px] text-slate-600">{r.vendor}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                          {stage === 'expected'
                            ? fmtMoney(r.total_cost)
                            : stage === 'received'
                            ? 'Fully Received'
                            : grp.label}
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

      {/* Right Detail Pane */}
      <main className="flex-1 min-w-0 bg-white overflow-y-auto lg:max-h-screen">
        {!selected ? (
          <div className="p-16 text-center text-xs text-slate-400">
            Select a material record on the left.
          </div>
        ) : (
          <div className="max-w-4xl mx-auto p-6 space-y-5 text-xs">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <h2 className="text-xl font-bold text-slate-900">{selected.po_number}</h2>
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
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#dd04a8] hover:bg-[#b8048b] disabled:opacity-50 text-white font-semibold cursor-pointer"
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

            {/* Common Header Card */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">
                  {stage === 'expected' ? 'Job' : 'Material'}
                </div>
                <div className="font-semibold text-slate-900">
                  {stage === 'expected'
                    ? selected.job
                      ? [
                          selected.job.job_number,
                          selected.job.project_name,
                          selected.job.client_company,
                        ]
                          .filter(Boolean)
                          .join(' - ')
                      : '—'
                    : selected.po_number}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">
                  {stage === 'expected' ? 'Expected From' : 'Received From'}
                </div>
                <div className="text-slate-900">{selected.vendor || '—'}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-0.5">PM Email</div>
                <div className="text-slate-900">{selected.pm_email || '—'}</div>
              </div>
            </div>

            {/* Associated PDFs */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-600">Associated PDFs</div>
              {associatedPdfs.length === 0 ? (
                <div className="text-slate-400">No attachments</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {associatedPdfs.map((att, idx) => (
                    <a
                      key={idx}
                      href={att.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-white text-blue-600 hover:underline font-medium"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{att.filename || att.name || `PDF ${idx + 1}`}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Receiving Details */}
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Problems with Material?
                  </label>
                  <input
                    type="text"
                    value={problems}
                    onChange={(e) => setProblems(e.target.value)}
                    placeholder="None / describe issue"
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Date Received
                  </label>
                  <input
                    type="date"
                    value={dateReceived}
                    onChange={(e) => setDateReceived(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Pieces Received
                  </label>
                  <input
                    type="number"
                    value={piecesReceived}
                    onChange={(e) => setPiecesReceived(e.target.value)}
                    placeholder="Format: Integer"
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Receiving Notes
                </label>
                <textarea
                  rows={2}
                  value={receivingNotes}
                  onChange={(e) => setReceivingNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                />
              </div>

              {stage !== 'expected' && (
                <LegacyFileUploadField
                  label="Receiving Photos"
                  attachments={receivedPhotos}
                  onChange={setReceivedPhotos}
                  onError={setErrorMsg}
                />
              )}
            </div>

            {/* Expected Material Status Switch Banner */}
            {stage === 'expected' && (
              <div className="space-y-3">
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-4">
                  <div className="text-amber-950 max-w-md">
                    <strong>Important Note:</strong> Updating the &ldquo;Material Status&rdquo;
                    dropdown (to the right) to &ldquo;Fully Received&rdquo; will remove it from the
                    &ldquo;Expected Material&rdquo; tab of this interface.
                  </div>
                  <div className="min-w-[180px]">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Material Status
                    </label>
                    <select
                      value={materialStatus}
                      onChange={(e) => setMaterialStatus(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-semibold"
                    >
                      <option value="Ordered">Ordered</option>
                      <option value="Partially Received">Partially Received</option>
                      <option value="Fully Received">Fully Received</option>
                      <option value="Returned">Returned</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setLabelModalType('warehouse_label')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Warehouse Label</span>
                </button>
              </div>
            )}

            {/* Received Material Dispatch Section */}
            {(stage === 'received' || stage === 'dispatched' || stage === 'returned') && (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Dispatch Date
                    </label>
                    <input
                      type="date"
                      value={dispatchDate}
                      onChange={(e) => setDispatchDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Material Dispatched?
                    </label>
                    <select
                      value={materialDispatched}
                      onChange={(e) => setMaterialDispatched(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-semibold"
                    >
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Dispatch Notes
                  </label>
                  <textarea
                    rows={2}
                    value={dispatchNotes}
                    onChange={(e) => setDispatchNotes(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                  />
                </div>

                {stage === 'received' && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-950">
                      <strong>Important Note:</strong> Updating &ldquo;Material Dispatched?&rdquo; to
                      &ldquo;Yes&rdquo; will move it to the &ldquo;Dispatched Material&rdquo; tab.
                    </div>
                    <button
                      type="button"
                      onClick={() => setLabelModalType('dispatch_label')}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Print Dispatch Label</span>
                    </button>
                  </div>
                )}

                {(stage === 'dispatched' || stage === 'returned') && (
                  <LegacyFileUploadField
                    label="Outbound Photos"
                    attachments={dispatchPhotos}
                    onChange={setDispatchPhotos}
                    onError={setErrorMsg}
                  />
                )}
              </div>
            )}

            {/* Dispatched / Returned Material Return Section */}
            {(stage === 'dispatched' || stage === 'returned') && (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Reason Returned
                    </label>
                    <input
                      type="text"
                      value={reasonReturned}
                      onChange={(e) => setReasonReturned(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Date Returned
                    </label>
                    <input
                      type="date"
                      value={dateReturned}
                      onChange={(e) => setDateReturned(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Material Status
                    </label>
                    <select
                      value={materialStatus}
                      onChange={(e) => setMaterialStatus(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-semibold"
                    >
                      <option value="Ordered">Ordered</option>
                      <option value="Partially Received">Partially Received</option>
                      <option value="Fully Received">Fully Received</option>
                      <option value="Returned">Returned</option>
                    </select>
                  </div>
                </div>

                <LegacyFileUploadField
                  label="Returned Photo"
                  attachments={returnPhotos}
                  onChange={setReturnPhotos}
                  onError={setErrorMsg}
                />
              </div>
            )}
          </div>
        )}
      </main>

      <WarehouseLabelPrintModal
        isOpen={Boolean(labelModalType)}
        labelType={labelModalType || 'warehouse_label'}
        onClose={() => setLabelModalType(null)}
        item={
          selected
            ? {
                ...selected,
                date_received: dateReceived || selected.date_received,
                dispatch_date: dispatchDate || selected.dispatch_date,
                wh_meta: {
                  ...(selected.wh_meta || {}),
                  piecesReceived: piecesReceived || selected.wh_meta?.piecesReceived || '',
                },
              }
            : null
        }
      />
    </div>
  );
}
