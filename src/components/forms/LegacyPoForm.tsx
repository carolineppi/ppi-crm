'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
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
  ExternalLink,
} from 'lucide-react';
import { FormAttachment } from '@/lib/forms/fieldForms';
import { LEGACY_ORDER_TYPES } from '@/lib/jobs/poNumber';

interface PickerOption {
  id: string;
  label: string;
  sub?: string;
}

interface LineItemDraft {
  description: string;
  quantity: string;
  unitPrice: string;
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

const createEmptyLineItems = (count: number): LineItemDraft[] =>
  Array.from({ length: count }, () => ({
    description: '',
    quantity: '',
    unitPrice: '',
  }));

export default function LegacyPoForm() {
  const searchParams = useSearchParams();
  const initialJobId = searchParams?.get('jobId') || '';

  const [jobs, setJobs] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [changeOrders, setChangeOrders] = useState<any[]>([]);

  const [selectedJob, setSelectedJob] = useState<PickerOption | null>(null);
  const [selectedSupplier, setSelectedSupplier] = useState<PickerOption | null>(null);
  const [associatedWithCo, setAssociatedWithCo] = useState<'Yes' | 'No' | ''>('');
  const [selectedCo, setSelectedCo] = useState<PickerOption | null>(null);
  const [orderType, setOrderType] = useState<string>('');
  const [shippingDestination, setShippingDestination] = useState<'PPI Warehouse' | 'Other Address'>('PPI Warehouse');
  const [otherShippingAddress, setOtherShippingAddress] = useState('');
  const [jobLocationDetails, setJobLocationDetails] = useState('');
  const [callAheadType, setCallAheadType] = useState<'PPI Warehouse' | 'Other'>('PPI Warehouse');
  const [callAheadContactInput, setCallAheadContactInput] = useState('');
  const [attachments, setAttachments] = useState<FormAttachment[]>([]);
  const [lineItemCount, setLineItemCount] = useState<number>(1);
  const [lineItems, setLineItems] = useState<LineItemDraft[]>(createEmptyLineItems(1));
  const [taxAmount, setTaxAmount] = useState('');
  const [freightAmount, setFreightAmount] = useState('');
  const [otherAdjustment, setOtherAdjustment] = useState('');
  const [comments, setComments] = useState('');

  const [pickerModal, setPickerModal] = useState<'job' | 'supplier' | 'co' | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdPo, setCreatedPo] = useState<{
    id: string;
    po_number: string;
    job_id: string;
    total_cost: number;
  } | null>(null);

