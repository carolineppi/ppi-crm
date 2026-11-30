'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { parseDeliveryNoteOcr } from '@/lib/hr/ocrClient';

export default function InvoiceReviewView() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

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
      const result = await parseDeliveryNoteOcr(file);
      setShowForm(true);
      setForm((prev) => ({
        ...prev,
        invoice_number: result.invoice_number || prev.invoice_number || `INV-${Date.now().toString().slice(-5)}`,
        contractor_name: result.contractor_name || result.vendor || prev.contractor_name,
        job_number: result.job_number || prev.job_number,
        job_name: result.job_name || prev.job_name,
        amount: result.total_amount ? String(result.total_amount) : prev.amount,
        work_description: result.description || result.raw_text?.slice(0, 200) || prev.work_description,
      }));
    } catch (err: any) {
      setOcrError(err?.message || 'Local RapidOCR failed. Ensure RapidOCR app is running on http://127.0.0.1:8000.');
    } finally {
      setOcrLoading(false);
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
      status === 'rejected' ? window.prompt('Reason for rejection (optional):') || '' : undefined;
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
          <h1 className="text-2xl font-bold text-slate-900">Subcontractor Invoices &amp; RapidOCR</h1>
          <p className="text-sm text-slate-600">
            Scan subcontractor invoices with Jaci&apos;s local RapidOCR helper (127.0.0.1:8000) or enter manually.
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
            <label className="block text-xs font-semibold text-slate-600 mb-1">Contractor / Sub *</label>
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
                  is_certified_payroll: matched?.is_certified ?? form.is_certified_payroll,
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
              onChange={(e) => setForm({ ...form, is_certified_payroll: e.target.checked })}
              className="rounded border-slate-300"
            />
            <label htmlFor="inv-cp-check" className="text-sm font-medium text-slate-700">
              Certified Payroll Job
            </label>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Work Description</label>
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
