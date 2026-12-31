'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Plus,
  RotateCcw,
  Search,
  Upload,
  X,
  CheckCircle2,
  FileText,
  Loader2,
} from 'lucide-react';
import { FormAttachment } from '@/lib/forms/fieldForms';

interface PickerOption {
  id: string;
  label: string;
  sub?: string;
}

function LinkedRecordModal({
  isOpen,
  title,
  placeholder,
  options,
  onSelect,
  onClose,
}: {
  isOpen: boolean;
  title: string;
  placeholder: string;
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
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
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
              placeholder={placeholder}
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

export default function PmCcPurchaseForm() {
  const searchParams = useSearchParams();
  const urlJobId = (searchParams.get('jobId') || '').trim();

  const [purchaserOptions, setPurchaserOptions] = useState<PickerOption[]>([]);
  const [jobOptions, setJobOptions] = useState<PickerOption[]>([]);
  const [coOptions, setCoOptions] = useState<
    Array<PickerOption & { job_id?: string | null }>
  >([]);

  const [purchaser, setPurchaser] = useState('');
  const [merchant, setMerchant] = useState('');
  const [dateOfPurchase, setDateOfPurchase] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [receiptTotal, setReceiptTotal] = useState('');
  const [category, setCategory] = useState<'Job' | 'Vehicle' | 'Office' | ''>('');
  const [comments, setComments] = useState('');
  const [jobSubcategory, setJobSubcategory] = useState<
    'Item(s) to Resell' | 'Supplies' | 'Tools' | ''
  >('');
  const [shippingToWarehouse, setShippingToWarehouse] = useState<'' | 'Yes' | 'No'>('');
  const [selectedJob, setSelectedJob] = useState<PickerOption | null>(null);
  const [associatedWithCo, setAssociatedWithCo] = useState<'' | 'Yes' | 'No'>('');
  const [selectedCo, setSelectedCo] = useState<PickerOption | null>(null);
  const [receiptPhotos, setReceiptPhotos] = useState<FormAttachment[]>([]);

  const [openPicker, setOpenPicker] = useState<
    'purchaser' | 'job' | 'co' | null
  >(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public/forms/options')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const empList: PickerOption[] = (d.purchasers || [])
          .filter((p: any) => String(p?.name || '').trim())
          .map((p: any) => ({ id: p.id || p.name, label: String(p.name).trim() }))
          .sort((a: PickerOption, b: PickerOption) => a.label.localeCompare(b.label));
        setPurchaserOptions(empList);

        const loadedJobs: PickerOption[] = (d.jobs || []).map((j: any) => ({
          id: j.id,
          label: [j.job_number, j.project_name, j.client_company]
            .filter(Boolean)
            .join(' - '),
        }));
        setJobOptions(loadedJobs);
        if (urlJobId) {
          const matchJob = loadedJobs.find((j) => j.id === urlJobId);
          if (matchJob) {
            setCategory('Job');
            setSelectedJob(matchJob);
          }
        }

        setCoOptions(
          (d.changeOrders || []).map((co: any) => ({
            id: co.id,
            job_id: co.job_id,
            label: [co.job_number, co.co_number].filter(Boolean).join('-') || co.id,
            sub: [co.title, co.project_name].filter(Boolean).join(' • ') || undefined,
          }))
        );
      })
      .catch(() => {});
  }, []);

  const filteredCoOptions = useMemo(() => {
    if (!selectedJob) return coOptions;
    const matching = coOptions.filter((co) => co.job_id === selectedJob.id);
    return matching.length > 0 ? matching : coOptions;
  }, [coOptions, selectedJob]);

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
          setReceiptPhotos((prev) => [...prev, data.attachment]);
        } else {
          setErrorMsg(data.error || `Failed to upload ${file.name}`);
        }
      }
    } finally {
      setIsUploading(false);
    }
  };

  const clearForm = () => {
    setPurchaser('');
    setMerchant('');
    setDateOfPurchase(new Date().toISOString().slice(0, 10));
    setReceiptTotal('');
    setCategory('');
    setComments('');
    setJobSubcategory('');
    setShippingToWarehouse('');
    setSelectedJob(null);
    setAssociatedWithCo('');
    setSelectedCo(null);
    setReceiptPhotos([]);
    setErrorMsg(null);
    setSubmittedRef(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!purchaser.trim()) {
      setErrorMsg('Purchaser is required.');
      return;
    }
    if (!merchant.trim()) {
      setErrorMsg('Merchant is required.');
      return;
    }
    if (!dateOfPurchase) {
      setErrorMsg('Date is required.');
      return;
    }
    const totalNum = Number(receiptTotal);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setErrorMsg('Please enter a valid Receipt Total greater than $0.');
      return;
    }
    if (!category) {
      setErrorMsg('Category is required.');
      return;
    }
    if ((category === 'Vehicle' || category === 'Office') && !comments.trim()) {
      setErrorMsg('Comments are required.');
      return;
    }
    if (category === 'Job') {
      if (!jobSubcategory) {
        setErrorMsg('Job Expense Subcategory is required.');
        return;
      }
      if (!selectedJob) {
        setErrorMsg('Job is required.');
        return;
      }
      if (jobSubcategory === 'Item(s) to Resell') {
        if (!shippingToWarehouse) {
          setErrorMsg('Shipping to PPI Warehouse? is required.');
          return;
        }
        if (!associatedWithCo) {
          setErrorMsg('Associated with Change Order? is required.');
          return;
        }
        if (associatedWithCo === 'Yes' && !selectedCo) {
          setErrorMsg('Change Order is required.');
          return;
        }
      }
    }
    if (receiptPhotos.length === 0) {
      setErrorMsg('Please upload your receipt photo or PDF.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/public/forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formType: 'cc_purchase',
          variant: 'pm',
          purchaser: purchaser.trim(),
          merchant: merchant.trim(),
          dateOfPurchase,
          receiptTotal: totalNum,
          category,
          comments: comments.trim(),
          jobSubcategory,
          shippingToWarehouse,
          jobId: selectedJob?.id || null,
          associatedWithCo,
          changeOrderId: selectedCo?.id || null,
          changeOrderLabel: selectedCo?.label || null,
          receiptPhotos,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to submit form.');
        return;
      }
      setSubmittedRef(data.submission?.referenceCode || 'SUBMITTED');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submittedRef) {
    return (
      <div className="min-h-screen bg-white text-slate-900 py-14 px-6">
        <div className="max-w-xl mx-auto border border-slate-200 rounded-xl p-8 text-center space-y-4 shadow-xs">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900">
            Credit Card Purchase Submitted
          </h1>
          <p className="text-xs text-slate-600">
            Reference Code:{' '}
            <span className="font-mono font-bold text-slate-900">{submittedRef}</span>
          </p>
          <button
            type="button"
            onClick={clearForm}
            className="px-5 py-2.5 rounded-lg bg-[#2d3239] hover:bg-black text-white text-xs font-semibold cursor-pointer"
          >
            Submit another response
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 py-8 px-4 sm:px-6 font-sans">
      <div className="max-w-2xl mx-auto">
        {/* Top-left Logo + Form Title */}
        <div className="space-y-4 pb-5 border-b border-slate-200">
          <div className="inline-flex items-center px-2.5 py-1 border border-slate-200 rounded bg-white">
            <span className="text-sm font-black tracking-tight text-[#0d3b66]">
              Partition<span className="text-[#b91c1c]">Plus</span>
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Credit Card Purchase</h1>
        </div>

        <form onSubmit={handleSubmit} className="pt-6 space-y-6 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {/* 1. Purchaser */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Purchaser <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">Who made the purchase?</p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {purchaser ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800">
                  <span>{purchaser}</span>
                  <button
                    type="button"
                    onClick={() => setPurchaser('')}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => setOpenPicker('purchaser')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 shadow-2xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add record</span>
              </button>
            </div>
          </div>

          {/* 2. Merchant */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Merchant <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              From whom will the material ship? Not the brand.
            </p>
            <input
              type="text"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 3. Date */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Date <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Date this purchase was made. This should match the date on the receipt.
            </p>
            <input
              type="date"
              value={dateOfPurchase}
              onChange={(e) => setDateOfPurchase(e.target.value)}
              className="w-52 px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 4. Receipt Total */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Receipt Total <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              This is the total amount spent, including all taxes and fees associated with the purchase. It should exactly match what is on the receipt itself.
            </p>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={receiptTotal}
              onChange={(e) => setReceiptTotal(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 5. Category */}
          <div className="space-y-2">
            <label className="block text-[13px] font-semibold text-slate-900">
              Category <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Choose a primary category for this expense.
            </p>
            <div className="space-y-2 pt-0.5">
              {(['Job', 'Vehicle', 'Office'] as const).map((opt) => (
                <label
                  key={opt}
                  className="flex items-center gap-2.5 cursor-pointer select-none"
                >
                  <input
                    type="radio"
                    name="category"
                    checked={category === opt}
                    onChange={() => {
                      setCategory(opt);
                      if (opt !== 'Job') {
                        setJobSubcategory('');
                        setShippingToWarehouse('');
                        setSelectedJob(null);
                        setAssociatedWithCo('');
                        setSelectedCo(null);
                      } else {
                        setComments('');
                      }
                    }}
                    className="w-4 h-4 text-blue-600 border-slate-300"
                  />
                  <span className="px-2.5 py-0.5 rounded-full bg-[#e8eef7] text-slate-800 text-xs font-medium">
                    {opt}
                  </span>
                </label>
              ))}
              {category && (
                <button
                  type="button"
                  onClick={() => {
                    setCategory('');
                    setComments('');
                    setJobSubcategory('');
                    setShippingToWarehouse('');
                    setSelectedJob(null);
                    setAssociatedWithCo('');
                    setSelectedCo(null);
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Clear selection
                </button>
              )}
            </div>
          </div>

          {/* Conditional: Vehicle or Office -> Comments */}
          {(category === 'Vehicle' || category === 'Office') && (
            <div className="space-y-1.5">
              <label className="block text-[13px] font-semibold text-slate-900">
                Comments <span className="text-rose-600">*</span>
              </label>
              <p className="text-[11px] text-slate-500">Describe your expense.</p>
              <textarea
                rows={3}
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {/* Conditional: Job */}
          {category === 'Job' && (
            <div className="space-y-6">
              {/* Job Expense Subcategory */}
              <div className="space-y-2">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Job Expense Subcategory <span className="text-rose-600">*</span>
                </label>
                <div className="space-y-2 pt-0.5">
                  {(['Item(s) to Resell', 'Supplies', 'Tools'] as const).map((sub) => (
                    <label
                      key={sub}
                      className="flex items-center gap-2.5 cursor-pointer select-none"
                    >
                      <input
                        type="radio"
                        name="jobSubcategory"
                        checked={jobSubcategory === sub}
                        onChange={() => {
                          setJobSubcategory(sub);
                          if (sub !== 'Item(s) to Resell') {
                            setShippingToWarehouse('');
                            setAssociatedWithCo('');
                            setSelectedCo(null);
                          }
                        }}
                        className="w-4 h-4 text-blue-600 border-slate-300"
                      />
                      <span className="px-2.5 py-0.5 rounded-full bg-[#e8eef7] text-slate-800 text-xs font-medium">
                        {sub}
                      </span>
                    </label>
                  ))}
                  {jobSubcategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setJobSubcategory('');
                        setShippingToWarehouse('');
                        setAssociatedWithCo('');
                        setSelectedCo(null);
                      }}
                      className="text-[11px] text-slate-500 hover:text-slate-800 underline cursor-pointer"
                    >
                      Clear selection
                    </button>
                  )}
                </div>
              </div>

              {/* Shipping to PPI Warehouse? (only when Item(s) to Resell) */}
              {jobSubcategory === 'Item(s) to Resell' && (
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Shipping to PPI Warehouse? <span className="text-rose-600">*</span>
                  </label>
                  <div className="flex items-center gap-2 pt-0.5">
                    {(['Yes', 'No'] as const).map((ans) => (
                      <button
                        key={ans}
                        type="button"
                        onClick={() => setShippingToWarehouse(ans)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition cursor-pointer ${
                          shippingToWarehouse === ans
                            ? ans === 'Yes'
                              ? 'bg-[#166534] text-white ring-2 ring-offset-1 ring-[#166534]'
                              : 'bg-[#991b1b] text-white ring-2 ring-offset-1 ring-[#991b1b]'
                            : ans === 'Yes'
                              ? 'bg-[#166534]/85 text-white opacity-60 hover:opacity-100'
                              : 'bg-[#991b1b]/85 text-white opacity-60 hover:opacity-100'
                        }`}
                      >
                        {ans}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Job Picker */}
              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Job <span className="text-rose-600">*</span>
                </label>
                <p className="text-[11px] text-slate-500">
                  What job is this purchase associated with?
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
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setOpenPicker('job')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add job</span>
                  </button>
                </div>
              </div>

              {/* Associated with Change Order? (only when Item(s) to Resell) */}
              {jobSubcategory === 'Item(s) to Resell' && (
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Associated with Change Order? <span className="text-rose-600">*</span>
                  </label>
                  <div className="flex items-center gap-2 pt-0.5">
                    {(['Yes', 'No'] as const).map((ans) => (
                      <button
                        key={ans}
                        type="button"
                        onClick={() => {
                          setAssociatedWithCo(ans);
                          if (ans !== 'Yes') setSelectedCo(null);
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                          associatedWithCo === ans
                            ? 'bg-[#cfdcf0] text-slate-900 ring-2 ring-offset-1 ring-blue-500 font-semibold'
                            : 'bg-[#e8eef7] text-slate-700 hover:bg-[#dce5f4]'
                        }`}
                      >
                        {ans}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Change Order Picker (only when Associated with Change Order? === 'Yes') */}
              {jobSubcategory === 'Item(s) to Resell' && associatedWithCo === 'Yes' && (
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Change Order <span className="text-rose-600">*</span>
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Select the Change Order to associate with this credit card purchase. If you haven&apos;t yet logged a change order, you can do so from &ldquo;Log Change Order&rdquo; link on the IR page.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {selectedCo ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800">
                        <span>{selectedCo.label}</span>
                        <button
                          type="button"
                          onClick={() => setSelectedCo(null)}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setOpenPicker('co')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 shadow-2xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add order</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. Receipt Upload Dropzone */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Receipt <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Photograph your receipt or upload a PDF. It should include a list, with quantities, of the items purchased.
            </p>
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileUpload(e.dataTransfer.files);
              }}
              className="mt-1 flex flex-col items-center justify-center gap-1.5 px-4 py-7 rounded-md border border-dashed border-slate-300 bg-white hover:bg-slate-50/70 text-xs text-slate-500 cursor-pointer transition"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  <span>Uploading receipt...</span>
                </>
              ) : (
                <>
                  <Upload className="w-5 h-5 text-slate-400" />
                  <span>Drop files here or click to browse</span>
                </>
              )}
              <input
                type="file"
                multiple
                accept="image/*,.pdf"
                onChange={(e) => handleFileUpload(e.target.files)}
                className="hidden"
              />
            </label>

            {receiptPhotos.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {receiptPhotos.map((att, idx) => (
                  <div
                    key={`${att.filename}-${idx}`}
                    className="flex items-center justify-between px-3 py-2 rounded-md border border-slate-200 bg-slate-50 text-xs"
                  >
                    <span className="flex items-center gap-2 truncate text-slate-800 font-medium">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{att.filename}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setReceiptPhotos((prev) => prev.filter((_, i) => i !== idx))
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

          {/* Bottom Action Row: Clear form (left) & Submit (right) */}
          <div className="pt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={clearForm}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1b73e8] hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear form</span>
            </button>

            <button
              type="submit"
              disabled={isSubmitting || isUploading}
              className="px-6 py-2.5 rounded-md bg-[#2d3239] hover:bg-black text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Submitting...' : 'Submit'}
            </button>
          </div>
        </form>
      </div>

      {/* Linked Record Pickers */}
      <LinkedRecordModal
        isOpen={openPicker === 'purchaser'}
        title="Select Purchaser"
        placeholder="Search purchaser..."
        options={purchaserOptions}
        onSelect={(opt) => setPurchaser(opt.label)}
        onClose={() => setOpenPicker(null)}
      />
      <LinkedRecordModal
        isOpen={openPicker === 'job'}
        title="Select Job"
        placeholder="Search job number, name, or customer..."
        options={jobOptions}
        onSelect={(opt) => setSelectedJob(opt)}
        onClose={() => setOpenPicker(null)}
      />
      <LinkedRecordModal
        isOpen={openPicker === 'co'}
        title="Select Change Order"
        placeholder="Search change order..."
        options={filteredCoOptions}
        onSelect={(opt) => setSelectedCo(opt)}
        onClose={() => setOpenPicker(null)}
      />
    </div>
  );
}
