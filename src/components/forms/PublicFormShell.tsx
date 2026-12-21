'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  Trash2,
  FileText,
  AlertTriangle,
} from 'lucide-react';
import {
  FieldFormType,
  FormAttachment,
  PublicFormOptions,
} from '@/lib/forms/fieldForms';

export function usePublicFormOptions() {
  const [options, setOptions] = useState<PublicFormOptions>({
    jobs: [],
    tickets: [],
    people: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/public/forms/options')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setOptions({
            jobs: Array.isArray(d.jobs) ? d.jobs : [],
            tickets: Array.isArray(d.tickets) ? d.tickets : [],
            people: Array.isArray(d.people) ? d.people : [],
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return { options, loading };
}

interface PublicFormShellProps {
  title: string;
  subtitle: string;
  accentClass?: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}

export function PublicFormShell({
  title,
  subtitle,
  accentClass = 'from-slate-900 to-slate-800',
  icon,
  children,
}: PublicFormShellProps) {
  return (
    <div className="min-h-screen bg-slate-100 py-4 px-3 sm:py-8 sm:px-6 -mx-4 sm:-mx-6 lg:-mx-8 -my-8">
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <Link
            href="/forms"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Forms</span>
          </Link>
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            Partition Plus
          </span>
        </div>

        <div className={`rounded-2xl bg-gradient-to-r ${accentClass} text-white p-5 shadow-lg`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              {icon}
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black tracking-tight">{title}</h1>
              <p className="text-xs text-white/80 mt-0.5">{subtitle}</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6">
          {children}
        </div>
      </div>
    </div>
  );
}

export function FormSuccessCard({
  title,
  referenceCode,
  receiptEmail,
  onReset,
}: {
  title: string;
  referenceCode: string;
  receiptEmail?: string;
  onReset: () => void;
}) {
  return (
    <div className="text-center py-6 space-y-4">
      <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
        <CheckCircle2 className="w-8 h-8" />
      </div>
      <div className="space-y-1">
        <h2 className="text-lg font-black text-slate-900">{title} Submitted!</h2>
        <p className="text-xs text-slate-500">
          Reference #: <strong className="font-mono text-slate-900">{referenceCode}</strong>
        </p>
        {receiptEmail && (
          <p className="text-[11px] text-slate-500">
            Receipt email recorded: <strong>{receiptEmail}</strong>
          </p>
        )}
      </div>
      <div className="flex flex-col sm:flex-row gap-2 justify-center pt-2">
        <button
          type="button"
          onClick={onReset}
          className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
        >
          Submit Another
        </button>
        <Link
          href="/forms"
          className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
        >
          Back to Forms Menu
        </Link>
      </div>
    </div>
  );
}

export function FormErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  );
}

export function YesNoToggle({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-bold text-slate-800">{label}</label>
      {hint && <p className="text-[11px] text-slate-500 -mt-1">{hint}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
            value
              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          Yes
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
            !value
              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          No
        </button>
      </div>
    </div>
  );
}

export function PersonInputField({
  label,
  value,
  onChange,
  people,
  placeholder = 'Select or type name...',
  required = true,
  listId,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  people: Array<{ id: string; name: string }>;
  placeholder?: string;
  required?: boolean;
  listId: string;
}) {
  return (
    <div className="space-y-1">
      <label className="block text-xs font-bold text-slate-800">
        {label} {required && <span className="text-rose-600">*</span>}
      </label>
      <input
        type="text"
        list={listId}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
      />
      <datalist id={listId}>
        {people.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
    </div>
  );
}

export function PhotoUploadField({
  label,
  formType,
  files,
  onChange,
  required = false,
  allowPdf = false,
  multiple = true,
  helperText,
}: {
  label: string;
  formType: FieldFormType;
  files: FormAttachment[];
  onChange: (next: FormAttachment[]) => void;
  required?: boolean;
  allowPdf?: boolean;
  multiple?: boolean;
  helperText?: string;
}) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    setIsUploading(true);
    setUploadError(null);
    const uploaded: FormAttachment[] = [];

    try {
      for (const file of selected) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('formType', formType);
        const res = await fetch('/api/public/forms/upload', {
          method: 'POST',
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.attachment) {
          setUploadError(data.error || `Failed to upload ${file.name}.`);
          continue;
        }
        uploaded.push(data.attachment);
      }
      if (uploaded.length > 0) {
        onChange(multiple ? [...files, ...uploaded] : uploaded.slice(-1));
      }
    } catch {
      setUploadError('Network error uploading photo.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-bold text-slate-800">
        {label} {required && <span className="text-rose-600">*</span>}
      </label>
      {helperText && <p className="text-[11px] text-slate-500 -mt-1">{helperText}</p>}

      <label className="flex flex-col items-center justify-center gap-1.5 border-2 border-dashed border-slate-300 hover:border-slate-500 bg-slate-50 rounded-xl p-4 cursor-pointer transition text-center">
        {isUploading ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin text-slate-600" />
            <span className="text-xs font-bold text-slate-600">Uploading...</span>
          </>
        ) : (
          <>
            <Camera className="w-5 h-5 text-slate-500" />
            <span className="text-xs font-bold text-slate-700">
              Tap to take photo or choose {allowPdf ? 'image / PDF' : 'image(s)'}
            </span>
          </>
        )}
        <input
          type="file"
          accept={allowPdf ? 'image/*,application/pdf' : 'image/*'}
          multiple={multiple}
          disabled={isUploading}
          onChange={handleFilesSelected}
          className="hidden"
        />
      </label>

      {uploadError && (
        <p className="text-[11px] font-semibold text-rose-700">{uploadError}</p>
      )}

      {files.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {files.map((f, idx) => {
            const isPdf =
              f.contentType === 'application/pdf' || /\.pdf$/i.test(f.filename);
            return (
              <div
                key={`${f.url}-${idx}`}
                className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-50 group"
              >
                {isPdf ? (
                  <a
                    href={f.url}
                    target="_blank"
                    rel="noreferrer"
                    className="h-20 flex flex-col items-center justify-center gap-1 p-2 text-[10px] font-bold text-slate-700"
                  >
                    <FileText className="w-5 h-5 text-rose-600" />
                    <span className="truncate w-full text-center">{f.filename}</span>
                  </a>
                ) : (
                  <a href={f.url} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={f.url}
                      alt={f.filename}
                      className="w-full h-20 object-cover"
                    />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onChange(files.filter((_, i) => i !== idx))}
                  className="absolute top-1 right-1 p-1 rounded-full bg-slate-900/80 text-white hover:bg-rose-600 cursor-pointer"
                  title="Remove"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
