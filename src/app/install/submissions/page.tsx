'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Copy,
  Check,
  FileText,
} from 'lucide-react';
import { FORM_TYPE_LABELS, FieldFormType } from '@/lib/forms/fieldForms';

interface SubmissionRow {
  id: string;
  form_type: FieldFormType;
  job_id: string | null;
  install_ticket_id: string | null;
  submitter_name: string;
  submission_date: string | null;
  pm_action_required: boolean;
  receipt_email: string | null;
  data: Record<string, any>;
  status: 'new' | 'reviewed' | 'resolved';
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  job?: {
    id: string;
    job_number: string | null;
    project_name: string;
    project_manager: string | null;
  } | null;
}

const TYPE_BADGE: Record<FieldFormType, string> = {
  field_report: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  delivery_report: 'bg-rose-100 text-rose-900 border-rose-300',
  field_measurement: 'bg-slate-200 text-slate-900 border-slate-300',
  cc_purchase: 'bg-teal-100 text-teal-900 border-teal-300',
  pm_cc_purchase: 'bg-indigo-100 text-indigo-900 border-indigo-300',
};

export default function FieldSubmissionsPage() {
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const res = await fetch(`/api/field-forms?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to load submissions.');
        return;
      }
      setSubmissions(data.submissions || []);
    } catch {
      setErrorMsg('Network error loading submissions.');
    } finally {
      setIsLoading(false);
    }
  }, [typeFilter, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUpdateStatus = async (id: string, nextStatus: 'new' | 'reviewed' | 'resolved') => {
    const res = await fetch('/api/field-forms', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: nextStatus }),
    });
    if (res.ok) {
      await loadData();
    }
  };

  const handleCopyPublicLink = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard?.writeText(`${window.location.origin}/forms`).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const renderPhotos = (label: string, list: any[] | undefined) => {
    if (!Array.isArray(list) || list.length === 0) return null;
    return (
      <div className="space-y-1">
        <div className="text-[10px] font-bold uppercase text-slate-500">{label}</div>
        <div className="flex flex-wrap gap-2">
          {list.map((f: any, idx: number) => {
            const isPdf = f.contentType === 'application/pdf' || /\.pdf$/i.test(f.filename || '');
            return isPdf ? (
              <a
                key={`${f.url}-${idx}`}
                href={f.url}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold inline-flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600" />
                <span>{f.filename}</span>
              </a>
            ) : (
              <a
                key={`${f.url}-${idx}`}
                href={f.url}
                target="_blank"
                rel="noreferrer"
                className="block rounded-lg overflow-hidden border border-slate-200 hover:ring-2 hover:ring-blue-500"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt={f.filename} className="w-20 h-20 object-cover" />
              </a>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-slate-900 rounded-2xl p-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
        <div className="space-y-1">
          <Link
            href="/install"
            className="inline-flex items-center gap-1 text-xs font-bold text-indigo-300 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Install Calendar
          </Link>
          <h1 className="text-xl font-black tracking-tight">Field Form Submissions</h1>
          <p className="text-xs text-slate-300">
            Review incoming Field Reports, Delivery Reports, Field Measurements, and CC Purchases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyPublicLink}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Copied /forms Link!' : 'Copy Public Forms Link'}</span>
          </button>
          <Link
            href="/forms"
            target="_blank"
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 border border-white/15"
          >
            <span>Open Public Forms</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={loadData}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', 'All Forms'],
              ['field_report', 'Field Reports'],
              ['delivery_report', 'Delivery Reports'],
              ['field_measurement', 'Field Measurements'],
              ['cc_purchase', 'Install CC Purchases'],
              ['pm_cc_purchase', 'PM CC Purchases'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTypeFilter(val)}
              className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                typeFilter === val
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold"
        >
          <option value="all">All Statuses</option>
          <option value="new">New</option>
          <option value="reviewed">Reviewed</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          Loading submissions...
        </div>
      ) : submissions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          No field form submissions found.
        </div>
      ) : (
        <div className="space-y-3">
          {submissions.map((s) => (
            <div
              key={s.id}
              className={`bg-white rounded-2xl border p-4 shadow-sm space-y-3 text-xs ${
                s.pm_action_required && s.status === 'new'
                  ? 'border-amber-400 ring-1 ring-amber-200'
                  : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        TYPE_BADGE[s.form_type]
                      }`}
                    >
                      {FORM_TYPE_LABELS[s.form_type]}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      #{s.id.slice(0, 8).toUpperCase()}
                    </span>
                    {s.pm_action_required && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black uppercase inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> PM Action Required
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        s.status === 'resolved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : s.status === 'reviewed'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <div className="font-extrabold text-sm text-slate-900">
                    {s.submitter_name}
                    {s.job && (
                      <span className="font-normal text-slate-600">
                        {' '}
                        —{' '}
                        <Link
                          href={`/jobs/${s.job.id}`}
                          className="font-bold text-blue-700 hover:underline"
                        >
                          {s.job.job_number ? `[${s.job.job_number}] ` : ''}
                          {s.job.project_name}
                        </Link>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Submitted {new Date(s.created_at).toLocaleString()}
                    {s.submission_date ? ` • Date: ${s.submission_date}` : ''}
                    {s.receipt_email ? ` • Receipt Email: ${s.receipt_email}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {s.status !== 'reviewed' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(s.id, 'reviewed')}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold cursor-pointer"
                    >
                      Mark Reviewed
                    </button>
                  )}
                  {s.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus(s.id, 'resolved')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Resolve
                    </button>
                  )}
                </div>
              </div>

              {/* Type-specific details */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-700">
                {s.form_type === 'field_report' && (
                  <>
                    <div>
                      <strong>Return Visit Required:</strong>{' '}
                      {s.data.returnVisitRequired ? 'Yes' : 'No'}
                    </div>
                    {s.data.notesOnJob && (
                      <div className="sm:col-span-2 whitespace-pre-wrap">
                        <strong>Notes on Job:</strong> {s.data.notesOnJob}
                      </div>
                    )}
                  </>
                )}
                {s.form_type === 'delivery_report' && (
                  <>
                    <div>
                      <strong>Delivery Status:</strong> {s.data.deliveryStatus}
                    </div>
                    {s.data.additionalDetail && (
                      <div className="sm:col-span-2">
                        <strong>Additional Detail:</strong> {s.data.additionalDetail}
                      </div>
                    )}
                    {s.data.remarks && (
                      <div className="sm:col-span-2">
                        <strong>PM Remarks:</strong> {s.data.remarks}
                      </div>
                    )}
                    {s.data.notes && (
                      <div className="sm:col-span-2">
                        <strong>Notes:</strong> {s.data.notes}
                      </div>
                    )}
                  </>
                )}
                {s.form_type === 'field_measurement' && (
                  <>
                    <div>
                      <strong>Field Measure Complete:</strong>{' '}
                      {s.data.fieldMeasureComplete ? 'Yes' : 'No'}
                    </div>
                    {s.data.remarks && (
                      <div className="sm:col-span-2">
                        <strong>PM Remarks:</strong> {s.data.remarks}
                      </div>
                    )}
                  </>
                )}
                {s.form_type === 'pm_cc_purchase' && (
                  <>
                    <div>
                      <strong>Merchant:</strong> {s.data.merchant}
                    </div>
                    <div>
                      <strong>Receipt Total:</strong>{' '}
                      <span className="font-black text-slate-900">
                        ${(Number(s.data.receiptTotal) || 0).toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <strong>Category:</strong> {s.data.category}
                    </div>
                    {s.data.jobExpenseSubcategory && (
                      <div>
                        <strong>Job Expense Subcategory:</strong> {s.data.jobExpenseSubcategory}
                      </div>
                    )}
                  </>
                )}
                {s.form_type === 'cc_purchase' && (
                  <>
                    <div>
                      <strong>Receipt Total:</strong>{' '}
                      <span className="font-black text-slate-900">
                        ${(Number(s.data.receiptTotal) || 0).toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <strong>Category:</strong> {s.data.category}
                    </div>
                    {s.data.vehicle && (
                      <div>
                        <strong>Vehicle:</strong> {s.data.vehicle}
                      </div>
                    )}
                    {s.data.odometer && (
                      <div>
                        <strong>Odometer:</strong> {s.data.odometer}
                      </div>
                    )}
                    {s.data.description && (
                      <div className="sm:col-span-2">
                        <strong>Description:</strong> {s.data.description}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Photos / Receipts */}
              <div className="flex flex-wrap gap-4">
                {renderPhotos('Photos of Completed Work', s.data.photos)}
                {renderPhotos('Delivered Material', s.data.deliveredPhotos)}
                {renderPhotos('Signed Delivery Ticket', s.data.signedTicketPhotos)}
                {renderPhotos('Receipt', s.data.receiptPhotos)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
