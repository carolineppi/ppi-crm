'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  X,
  Printer,
  Save,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import AirtablePinkSidebar from '@/components/forms/AirtablePinkSidebar';
import PurchaseOrderPrintModal from '@/components/PurchaseOrderPrintModal';
import {
  LegacyFileUploadField,
  LegacyLinkedPicker,
  LegacyPickerOption,
} from '@/components/forms/LegacyFormPrimitives';
import { LEGACY_ORDER_TYPES } from '@/lib/jobs/poNumber';
import { FormAttachment } from '@/lib/forms/fieldForms';
import { parseWarehouseMetaFromRow } from '@/lib/warehouse/poLifecycle';

function fmtMoney(n: number | null | undefined): string {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${d
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    .toLowerCase()
    .replace(' ', '')}`;
}

interface EditableItem {
  description: string;
  quantity: string;
  unitCost: string;
}

export default function LegacyEditPoPage() {
  const [pos, setPos] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [changeOrders, setChangeOrders] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);

  // Editable form state
  const [vendor, setVendor] = useState('');
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [lineItemCount, setLineItemCount] = useState<number>(1);
  const [orderType, setOrderType] = useState('');
  const [attachments, setAttachments] = useState<FormAttachment[]>([]);
  const [relatedToCo, setRelatedToCo] = useState<'Yes' | 'No'>('No');
  const [selectedCo, setSelectedCo] = useState<LegacyPickerOption | null>(null);
  const [shippingDest, setShippingDest] = useState<'PPI Warehouse' | 'Other Address'>('PPI Warehouse');
  const [otherShippingAddr, setOtherShippingAddr] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [deliveryContactType, setDeliveryContactType] = useState<'PPI Warehouse' | 'Other'>('PPI Warehouse');
  const [deliveryContactInput, setDeliveryContactInput] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<EditableItem[]>([{ description: '', quantity: '1', unitCost: '0' }]);
  const [taxAmount, setTaxAmount] = useState('0');
  const [freightAmount, setFreightAmount] = useState('0');
  const [otherAdjustment, setOtherAdjustment] = useState('0');

  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

  const loadPos = useCallback(async (q: string) => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ pageSize: '80' });
      if (q.trim()) params.set('search', q.trim());
      const res = await fetch(`/api/legacy/pos?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.purchaseOrders)) {
        setPos(data.purchaseOrders);
        if (Array.isArray(data.suppliers)) setSuppliers(data.suppliers);
        setSelectedPoId((prev) => {
          if (prev && data.purchaseOrders.some((p: any) => p.id === prev)) return prev;
          return data.purchaseOrders[0]?.id || null;
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadPos(search);
    }, 200);
    return () => clearTimeout(t);
  }, [search, loadPos]);

  useEffect(() => {
    fetch('/api/public/forms/options')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.changeOrders)) setChangeOrders(d.changeOrders);
      })
      .catch(() => {});
  }, []);

  const selectedPo = useMemo(
    () => pos.find((p) => p.id === selectedPoId) || null,
    [pos, selectedPoId]
  );

  // Sync form state whenever selectedPo changes
  useEffect(() => {
    if (!selectedPo) return;
    setVendor(selectedPo.vendor || '');
    setSupplierId(selectedPo.supplier_id || null);
    setOrderType(selectedPo.order_type || 'Initial Order (No Suffix on PO #)');
    setAttachments(Array.isArray(selectedPo.attachments) ? selectedPo.attachments : []);

    const hasCo = Boolean(selectedPo.change_order_id);
    setRelatedToCo(hasCo ? 'Yes' : 'No');
    if (hasCo) {
      const coMatch = changeOrders.find((c) => c.id === selectedPo.change_order_id);
      setSelectedCo(
        coMatch
          ? {
              id: coMatch.id,
              label: `${coMatch.co_number || 'CO'}${coMatch.title ? ` - ${coMatch.title}` : ''}`,
            }
          : { id: selectedPo.change_order_id, label: 'Linked Change Order' }
      );
    } else {
      setSelectedCo(null);
    }

    const isOtherShip =
      selectedPo.shipping_destination === 'Other Address' ||
      (selectedPo.shipping_address && selectedPo.shipping_address !== 'PPI Warehouse');
    setShippingDest(isOtherShip ? 'Other Address' : 'PPI Warehouse');
    setOtherShippingAddr(
      isOtherShip ? selectedPo.shipping_address || '' : ''
    );
    setExpectedDeliveryDate(selectedPo.expected_delivery_date || '');

    const isOtherContact =
      Boolean(selectedPo.call_ahead_contact) && selectedPo.call_ahead_contact !== 'PPI Warehouse';
    setDeliveryContactType(isOtherContact ? 'Other' : 'PPI Warehouse');
    setDeliveryContactInput(isOtherContact ? selectedPo.call_ahead_contact || '' : '');

    const { plainNotes } = parseWarehouseMetaFromRow(selectedPo);
    setNotes(plainNotes || '');

    const rawItems = Array.isArray(selectedPo.items) ? selectedPo.items : [];
    const count = Math.max(1, Math.min(12, rawItems.length || 1));
    setLineItemCount(count);
    setItems(
      Array.from({ length: count }, (_, idx) => {
        const it = rawItems[idx];
        return {
          description: it ? String(it.description || '') : '',
          quantity: it ? String(it.quantity ?? 1) : '1',
          unitCost: it ? String(it.unitCost ?? 0) : '0',
        };
      })
    );

    setTaxAmount(String(selectedPo.tax_amount ?? 0));
    setFreightAmount(String(selectedPo.freight_amount ?? 0));
    setOtherAdjustment(String(selectedPo.other_adjustment_amount ?? 0));
    setErrorMsg(null);
    setSaveNotice(null);
  }, [selectedPo, changeOrders]);

  const handleLineCountChange = (nextCount: number) => {
    setLineItemCount(nextCount);
    setItems((prev) => {
      if (nextCount <= prev.length) return prev.slice(0, nextCount);
      return [
        ...prev,
        ...Array.from({ length: nextCount - prev.length }, () => ({
          description: '',
          quantity: '1',
          unitCost: '0',
        })),
      ];
    });
  };

  const updateItem = (idx: number, field: keyof EditableItem, val: string) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
  };

  const coOptions: LegacyPickerOption[] = useMemo(() => {
    const jobId = selectedPo?.job_id;
    const filtered = jobId ? changeOrders.filter((c) => c.job_id === jobId) : changeOrders;
    return filtered.map((c) => ({
      id: c.id,
      label: `${c.co_number || 'CO'}${c.title ? ` - ${c.title}` : ''}`,
      sub: c.job_number || undefined,
    }));
  }, [changeOrders, selectedPo?.job_id]);

  const subtotal = items.reduce(
    (s, it) => s + (Number(it.quantity) || 0) * (Number(it.unitCost) || 0),
    0
  );
  const grandTotal =
    subtotal +
    (Number(taxAmount) || 0) +
    (Number(freightAmount) || 0) +
    (Number(otherAdjustment) || 0);

  const handleSave = async () => {
    if (!selectedPo) return;
    setIsSaving(true);
    setErrorMsg(null);
    setSaveNotice(null);
    try {
      const normalizedItems = items
        .filter((it) => it.description.trim() !== '')
        .map((it, idx) => ({
          description: it.description.trim(),
          quantity: Number(it.quantity) || 0,
          unitCost: Number(it.unitCost) || 0,
          sourceLineNumber: idx + 1,
        }));

      const res = await fetch(`/api/jobs/${selectedPo.job_id}/purchase-orders`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          poId: selectedPo.id,
          vendor,
          supplierId,
          orderType,
          attachments,
          changeOrderId: relatedToCo === 'Yes' && selectedCo ? selectedCo.id : null,
          shippingDestination: shippingDest,
          shippingAddress:
            shippingDest === 'Other Address' ? otherShippingAddr.trim() : 'PPI Warehouse',
          expectedDeliveryDate: expectedDeliveryDate || null,
          callAheadContact:
            deliveryContactType === 'Other' ? deliveryContactInput.trim() : 'PPI Warehouse',
          notes: notes.trim() || null,
          items: normalizedItems,
          taxAmount: Number(taxAmount) || 0,
          freightAmount: Number(freightAmount) || 0,
          otherAdjustmentAmount: Number(otherAdjustment) || 0,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Failed to save PO');
        return;
      }
      setSaveNotice('Saved PO changes.');
      await loadPos(search);
      setTimeout(() => setSaveNotice(null), 3500);
    } finally {
      setIsSaving(false);
    }
  };

  const matchedSupplier = useMemo(() => {
    if (!selectedPo) return undefined;
    return suppliers.find(
      (s) =>
        (supplierId && s.id === supplierId) ||
        (vendor && s.name.toLowerCase() === vendor.toLowerCase())
    );
  }, [suppliers, supplierId, vendor, selectedPo]);

  const printablePo = useMemo(() => {
    if (!selectedPo) return null;
    return {
      ...selectedPo,
      vendor,
      order_type: orderType,
      shipping_destination: shippingDest,
      shipping_address: shippingDest === 'Other Address' ? otherShippingAddr : 'PPI Warehouse',
      expected_delivery_date: expectedDeliveryDate || null,
      call_ahead_contact:
        deliveryContactType === 'Other' ? deliveryContactInput : 'PPI Warehouse',
      notes,
      items: items
        .filter((it) => it.description.trim() !== '')
        .map((it) => ({
          description: it.description,
          quantity: Number(it.quantity) || 0,
          unitCost: Number(it.unitCost) || 0,
        })),
      tax_amount: Number(taxAmount) || 0,
      freight_amount: Number(freightAmount) || 0,
      other_adjustment_amount: Number(otherAdjustment) || 0,
      total_cost: grandTotal,
    };
  }, [
    selectedPo,
    vendor,
    orderType,
    shippingDest,
    otherShippingAddr,
    expectedDeliveryDate,
    deliveryContactType,
    deliveryContactInput,
    notes,
    items,
    taxAmount,
    freightAmount,
    otherAdjustment,
    grandTotal,
  ]);

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col lg:flex-row font-sans">
      <AirtablePinkSidebar />

      {/* Middle POs List */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-screen">
        <div className="px-4 py-3.5 border-b border-slate-200">
          <h1 className="text-sm font-bold text-slate-900">POs</h1>
        </div>
        <div className="px-3 py-2.5 border-b border-slate-200">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search PO #, vendor..."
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

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-64 lg:max-h-none">
          {isLoading ? (
            <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading POs...</span>
            </div>
          ) : pos.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No POs found</div>
          ) : (
            pos.map((p) => {
              const active = p.id === selectedPoId;
              const jobSummary = p.job
                ? [p.job.job_number, p.job.project_name, p.job.client_company]
                    .filter(Boolean)
                    .join(' - ')
                : '—';
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPoId(p.id)}
                  className={`w-full text-left px-3.5 py-2.5 transition cursor-pointer ${
                    active ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{p.po_number}</div>
                  <div className="text-[11px] text-slate-600 truncate">{jobSummary}</div>
                  {p.job?.project_manager && (
                    <div className="text-[11px] text-slate-500">{p.job.project_manager}</div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Edit PO Workspace */}
      <main className="flex-1 min-w-0 bg-white overflow-y-auto lg:max-h-screen">
        {!selectedPo ? (
          <div className="p-16 text-center text-xs text-slate-400">
            Select a Purchase Order on the left to view and edit.
          </div>
        ) : (
          <div className="max-w-5xl mx-auto p-6 space-y-6 text-xs">
            {/* Top PO Number Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <h2 className="text-xl font-bold text-slate-900">{selectedPo.po_number}</h2>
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

            {/* Basic Info + Print PO Button */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900">Basic Info</h3>
                <button
                  type="button"
                  onClick={() => setShowPrintModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#dd04a8] hover:bg-[#b8048b] text-white font-semibold shadow-2xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print PO</span>
                </button>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">Job</div>
                    <div className="font-semibold text-slate-900">
                      {selectedPo.job
                        ? [
                            selectedPo.job.job_number,
                            selectedPo.job.project_name,
                            selectedPo.job.client_company,
                          ]
                            .filter(Boolean)
                            .join(' - ')
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">Created</div>
                    <div className="text-slate-900">{formatDateTime(selectedPo.created_at)}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Supplier
                    </label>
                    <input
                      type="text"
                      value={vendor}
                      onChange={(e) => setVendor(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">PM</div>
                    <div className="text-slate-900 py-1.5">
                      {selectedPo.job?.project_manager || selectedPo.created_by || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">PM Email</div>
                    <div className="text-slate-900 py-1.5">{selectedPo.pm_email || '—'}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Number of Line Items
                    </label>
                    <select
                      value={lineItemCount}
                      onChange={(e) => handleLineCountChange(Number(e.target.value) || 1)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Order Type
                    </label>
                    <select
                      value={orderType}
                      onChange={(e) => setOrderType(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    >
                      {LEGACY_ORDER_TYPES.map((ot) => (
                        <option key={ot} value={ot}>
                          {ot}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <LegacyFileUploadField
                  label="Detail Upload"
                  attachments={attachments}
                  onChange={setAttachments}
                  onError={setErrorMsg}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                      Related to Change Order?
                    </div>
                    <div className="flex items-center gap-3">
                      {(['Yes', 'No'] as const).map((opt) => (
                        <label
                          key={opt}
                          className="inline-flex items-center gap-1.5 cursor-pointer font-semibold"
                        >
                          <input
                            type="radio"
                            name="relatedCo"
                            checked={relatedToCo === opt}
                            onChange={() => {
                              setRelatedToCo(opt);
                              if (opt === 'No') setSelectedCo(null);
                            }}
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  {relatedToCo === 'Yes' && (
                    <LegacyLinkedPicker
                      label="Change Orders (Sync)"
                      buttonText="Add order"
                      modalTitle="Select Change Order"
                      options={coOptions}
                      value={selectedCo}
                      onChange={setSelectedCo}
                    />
                  )}
                </div>
              </div>
            </section>

            {/* Shipping & Delivery */}
            <section className="space-y-3">
              <h3 className="text-base font-bold text-slate-900">Shipping &amp; Delivery</h3>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Shipping Address
                    </label>
                    <select
                      value={shippingDest}
                      onChange={(e) =>
                        setShippingDest(e.target.value as 'PPI Warehouse' | 'Other Address')
                      }
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    >
                      <option value="PPI Warehouse">PPI Warehouse</option>
                      <option value="Other Address">Other Address</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Anticipated Delivery Date
                    </label>
                    <input
                      type="date"
                      value={expectedDeliveryDate}
                      onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    />
                  </div>
                </div>

                {shippingDest === 'Other Address' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Other Shipping Address Input
                    </label>
                    <textarea
                      rows={3}
                      value={otherShippingAddr}
                      onChange={(e) => setOtherShippingAddr(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Delivery Contact
                    </label>
                    <select
                      value={deliveryContactType}
                      onChange={(e) =>
                        setDeliveryContactType(e.target.value as 'PPI Warehouse' | 'Other')
                      }
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                    >
                      <option value="PPI Warehouse">PPI Warehouse</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  {deliveryContactType === 'Other' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Delivery/Call Ahead Contact
                      </label>
                      <input
                        type="text"
                        value={deliveryContactInput}
                        onChange={(e) => setDeliveryContactInput(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Comments or Special instructions
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                  />
                </div>
              </div>
            </section>

            {/* PO Items & Costs */}
            <section className="space-y-3">
              <h3 className="text-base font-bold text-slate-900">PO Items &amp; Costs</h3>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="grid grid-cols-[1fr_100px_120px_110px] gap-2 text-[11px] font-semibold text-slate-600 px-1">
                  <div>Description</div>
                  <div>Quantity</div>
                  <div>Unit Price</div>
                  <div className="text-right">Line Total</div>
                </div>

                <div className="space-y-2">
                  {items.map((it, idx) => {
                    const lineTot = (Number(it.quantity) || 0) * (Number(it.unitCost) || 0);
                    return (
                      <div
                        key={idx}
                        className="grid grid-cols-[1fr_100px_120px_110px] gap-2 items-center"
                      >
                        <input
                          type="text"
                          value={it.description}
                          onChange={(e) => updateItem(idx, 'description', e.target.value)}
                          placeholder={`Item ${idx + 1} description`}
                          className="px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                        />
                        <input
                          type="number"
                          step="any"
                          value={it.quantity}
                          onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                          placeholder="Format: Integer"
                          className="px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                        />
                        <input
                          type="number"
                          step="0.01"
                          value={it.unitCost}
                          onChange={(e) => updateItem(idx, 'unitCost', e.target.value)}
                          placeholder="Format: $"
                          className="px-2.5 py-1.5 rounded border border-slate-200 bg-white"
                        />
                        <div className="text-right font-mono font-semibold text-slate-800 pr-1">
                          {fmtMoney(lineTot)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">Subtotal</div>
                    <div className="px-2.5 py-1.5 rounded border border-slate-200 bg-slate-100 font-mono font-semibold">
                      {fmtMoney(subtotal)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Tax ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={taxAmount}
                      onChange={(e) => setTaxAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Shipping/Freight ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={freightAmount}
                      onChange={(e) => setFreightAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Other ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={otherAdjustment}
                      onChange={(e) => setOtherAdjustment(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-600 mb-1">Total</div>
                    <div className="px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono font-bold text-slate-900">
                      {fmtMoney(grandTotal)}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      <PurchaseOrderPrintModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        job={selectedPo?.job || {}}
        po={printablePo}
        supplier={matchedSupplier}
        pmContact={{
          fullName: selectedPo?.job?.project_manager || selectedPo?.created_by || 'Project Manager',
          email: selectedPo?.pm_email || null,
        }}
      />
    </div>
  );
}
