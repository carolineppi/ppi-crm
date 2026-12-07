'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { parseDeliveryNoteOcr } from '@/lib/hr/ocrClient';
import InvoiceDocumentCanvas, {
  DocQueueItem,
  RankedChunk,
} from '@/components/hr/InvoiceDocumentCanvas';

export default function InvoiceReviewView() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Visual RapidOCR Inspector state (with bounding boxes)
  const [scannedDoc, setScannedDoc] = useState<DocQueueItem | null>(null);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [activeSearchChunkId, setActiveSearchChunkId] = useState<string | null>(null);
  const [hoveredChunkId, setHoveredChunkId] = useState<string | null>(null);
  const [showRawTextModal, setShowRawTextModal] = useState(false);

  const [form, setForm] = useState({
    invoice_number: '',
    contractor_name: '',
    job_number: '',
    job_name: '',
    amount: '',
    work_description: '',
    is_certified_payroll: false,
    invoice_date: new Date().toISOString().slice(0, 10),
  });

  async function loadData() {
    setLoading(true);
    try {
      const [invRes, jobsRes] = await Promise.all([
        fetch('/api/hr/invoices'),
        fetch('/api/hr/jobs?activeOnly=true&limit=300'),
      ]);
      const [invData, jobsData] = await Promise.all([invRes.json(), jobsRes.json()]);
      setInvoices(invData.invoices || []);
      setJobs(jobsData.jobs || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleOcrUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrError(null);
    setOcrLoading(true);
    try {
      const data = await parseDeliveryNoteOcr(file);
      const previewUrl = URL.createObjectURL(file);
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

      const incomingChunks: RankedChunk[] = (
        data.ranked_chunks ||
        data.detected_jobs ||
        []
      ).map((c: any, cIdx: number) => {
        const code = c.detected_code || c.job_code || c.job_number || '';
        const matchedLocalJob =
          jobs.find(
            (j) =>
              j.job_number &&
              code &&
              j.job_number.toLowerCase() === code.toLowerCase()
          ) || null;
        const lj =
          c.linked_job ||
          matchedLocalJob ||
          (c.job_id
            ? {
                id: c.job_id,
                job_number: code,
                job_name: c.job_name || '',
                address: c.address || '',
                is_certified: c.is_certified ?? false,
              }
            : null);

        return {
          id: c.id || `chunk_${cIdx}_${Date.now()}`,
          extracted_text:
            c.extracted_text ||
            (c.proof_text && c.proof_text[0] ? c.proof_text[0].text : '') ||
            c.job_name ||
            '',
          priority: c.priority || 'Top Priority (Job Number)',
          priority_rank: c.priority_rank || 1,
          priority_score: c.priority_score || 100,
          confidence: c.confidence || 100,
          match_status:
            c.match_status || (c.confidence >= 95 ? 'Auto-Approved' : 'Needs Review'),
          match_reason: c.match_reason || 'RapidOCR Match',
          detected_code: code,
          job_code: c.job_code || code,
          job_name: lj?.job_name || c.job_name || '',
          page_index: c.page_index || 0,
          linked_job: lj,
          is_manual: false,
          bbox: Array.isArray(c.bbox) && c.bbox.length === 4 ? c.bbox : null,
        };
      });

      const docItem: DocQueueItem = {
        id: `${Date.now()}-${file.name}`,
        file,
        previewUrl,
        pages: Array.isArray(data.pages) && data.pages.length > 0 ? data.pages : [previewUrl],
        isPdf,
        status: 'ready',
        rawText: data.raw_text || '',
        rankedChunks: incomingChunks,
        docConfidence: data.document_confidence,
      };

      setScannedDoc(docItem);
      setCurrentPageIndex(0);
      setZoomLevel(1);
      setActiveSearchChunkId(incomingChunks[0]?.id || null);
      setShowForm(true);

      const primaryChunk =
        incomingChunks.find((c) => c.linked_job) || incomingChunks[0] || null;
      setForm((prev) => ({
        ...prev,
        invoice_number:
          data.invoice_number ||
          prev.invoice_number ||
          `INV-${Date.now().toString().slice(-5)}`,
        contractor_name:
          data.contractor_name || data.vendor || prev.contractor_name,
        job_number:
          data.job_number ||
          primaryChunk?.linked_job?.job_number ||
          primaryChunk?.detected_code ||
          prev.job_number,
        job_name:
          data.job_name ||
          primaryChunk?.linked_job?.job_name ||
          primaryChunk?.job_name ||
          prev.job_name,
        is_certified_payroll:
          primaryChunk?.linked_job?.is_certified ?? prev.is_certified_payroll,
        amount: data.total_amount ? String(data.total_amount) : prev.amount,
        work_description:
          data.description ||
          primaryChunk?.extracted_text ||
          data.raw_text?.slice(0, 200) ||
          prev.work_description,
      }));
    } catch (err: any) {
      setOcrError(
        err?.message ||
          'Local RapidOCR failed. Ensure RapidOCR app is running on http://127.0.0.1:8000.'
      );
    } finally {
      setOcrLoading(false);
      e.target.value = '';
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/hr/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form,
        amount: parseFloat(form.amount || '0') || 0,
      }),
    });
    if (res.ok) {
      setShowForm(false);
      setForm({
        invoice_number: '',
        contractor_name: '',
        job_number: '',
        job_name: '',
        amount: '',
        work_description: '',
        is_certified_payroll: false,
        invoice_date: new Date().toISOString().slice(0, 10),
      });
      loadData();
    }
  }

  async function updateStatus(id: string, status: 'approved' | 'rejected') {
    const rejection_reason =
      status === 'rejected'
        ? window.prompt('Reason for rejection (optional):') || ''
        : undefined;
    await fetch('/api/hr/invoices', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status, rejection_reason }),
    });
    loadData();
  }

  const filtered = invoices.filter((inv) =>
    statusFilter === 'all' ? true : inv.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Subcontractor Invoices &amp; RapidOCR
          </h1>
          <p className="text-sm text-slate-600">
            Scan subcontractor invoices with Jaci&apos;s local RapidOCR helper (127.0.0.1:8000) with visual bounding-box matching, or enter manually.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 shadow-sm">
            <i className="fa-solid fa-camera" />
            <span>{ocrLoading ? 'Scanning with RapidOCR...' : 'Scan Invoice (RapidOCR)'}</span>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              className="hidden"
              onChange={handleOcrUpload}
              disabled={ocrLoading}
            />
          </label>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
          >
            <i className="fa-solid fa-plus" />
            <span>Add Invoice</span>
          </button>
        </div>
      </div>

      {ocrError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
          <strong>RapidOCR Error:</strong> {ocrError}
        </div>
      )}

      {/* Visual RapidOCR Document Canvas & Detected Job Chunks */}
      {scannedDoc && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold">RapidOCR Visual Document Inspector</span>
              <span className="text-slate-300 font-mono">
                ({scannedDoc.rankedChunks.length} detected highlight
                {scannedDoc.rankedChunks.length === 1 ? '' : 's'})
              </span>
              {scannedDoc.docConfidence && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 font-semibold">
                  {scannedDoc.docConfidence.confidence_level} Confidence (
                  {scannedDoc.docConfidence.overall_score}%)
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setScannedDoc(null)}
              className="text-slate-300 hover:text-white font-semibold"
            >
              Close Preview
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[520px]">
            <div className="lg:col-span-7 h-[560px]">
              <InvoiceDocumentCanvas
                currentDoc={scannedDoc}
                currentPageIndex={currentPageIndex}
                setCurrentPageIndex={setCurrentPageIndex}
                zoomLevel={zoomLevel}
                setZoomLevel={setZoomLevel}
                activePageImage={scannedDoc.pages[currentPageIndex]}
                activeSearchChunkId={activeSearchChunkId}
                setActiveSearchChunkId={setActiveSearchChunkId}
                hoveredChunkId={hoveredChunkId}
                setHoveredChunkId={setHoveredChunkId}
                onOpenRawTextModal={() => setShowRawTextModal(true)}
              />
            </div>

            <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 p-4 overflow-y-auto max-h-[560px] space-y-3 bg-slate-50">
              <div className="text-xs font-bold uppercase text-slate-500">
                Detected Job Matches (Click to Highlight &amp; Prefill)
              </div>
              {scannedDoc.rankedChunks.length === 0 ? (
                <div className="text-xs text-slate-500 bg-white border border-slate-200 rounded-lg p-4">
                  No job code highlights detected automatically. Use &ldquo;View OCR Text&rdquo; on the canvas or fill out the invoice form below.
                </div>
              ) : (
                scannedDoc.rankedChunks.map((chunk) => {
                  const isActive = activeSearchChunkId === chunk.id;
                  return (
                    <button
                      key={chunk.id}
                      id={`chunk-card-${chunk.id}`}
                      type="button"
                      onMouseEnter={() => setHoveredChunkId(chunk.id)}
                      onMouseLeave={() => setHoveredChunkId(null)}
                      onClick={() => {
                        setActiveSearchChunkId(chunk.id);
                        if (typeof chunk.page_index === 'number') {
                          setCurrentPageIndex(chunk.page_index);
                        }
                        setShowForm(true);
                        setForm((prev) => ({
                          ...prev,
                          job_number:
                            chunk.linked_job?.job_number ||
                            chunk.detected_code ||
                            prev.job_number,
                          job_name:
                            chunk.linked_job?.job_name ||
                            chunk.job_name ||
                            prev.job_name,
                          is_certified_payroll:
                            chunk.linked_job?.is_certified ??
                            prev.is_certified_payroll,
                          work_description:
                            chunk.extracted_text || prev.work_description,
                        }));
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition ${
                        isActive
                          ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-200'
                          : 'bg-white border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700">
                          {chunk.detected_code || chunk.job_code || 'Detected Line'}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            chunk.match_status === 'Auto-Approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {chunk.match_status} ({Math.round(chunk.confidence)}%)
                        </span>
                      </div>
                      {chunk.linked_job ? (
                        <div className="mt-1.5 p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="text-xs font-bold text-slate-900">
                              <span className="font-mono text-blue-700 mr-1.5">
                                {chunk.linked_job.job_number}
                              </span>
                              <span>{chunk.linked_job.job_name}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {chunk.linked_job.is_certified ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold">
                                  🏛️ Certified Payroll
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-semibold">
                                  Standard Job
                                </span>
                              )}
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  chunk.linked_job.is_active === false
                                    ? 'bg-slate-200 text-slate-600'
                                    : 'bg-blue-100 text-blue-700'
                                }`}
                              >
                                {chunk.linked_job.is_active === false ? 'Historical' : 'Active'}
                              </span>
                            </div>
                          </div>
                          {chunk.linked_job.address && (
                            <div className="text-[11px] text-slate-600 truncate">
                              📍 {chunk.linked_job.address}
                            </div>
                          )}
                          {chunk.match_reason && (
                            <div className="text-[10px] text-slate-500 font-medium">
                              {chunk.match_reason}
                            </div>
                          )}
                        </div>
                      ) : (
                        chunk.match_reason && (
                          <div className="text-[10px] text-amber-700 mt-1 font-medium">
                            {chunk.match_reason} (No CRM master job linked)
                          </div>
                        )
                      )}
                      {chunk.extracted_text && (
                        <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">
                          {chunk.extracted_text}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {showRawTextModal && scannedDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between text-xs font-bold">
              <span>Raw RapidOCR Extracted Text — {scannedDoc.file.name}</span>
              <button
                type="button"
                onClick={() => setShowRawTextModal(false)}
                className="text-slate-300 hover:text-white text-base leading-none"
              >
                &times;
              </button>
            </div>
            <pre className="p-4 text-xs text-slate-800 overflow-auto whitespace-pre-wrap font-mono flex-1 bg-slate-50">
              {scannedDoc.rawText || 'No raw text extracted.'}
            </pre>
          </div>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Invoice # *</label>
            <input
              required
              value={form.invoice_number}
              onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Contractor / Sub *
            </label>
            <input
              required
              value={form.contractor_name}
              onChange={(e) => setForm({ ...form, contractor_name: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Job Number</label>
            <input
              list="hr-active-jobs-list"
              value={form.job_number}
              onChange={(e) => {
                const val = e.target.value;
                const matched = jobs.find((j) => j.job_number === val);
                setForm({
                  ...form,
                  job_number: val,
                  job_name: matched?.job_name || form.job_name,
                  is_certified_payroll:
                    matched?.is_certified ?? form.is_certified_payroll,
                });
              }}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              placeholder="e.g. 26-0341RB"
            />
            <datalist id="hr-active-jobs-list">
              {jobs.map((j) => (
                <option key={j.id} value={j.job_number}>
                  {j.job_name}
                </option>
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Amount ($) *</label>
            <input
              required
              type="number"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Invoice Date</label>
            <input
              type="date"
              value={form.invoice_date}
              onChange={(e) => setForm({ ...form, invoice_date: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="inv-cp-check"
              type="checkbox"
              checked={form.is_certified_payroll}
              onChange={(e) =>
                setForm({ ...form, is_certified_payroll: e.target.checked })
              }
              className="rounded border-slate-300"
            />
            <label htmlFor="inv-cp-check" className="text-sm font-medium text-slate-700">
              Certified Payroll Job
            </label>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Work Description
            </label>
            <input
              value={form.work_description}
              onChange={(e) => setForm({ ...form, work_description: e.target.value })}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              Save Invoice
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-2">
        {['all', 'pending', 'approved', 'rejected'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
              statusFilter === st
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Contractor</th>
                <th className="px-4 py-3">Job</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">CP</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Loading invoices...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No subcontractor invoices found for this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                      {inv.invoice_number}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{inv.contractor_name}</td>
                    <td className="px-4 py-3">
                      {inv.job_id ? (
                        <Link
                          href={`/jobs/${inv.job_id}`}
                          className="text-blue-600 hover:underline font-medium"
                        >
                          {inv.job_number || 'View Job'}
                        </Link>
                      ) : (
                        <span className="text-slate-600">{inv.job_number || 'Unassigned'}</span>
                      )}
                      {inv.job_name && (
                        <div className="text-xs text-slate-500 truncate max-w-[200px]">
                          {inv.job_name}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      ${Number(inv.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3">
                      {inv.is_certified_payroll ? (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                          CP
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">Std</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                          inv.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : inv.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {inv.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => updateStatus(inv.id, 'approved')}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStatus(inv.id, 'rejected')}
                            className="px-2.5 py-1 rounded bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
