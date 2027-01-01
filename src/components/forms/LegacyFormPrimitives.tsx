'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Plus, Search, Upload, X, FileText, Loader2, CheckCircle2, ArrowLeft } from 'lucide-react';
import { FormAttachment } from '@/lib/forms/fieldForms';

export interface LegacyPickerOption {
  id: string;
  label: string;
  sub?: string;
}

export function LegacyLinkedPicker({
  label,
  required,
  helper,
  buttonText = 'Add',
  modalTitle,
  searchPlaceholder = 'Search...',
  options,
  value,
  onChange,
}: {
  label: string;
  required?: boolean;
  helper?: string;
  buttonText?: string;
  modalTitle: string;
  searchPlaceholder?: string;
  options: LegacyPickerOption[];
  value: LegacyPickerOption | null;
  onChange: (opt: LegacyPickerOption | null) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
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

  return (
    <div className="space-y-1.5">
      <label className="block text-[13px] font-semibold text-slate-900">
        {label} {required && <span className="text-rose-600">*</span>}
      </label>
      {helper && <p className="text-[11px] text-slate-500">{helper}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {value ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800">
            <span>{value.label}</span>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-slate-500" />
            <span>{buttonText}</span>
          </button>
        )}
      </div>

      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{modalTitle}</h3>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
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
                  placeholder={searchPlaceholder}
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No matching records found.
                </div>
              ) : (
                filtered.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChange(opt);
                      setIsOpen(false);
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
      )}
    </div>
  );
}

export function LegacyFileUploadField({
  label,
  required,
  helper,
  attachments,
  onChange,
  onError,
}: {
  label: string;
  required?: boolean;
  helper?: string;
  attachments: FormAttachment[];
  onChange: React.Dispatch<React.SetStateAction<FormAttachment[]>>;
  onError?: (msg: string) => void;
}) {
  const [isUploading, setIsUploading] = useState(false);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsUploading(true);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/public/forms/upload', { method: 'POST', body: fd });
        const data = await res.json();
        if (res.ok && data.attachment) {
          onChange((prev) => [...prev, data.attachment]);
        } else {
          onError?.(data.error || `Failed to upload ${file.name}`);
        }
      }
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-[13px] font-semibold text-slate-900">
        {label} {required && <span className="text-rose-600">*</span>}
      </label>
      {helper && <p className="text-[11px] text-slate-500">{helper}</p>}
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleUpload(e.dataTransfer.files);
        }}
        className="mt-1 flex items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50/70 hover:bg-slate-50 px-4 py-5 text-center cursor-pointer transition"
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
          onChange={(e) => handleUpload(e.target.files)}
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
                onClick={() => onChange((prev) => prev.filter((_, i) => i !== idx))}
                className="text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function LegacyFormShell({
  title,
  subtitle,
  showLogo = true,
  children,
}: {
  title: string;
  subtitle?: string;
  showLogo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-white text-slate-900 py-8 px-4 sm:px-6 font-sans">
      <div className="max-w-2xl mx-auto">
        <div className="space-y-3 pb-5 border-b border-slate-200">
          {showLogo && (
            <div className="inline-flex items-center px-2.5 py-1 border border-slate-200 rounded bg-white">
              <span className="text-sm font-black tracking-tight text-[#0d3b66]">
                Partition<span className="text-[#b91c1c]">Plus</span>
              </span>
            </div>
          )}
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className="pt-6">{children}</div>
      </div>
    </div>
  );
}

export function LegacySuccessCard({
  title,
  message,
  onReset,
}: {
  title: string;
  message: string;
  onReset: () => void;
}) {
  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6">
      <div className="max-w-md w-full border border-slate-200 rounded-xl p-8 text-center space-y-4 shadow-sm">
        <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">{title}</h2>
        <p className="text-xs text-slate-600">{message}</p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <Link
            href="/resources"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Internal Resources</span>
          </Link>
          <button
            type="button"
            onClick={onReset}
            className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition cursor-pointer"
          >
            Submit Another
          </button>
        </div>
      </div>
    </div>
  );
}
