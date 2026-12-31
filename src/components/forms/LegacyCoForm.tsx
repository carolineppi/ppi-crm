'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Plus,
  Search,
  Upload,
  X,
  CheckCircle2,
  FileText,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { FormAttachment } from '@/lib/forms/fieldForms';

interface PickerOption {
  id: string;
  label: string;
  sub?: string;
}

function LinkedJobModal({
  isOpen,
  options,
  onSelect,
  onClose,
}: {
  isOpen: boolean;
  options: PickerOption[];
  onSelect: (opt: PickerOption) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (isOpen) setQuery('');
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 120);
    return options
      .filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          (o.sub && o.sub.toLowerCase().includes(q))
      )
      .slice(0, 120);
  }, [options, query]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Select Job</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 border-b border-slate-100">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No matching jobs found.
            </div>
          ) : (
            filtered.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSelect(opt);
                  onClose();
                }}
                className="w-full text-left px-4 py-2.5 hover:bg-slate-50 transition cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-900">{opt.label}</div>
                {opt.sub && <div className="text-[11px] text-slate-500">{opt.sub}</div>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default function LegacyCoForm() {
  const searchParams = useSearchParams();
  const initialJobId = searchParams?.get('jobId') || '';

  const [jobs, setJobs] = useState<any[]>([]);
  const [selectedJob, setSelectedJob] = useState<PickerOption | null>(null);
  const [coPrice, setCoPrice] = useState('');
  const [pocInfo, setPocInfo] = useState('');
  const [briefDescription, setBriefDescription] = useState('');
  const [attachments, setAttachments] = useState<FormAttachment[]>([]);

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdCo, setCreatedCo] = useState<{
    id: string;
    co_number: string;
    job_id: string;
    amount: number;
    type: string;
  } | null>(null);

  useEffect(() => {
    fetch('/api/public/forms/options')
      .then((r) => r.json())
      .then((data) => {
        const loadedJobs = Array.isArray(data.jobs) ? data.jobs : [];
        setJobs(loadedJobs);

        if (initialJobId) {
          const match = loadedJobs.find((j: any) => j.id === initialJobId);
          if (match) {
            setSelectedJob({
              id: match.id,
              label: `${match.job_number ? `${match.job_number} - ` : ''}${match.project_name}`,
              sub: match.client_company || undefined,
            });
          }
        }
      })
      .catch(() => {});
  }, [initialJobId]);

  const jobOptions: PickerOption[] = useMemo(
    () =>
      jobs.map((j) => ({
        id: j.id,
        label: `${j.job_number ? `${j.job_number} - ` : ''}${j.project_name}`,
        sub: j.client_company || undefined,
      })),
    [jobs]
  );

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsUploading(true);
    setErrorMsg(null);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/public/forms/upload', {
          method: 'POST',
          body: fd,
        });
        const data = await res.json();
        if (res.ok && data.attachment) {
          setAttachments((prev) => [...prev, data.attachment]);
        } else {
          setErrorMsg(data.error || `Failed to upload ${file.name}`);
        }
      }
    } finally {
      setIsUploading(false);
    }
  };

  const resetForm = () => {
    setSelectedJob(null);
    setCoPrice('');
    setPocInfo('');
    setBriefDescription('');
    setAttachments([]);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedJob) return setErrorMsg('Please select a Job.');
    if (coPrice.trim() === '' || Number.isNaN(Number(coPrice))) {
      return setErrorMsg('Please enter a valid CO Price.');
    }
    if (!pocInfo.trim()) return setErrorMsg('Please enter CO POC Info.');
    if (!briefDescription.trim()) return setErrorMsg('Please enter a Brief Description.');
    if (attachments.length === 0) {
      return setErrorMsg('Please upload the Change Order document.');
    }

    const numericPrice = Number(coPrice);
    const isDeduction = numericPrice < 0;

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/jobs/${selectedJob.id}/change-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: briefDescription.trim(),
          type: isDeduction ? 'deduction' : 'addition',
          amount: Math.abs(numericPrice),
          status: 'pending',
          pocInfo: pocInfo.trim(),
          attachments,
          submissionSource: 'legacy_form',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to log Change Order');
        return;
      }

      setCreatedCo({
        id: data.changeOrder?.id,
        co_number: data.changeOrder?.co_number,
        job_id: selectedJob.id,
        amount: Number(data.changeOrder?.amount) || 0,
        type: data.changeOrder?.type || 'addition',
      });
    } catch (err: any) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error submitting form');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdCo) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-slate-200 rounded-xl p-8 text-center space-y-4 shadow-sm">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">Change Order Logged</h2>
          <p className="text-xs text-slate-600">
            Created <span className="font-bold text-slate-900">{createdCo.co_number}</span> (
            {createdCo.type === 'deduction' ? '-' : '+'}$
            {createdCo.amount.toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
            ).
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Link
              href={`/jobs/${createdCo.job_id}/change-orders`}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-500 transition"
            >
              <span>View Job Change Orders</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => {
                setCreatedCo(null);
                resetForm();
              }}
              className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition cursor-pointer"
            >
              Submit Another Change Order
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 py-10 px-4 sm:px-6 font-sans">
      <div className="max-w-xl mx-auto">
        <h1 className="text-2xl font-bold text-slate-900 pb-6">Log Change Order</h1>

        <form onSubmit={handleSubmit} className="space-y-6 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {/* 1. Job */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Job <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              What job is this change order associated with?
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {selectedJob ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800">
                  <span>{selectedJob.label}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedJob(null)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsPickerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-slate-500" />
                  <span>Add</span>
                </button>
              )}
            </div>
          </div>

          {/* 2. CO Price */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              CO Price <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              What are we charging or giving back? Negatives are allowed.
            </p>
            <input
              type="number"
              step="0.01"
              value={coPrice}
              onChange={(e) => setCoPrice(e.target.value)}
              className="w-64 max-w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 3. CO POC Info */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              CO POC Info <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={3}
              value={pocInfo}
              onChange={(e) => setPocInfo(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 4. Brief Description */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Brief Description <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              value={briefDescription}
              onChange={(e) => setBriefDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 5. Upload Change Order Document */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Upload Change Order Document <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Attach the Change Order document you send to the customer here.
            </p>
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileUpload(e.dataTransfer.files);
              }}
              className="mt-1 flex items-center justify-center gap-3 rounded-md border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-50 px-4 py-5 text-center cursor-pointer transition"
            >
              {isUploading ? (
                <div className="flex items-center gap-2 text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading file...</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-slate-600">
                  <Upload className="w-4 h-4 text-slate-400" />
                  <span>
                    <span className="font-semibold text-slate-700">Attach file</span> or Drop files here
                  </span>
                </div>
              )}
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files)}
              />
            </label>

            {attachments.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {attachments.map((att, idx) => (
                  <div
                    key={`${att.url}-${idx}`}
                    className="flex items-center justify-between px-3 py-1.5 rounded-md border border-slate-200 bg-white"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-blue-600 hover:underline truncate"
                      >
                        {att.filename}
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Submit */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || isUploading}
              className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
            >
              {isSubmitting ? 'Submitting...' : 'Submit'}
            </button>
          </div>
        </form>
      </div>

      <LinkedJobModal
        isOpen={isPickerOpen}
        options={jobOptions}
        onSelect={(opt) => setSelectedJob(opt)}
        onClose={() => setIsPickerOpen(false)}
      />
    </div>
  );
}