  useEffect(() => {
    fetch('/api/public/forms/options')
      .then((r) => r.json())
      .then((data) => {
        const loadedJobs = Array.isArray(data.jobs) ? data.jobs : [];
        const loadedSuppliers = Array.isArray(data.suppliers) ? data.suppliers : [];
        const loadedCos = Array.isArray(data.changeOrders) ? data.changeOrders : [];
        setJobs(loadedJobs);
        setSuppliers(loadedSuppliers);
        setChangeOrders(loadedCos);

        if (initialJobId) {
          const match = loadedJobs.find((j: any) => j.id === initialJobId);
          if (match) {
            setSelectedJob({
              id: match.id,
              label: `${match.job_number ? `${match.job_number} — ` : ''}${match.project_name}`,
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
        label: `${j.job_number ? `${j.job_number} — ` : ''}${j.project_name}`,
        sub: j.client_company || undefined,
      })),
    [jobs]
  );

  const supplierOptions: PickerOption[] = useMemo(
    () =>
      suppliers.map((s) => ({
        id: s.id,
        label: s.name,
      })),
    [suppliers]
  );

  const coOptions: PickerOption[] = useMemo(() => {
    const filtered = selectedJob
      ? changeOrders.filter((co) => co.job_id === selectedJob.id)
      : changeOrders;
    return filtered.map((co) => ({
      id: co.id,
      label: `${co.co_number || 'CO'}${co.title ? ` — ${co.title}` : ''}`,
      sub: co.job_number ? `${co.job_number} · ${co.project_name || ''}` : co.project_name || undefined,
    }));
  }, [changeOrders, selectedJob]);

  const handleLineItemCountChange = (nextCount: number) => {
    setLineItemCount(nextCount);
    setLineItems((prev) => {
      if (nextCount <= prev.length) return prev.slice(0, nextCount);
      return [...prev, ...createEmptyLineItems(nextCount - prev.length)];
    });
  };

  const updateLineItem = (idx: number, field: keyof LineItemDraft, value: string) => {
    setLineItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  };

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

  const clearForm = () => {
    setSelectedJob(null);
    setSelectedSupplier(null);
    setAssociatedWithCo('');
    setSelectedCo(null);
    setOrderType('');
    setShippingDestination('PPI Warehouse');
    setOtherShippingAddress('');
    setJobLocationDetails('');
    setCallAheadType('PPI Warehouse');
    setCallAheadContactInput('');
    setAttachments([]);
    setLineItemCount(1);
    setLineItems(createEmptyLineItems(1));
    setTaxAmount('');
    setFreightAmount('');
    setOtherAdjustment('');
    setComments('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedJob) return setErrorMsg('Please select a Job.');
    if (!selectedSupplier) return setErrorMsg('Please select a Supplier.');
    if (!associatedWithCo) return setErrorMsg('Please indicate whether this is associated with a Change Order.');
    if (associatedWithCo === 'Yes' && !selectedCo) return setErrorMsg('Please select a Change Order.');
    if (!orderType) return setErrorMsg('Please select an Order Type.');
    if (shippingDestination === 'Other Address' && !otherShippingAddress.trim()) {
      return setErrorMsg('Please enter the Other Shipping Address Input.');
    }
    if (callAheadType === 'Other' && !callAheadContactInput.trim()) {
      return setErrorMsg('Please provide a Delivery/Call Ahead Contact name and phone number.');
    }
    if (attachments.length === 0) {
      return setErrorMsg('Please upload at least one quote, acknowledgement, or document.');
    }

    for (let i = 0; i < lineItems.length; i++) {
      const it = lineItems[i];
      if (!it.description.trim()) return setErrorMsg(`Please enter Line Item ${i + 1} Description.`);
      if (it.quantity === '' || Number.isNaN(Number(it.quantity))) {
        return setErrorMsg(`Please enter Line Item ${i + 1} Quantity (#).`);
      }
      if (it.unitPrice === '' || Number.isNaN(Number(it.unitPrice))) {
        return setErrorMsg(`Please enter Line Item ${i + 1} Unit Price ($).`);
      }
    }

    if (taxAmount === '' || Number.isNaN(Number(taxAmount))) {
      return setErrorMsg('Please enter Tax ($) (enter 0 if unknown or none).');
    }
    if (freightAmount === '' || Number.isNaN(Number(freightAmount))) {
      return setErrorMsg('Please enter Shipping/Freight ($) (enter 0 if unknown or none).');
    }
    if (otherAdjustment === '' || Number.isNaN(Number(otherAdjustment))) {
      return setErrorMsg('Please enter Other Adjustment ($) (enter 0 if none).');
    }

    setIsSubmitting(true);
    try {
      const normalizedItems = lineItems.map((it, idx) => ({
        description: it.description.trim(),
        quantity: Number(it.quantity) || 0,
        unitCost: Number(it.unitPrice) || 0,
        sourceLineNumber: idx + 1,
        sourceChangeOrderId: associatedWithCo === 'Yes' && selectedCo ? selectedCo.id : null,
      }));

      const res = await fetch(`/api/jobs/${selectedJob.id}/purchase-orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplierId: selectedSupplier.id,
          vendor: selectedSupplier.label,
          status: 'ordered',
          orderDate: new Date().toISOString().slice(0, 10),
          orderType,
          changeOrderId: associatedWithCo === 'Yes' && selectedCo ? selectedCo.id : null,
          shippingDestination,
          shippingAddress:
            shippingDestination === 'Other Address' ? otherShippingAddress.trim() : 'PPI Warehouse',
          jobLocationDetails:
            shippingDestination === 'Other Address' ? jobLocationDetails.trim() || null : null,
          callAheadContact:
            callAheadType === 'Other' ? callAheadContactInput.trim() : 'PPI Warehouse',
          taxAmount: Number(taxAmount) || 0,
          freightAmount: Number(freightAmount) || 0,
          otherAdjustmentAmount: Number(otherAdjustment) || 0,
          attachments,
          items: normalizedItems,
          notes: comments.trim() || null,
          submissionSource: 'legacy_form',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to submit Purchase Order');
        return;
      }

      setCreatedPo({
        id: data.purchaseOrder?.id,
        po_number: data.purchaseOrder?.po_number,
        job_id: selectedJob.id,
        total_cost: Number(data.purchaseOrder?.total_cost) || 0,
      });
    } catch (err: any) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error submitting form');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdPo) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-slate-200 rounded-xl p-8 text-center space-y-4 shadow-sm">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h2 className="text-xl font-bold text-slate-900">Purchase Order Submitted</h2>
          <p className="text-xs text-slate-600">
            Created PO <span className="font-bold text-slate-900">{createdPo.po_number}</span> for{' '}
            <span className="font-bold text-slate-900">
              ${createdPo.total_cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            . It is now live in the job PO list and Warehouse Receiving.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Link
              href={`/jobs/${createdPo.job_id}/purchase-orders`}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 transition"
            >
              <span>View Job POs</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => {
                setCreatedPo(null);
                clearForm();
              }}
              className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition cursor-pointer"
            >
              Submit Another PO
            </button>
          </div>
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
          <h1 className="text-2xl font-bold text-slate-900">Purchase Order</h1>
        </div>

        <form onSubmit={handleSubmit} className="pt-6 space-y-6 text-xs">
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
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {selectedJob ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800">
                  <span>{selectedJob.label}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedJob(null);
                      setSelectedCo(null);
                    }}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setPickerModal('job')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-slate-500" />
                  <span>Add job</span>
                </button>
              )}
            </div>
          </div>

          {/* 2. Supplier */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Supplier <span className="text-rose-600">*</span>
            </label>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {selectedSupplier ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-800">
                  <span>{selectedSupplier.label}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedSupplier(null)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setPickerModal('supplier')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-slate-500" />
                  <span>Add record</span>
                </button>
              )}
            </div>
          </div>

          {/* 3. Associated with Change Order? */}
          <div className="space-y-2">
            <label className="block text-[13px] font-semibold text-slate-900">
              Associated with Change Order? <span className="text-rose-600">*</span>
            </label>
            <div className="flex items-center gap-3">
              {(['Yes', 'No'] as const).map((opt) => (
                <label
                  key={opt}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs cursor-pointer transition ${
                    associatedWithCo === opt
                      ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="associatedWithCo"
                    value={opt}
                    checked={associatedWithCo === opt}
                    onChange={() => {
                      setAssociatedWithCo(opt);
                      if (opt === 'No') setSelectedCo(null);
                    }}
                    className="accent-blue-600"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Conditional Change Orders */}
          {associatedWithCo === 'Yes' && (
            <div className="space-y-1.5 pl-3 border-l-2 border-blue-200">
              <label className="block text-[13px] font-semibold text-slate-900">
                Change Orders <span className="text-rose-600">*</span>
              </label>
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
                ) : (
                  <button
                    type="button"
                    onClick={() => setPickerModal('co')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-slate-500" />
                    <span>Add order</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 4. Order Type */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Order Type <span className="text-rose-600">*</span>
            </label>
            <select
              value={orderType}
              onChange={(e) => setOrderType(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Select an option</option>
              {LEGACY_ORDER_TYPES.map((ot) => (
                <option key={ot} value={ot}>
                  {ot}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Shipping Address */}
          <div className="space-y-2">
            <label className="block text-[13px] font-semibold text-slate-900">
              Shipping Address <span className="text-rose-600">*</span>
            </label>
            <div className="flex items-center gap-3">
              {(['PPI Warehouse', 'Other Address'] as const).map((opt) => (
                <label
                  key={opt}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs cursor-pointer transition ${
                    shippingDestination === opt
                      ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="shippingDestination"
                    value={opt}
                    checked={shippingDestination === opt}
                    onChange={() => setShippingDestination(opt)}
                    className="accent-blue-600"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Conditional Other Shipping Address + Job Location Details */}
          {shippingDestination === 'Other Address' && (
            <div className="space-y-4 pl-3 border-l-2 border-blue-200">
              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Other Shipping Address Input <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={otherShippingAddress}
                  onChange={(e) => setOtherShippingAddress(e.target.value)}
                  placeholder="Enter full shipping address..."
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Job Location Details
                </label>
                <textarea
                  rows={2}
                  value={jobLocationDetails}
                  onChange={(e) => setJobLocationDetails(e.target.value)}
                  placeholder="Receiving dock, gate code, or delivery instructions..."
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          )}

          {/* 6. Call Ahead / Delivery Contact */}
          <div className="space-y-2">
            <label className="block text-[13px] font-semibold text-slate-900">
              Call Ahead / Delivery Contact <span className="text-rose-600">*</span>
            </label>
            <div className="flex items-center gap-3">
              {(['PPI Warehouse', 'Other'] as const).map((opt) => (
                <label
                  key={opt}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs cursor-pointer transition ${
                    callAheadType === opt
                      ? 'border-blue-600 bg-blue-50 text-blue-900 font-semibold'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="callAheadType"
                    value={opt}
                    checked={callAheadType === opt}
                    onChange={() => setCallAheadType(opt)}
                    className="accent-blue-600"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Conditional Delivery/Call Ahead Contact */}
          {callAheadType === 'Other' && (
            <div className="space-y-1.5 pl-3 border-l-2 border-blue-200">
              <label className="block text-[13px] font-semibold text-slate-900">
                Delivery/Call Ahead Contact <span className="text-rose-600">*</span>
              </label>
              <p className="text-[11px] text-slate-500">Provide a name and phone number.</p>
              <input
                type="text"
                value={callAheadContactInput}
                onChange={(e) => setCallAheadContactInput(e.target.value)}
                placeholder="Name and phone number"
                className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {/* 7. File Upload */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              File Upload <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Upload your quote, order acknowledgement, receipt, or other document listing materials you expect to receive.
            </p>
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleFileUpload(e.dataTransfer.files);
              }}
              className="mt-1 flex flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-slate-200 bg-slate-50/70 hover:bg-slate-50 px-4 py-6 text-center cursor-pointer transition"
            >
              {isUploading ? (
                <div className="flex items-center gap-2 text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading file...</span>
                </div>
              ) : (
                <>
                  <Upload className="w-5 h-5 text-slate-400" />
                  <span className="text-xs font-medium text-slate-600">
                    Drop files here or <span className="text-blue-600 underline">click to browse</span>
                  </span>
                </>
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

          {/* 8. Number of Line Items (#) */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Number of Line Items (#) <span className="text-rose-600">*</span>
            </label>
            <select
              value={lineItemCount}
              onChange={(e) => handleLineItemCountChange(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          {/* Dynamic Line Item Groups */}
          <div className="space-y-4">
            {lineItems.map((item, idx) => (
              <div
                key={idx}
                className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 space-y-3"
              >
                <div className="space-y-1">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Line Item {idx + 1} Description <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) => updateLineItem(idx, 'description', e.target.value)}
                    placeholder={`Item ${idx + 1} description`}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[13px] font-semibold text-slate-900">
                      Line Item {idx + 1} Quantity (#) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={item.quantity}
                      onChange={(e) => updateLineItem(idx, 'quantity', e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[13px] font-semibold text-slate-900">
                      Line Item {idx + 1} Unit Price ($) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={item.unitPrice}
                      onChange={(e) => updateLineItem(idx, 'unitPrice', e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* 9. Tax ($) */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Tax ($) <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">Enter 0 if unknown, or none.</p>
            <input
              type="number"
              step="0.01"
              value={taxAmount}
              onChange={(e) => setTaxAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 10. Shipping/Freight ($) */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Shipping/Freight ($) <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">Enter 0 if unknown, or none.</p>
            <input
              type="number"
              step="0.01"
              value={freightAmount}
              onChange={(e) => setFreightAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 11. Other Adjustment ($) */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Other Adjustment ($) <span className="text-rose-600">*</span>
            </label>
            <p className="text-[11px] text-slate-500">Enter 0 if none.</p>
            <input
              type="number"
              step="0.01"
              value={otherAdjustment}
              onChange={(e) => setOtherAdjustment(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* 12. Comments or Special Instructions */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Comments or Special Instructions
            </label>
            <textarea
              rows={3}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Bottom Action Row */}
          <div className="pt-4 flex items-center justify-between border-t border-slate-100">
            <button
              type="button"
              onClick={clearForm}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear form</span>
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isUploading}
              className="px-5 py-2 rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
            >
              {isSubmitting ? 'Submitting...' : 'Submit'}
            </button>
          </div>
        </form>
      </div>

      {/* Linked Record Pickers */}
      <LinkedRecordModal
        isOpen={pickerModal === 'job'}
        title="Select Job"
        placeholder="Search by job number or project name..."
        options={jobOptions}
        onSelect={(opt) => {
          setSelectedJob(opt);
          setSelectedCo(null);
        }}
        onClose={() => setPickerModal(null)}
      />
      <LinkedRecordModal
        isOpen={pickerModal === 'supplier'}
        title="Select Supplier"
        placeholder="Search suppliers..."
        options={supplierOptions}
        onSelect={(opt) => setSelectedSupplier(opt)}
        onClose={() => setPickerModal(null)}
      />
      <LinkedRecordModal
        isOpen={pickerModal === 'co'}
        title="Select Change Order"
        placeholder="Search change orders..."
        options={coOptions}
        onSelect={(opt) => setSelectedCo(opt)}
        onClose={() => setPickerModal(null)}
      />
    </div>
  );
}
