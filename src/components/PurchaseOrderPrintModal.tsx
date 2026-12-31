'use client';

import React, { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import { parseWarehouseMetaFromRow } from '@/lib/warehouse/poLifecycle';

interface PurchaseOrderPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  job: any;
  po: any;
  supplier?: any;
  pmContact?: { fullName?: string | null; email?: string | null } | null;
}

function fmt(n: number | null | undefined) {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDate(raw: string | null | undefined): string {
  if (!raw) return new Date().toLocaleDateString('en-US');
  const d = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(raw);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

export default function PurchaseOrderPrintModal({
  isOpen,
  onClose,
  job,
  po,
  supplier,
  pmContact,
}: PurchaseOrderPrintModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !job || !po) return null;

  const items: any[] = Array.isArray(po.items) ? po.items : [];
  const itemsSubtotal = items.reduce(
    (s, it) => s + (Number(it.unitCost) || 0) * (Number(it.quantity) || 0),
    0
  );
  const taxAmount = Number(po.tax_amount) || 0;
  const freightAmount = Number(po.freight_amount) || 0;
  const otherAdjustment = Number(po.other_adjustment_amount) || 0;
  const computedGrandTotal = itemsSubtotal + taxAmount + freightAmount + otherAdjustment;
  const grandTotal =
    po.total_cost !== undefined && po.total_cost !== null
      ? Number(po.total_cost) || computedGrandTotal
      : computedGrandTotal;

  const pmName =
    pmContact?.fullName ||
    job.project_manager ||
    po.created_by ||
    'Project Manager';
  const pmEmail = pmContact?.email || '';
  const displayDate = formatShortDate(po.order_date || po.created_at);

  const jobAddress = [
    job.address_street,
    [job.address_city, job.address_state].filter(Boolean).join(', '),
    job.address_zip,
  ]
    .filter(Boolean)
    .join(' ');

  const isCustomShipTo =
    po.shipping_destination === 'Other Address' ||
    (po.shipping_address && po.shipping_address !== 'PPI Warehouse');

  const callAheadDisplay =
    po.call_ahead_contact && po.call_ahead_contact !== 'PPI Warehouse'
      ? po.call_ahead_contact
      : 'Warehouse Manager, 410-879-6200';

  const rowCount = Math.max(12, items.length);

  const { plainNotes } = parseWarehouseMetaFromRow(po);
  const cleanNotes = (() => {
    const trimmed = String(plainNotes || '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object') return '';
      } catch {
        // Not raw JSON; keep plain text
      }
    }
    return trimmed;
  })();

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 !m-0 z-[70] overflow-y-auto overscroll-contain bg-slate-900/75 backdrop-blur-xs flex items-start justify-center p-4 print:p-0 print:bg-white print:static"
    >
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-po-sheet,
          #printable-po-sheet * {
            visibility: visible;
          }
          #printable-po-sheet {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            box-shadow: none !important;
            border: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[840px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 print:my-0 print:shadow-none print:border-0"
      >
        {/* Non-print Action Bar */}
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="text-xs font-bold">
            Purchase Order — {po.po_number} ({po.vendor})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document matching legacy PartitionPlus PO layout */}
        <div
          id="printable-po-sheet"
          className="p-8 sm:p-10 bg-white text-black font-sans text-[12px] leading-snug"
          style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
        >
          {/* Top Header */}
          <div className="flex items-start justify-between gap-6">
            {/* Company Logo & Address */}
            <div>
              <div className="inline-flex flex-col leading-none select-none">
                <span className="text-[28px] font-black tracking-tight text-[#0d3b86]">
                  PartitionPlus
                </span>
                <span className="text-[12px] font-black tracking-wider text-[#b91c1c] self-end -mt-0.5">
                  INC.
                </span>
              </div>
              <div className="mt-3 text-[13px] leading-relaxed text-black">
                <div>Partition Plus, Inc.</div>
                <div>PO Box 8</div>
                <div>Fallston, MD 21047</div>
                <div>410-879-6200</div>
              </div>
            </div>

            {/* Right: Purchase Order Title + Metadata Boxes */}
            <div className="w-[330px] shrink-0">
              <div className="text-[28px] font-bold text-[#000080] text-right leading-none mb-3">
                Purchase Order
              </div>
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-[105px_1fr] items-stretch">
                  <div className="bg-[#000080] text-white font-semibold px-2.5 py-1.5 flex items-center justify-end">
                    PO Number
                  </div>
                  <div className="border-2 border-[#000080] px-2.5 py-1.5 font-semibold text-black flex items-center">
                    {po.po_number}
                  </div>
                </div>
                <div className="grid grid-cols-[105px_1fr] items-stretch">
                  <div className="bg-[#000080] text-white font-semibold px-2.5 py-1.5 flex items-center justify-end">
                    Date
                  </div>
                  <div className="border-2 border-[#000080] px-2.5 py-1.5 text-black flex items-center">
                    {displayDate}
                  </div>
                </div>
                <div className="grid grid-cols-[105px_1fr] items-stretch">
                  <div className="bg-[#000080] text-white font-semibold px-2.5 py-2 flex items-center justify-end">
                    Authorized By
                  </div>
                  <div className="border-2 border-[#000080] px-2.5 py-1.5 text-black leading-tight">
                    <div>{pmName}</div>
                    {pmEmail && <div className="text-[11px]">{pmEmail}</div>}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Vendor & Ship To Boxes */}
          <div className="grid grid-cols-2 gap-6 mt-5">
            <div>
              <div className="bg-[#000080] text-white font-semibold px-2.5 py-1 text-[12px]">
                Vendor
              </div>
              <div className="border-2 border-[#000080] border-t-0 p-2.5 min-h-[96px] text-[11.5px] leading-relaxed">
                <div className="font-medium">{po.vendor}</div>
                {supplier?.address && (
                  <div className="whitespace-pre-line">{supplier.address}</div>
                )}
                {supplier?.representative && <div>Attn: {supplier.representative}</div>}
                {supplier?.representative_phone && <div>{supplier.representative_phone}</div>}
                {supplier?.representative_email && <div>{supplier.representative_email}</div>}
              </div>
            </div>

            <div>
              <div className="bg-[#000080] text-white font-semibold px-2.5 py-1 text-[12px]">
                Ship To
              </div>
              <div className="border-2 border-[#000080] border-t-0 p-2.5 min-h-[96px] text-[11.5px] leading-relaxed">
                {isCustomShipTo ? (
                  <div className="whitespace-pre-line">{po.shipping_address}</div>
                ) : (
                  <>
                    <div>Partition Plus, Inc.</div>
                    <div>341 Granary Rd.</div>
                    <div>Suite B</div>
                    <div>Forest Hill, MD</div>
                    <div>21050</div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Mark As / Call Ahead / Job Location Details */}
          <div className="mt-4 space-y-2 text-[11px]">
            <div className="grid grid-cols-2 gap-6">
              <div className="grid grid-cols-[140px_1fr] items-stretch">
                <div className="bg-[#000080] text-white font-semibold px-2.5 py-1.5 flex items-center">
                  Mark As (Job Name)
                </div>
                <div className="border-2 border-[#000080] px-2.5 py-1.5 flex items-center font-medium">
                  {job.project_name || job.job_number || ''}
                </div>
              </div>

              <div className="grid grid-cols-[130px_1fr] items-stretch">
                <div className="bg-[#000080] text-white font-semibold px-2 py-1 text-center leading-tight flex items-center justify-center">
                  Call Ahead / Delivery Contact
                </div>
                <div className="border-2 border-[#000080] px-2.5 py-1.5 flex items-center justify-center text-center">
                  {callAheadDisplay}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-[140px_1fr] items-stretch">
              <div className="bg-[#000080] text-white font-semibold px-2.5 py-1.5 flex items-center">
                Job Location Details
              </div>
              <div className="border-2 border-[#000080] px-2.5 py-1.5 flex items-center min-h-[28px]">
                {po.job_location_details || jobAddress || ''}
              </div>
            </div>
          </div>

          {/* 12-Row Line Items Table */}
          <div className="mt-4">
            <table className="w-full border-collapse border-2 border-[#000080] text-[11.5px]">
              <thead>
                <tr className="bg-[#000080] text-white">
                  <th className="py-1.5 px-2 text-center font-semibold w-12 border-r border-[#000080]">
                    Item #
                  </th>
                  <th className="py-1.5 px-2 text-left font-semibold border-r border-[#000080]">
                    Description
                  </th>
                  <th className="py-1.5 px-2 text-center font-semibold w-16 border-r border-[#000080]">
                    Qty
                  </th>
                  <th className="py-1.5 px-2 text-right font-semibold w-24 border-r border-[#000080]">
                    Unit Price
                  </th>
                  <th className="py-1.5 px-2 text-right font-semibold w-24">
                    Line Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: rowCount }, (_, idx) => {
                  const it = items[idx];
                  const qty = it ? Number(it.quantity) || 0 : 0;
                  const unit = it ? Number(it.unitCost) || 0 : 0;
                  const lineTot = qty * unit;
                  const desc = it
                    ? [
                        it.manufacturer,
                        it.sku ? `[${it.sku}]` : '',
                        it.description,
                      ]
                        .filter(Boolean)
                        .join(' ')
                    : '';

                  return (
                    <tr key={idx} className="border-t-2 border-[#000080] h-7">
                      <td className="py-1 px-2 text-center border-r-2 border-[#000080]">
                        {idx + 1}
                      </td>
                      <td className="py-1 px-2 border-r-2 border-[#000080]">
                        {desc}
                      </td>
                      <td className="py-1 px-2 text-center border-r-2 border-[#000080]">
                        {it ? qty : ''}
                      </td>
                      <td className="py-1 px-2 text-right border-r-2 border-[#000080]">
                        {it ? fmt(unit) : ''}
                      </td>
                      <td className="py-1 px-2 text-right">
                        {fmt(it ? lineTot : 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Bottom Comments + Totals */}
          <div className="grid grid-cols-[1fr_220px] gap-6 mt-5 items-start">
            <div>
              <div className="bg-[#000080] text-white font-semibold px-2.5 py-1 text-[11.5px]">
                Other Comments or Special Instructions
              </div>
              <div className="border-2 border-[#000080] border-t-0 p-2.5 min-h-[126px] whitespace-pre-wrap text-[11.5px]">
                {cleanNotes}
              </div>
            </div>

            <div className="space-y-2 text-[11.5px]">
              <div className="grid grid-cols-[95px_1fr] items-stretch">
                <div className="bg-[#000080] text-white font-semibold px-2.5 py-1 flex items-center justify-end">
                  Subtotal
                </div>
                <div className="border-2 border-[#000080] px-2.5 py-1 text-right">
                  {fmt(itemsSubtotal)}
                </div>
              </div>
              <div className="grid grid-cols-[95px_1fr] items-stretch">
                <div className="bg-[#000080] text-white font-semibold px-2.5 py-1 flex items-center justify-end">
                  Tax Amount
                </div>
                <div className="border-2 border-[#000080] px-2.5 py-1 text-right">
                  {fmt(taxAmount)}
                </div>
              </div>
              <div className="grid grid-cols-[95px_1fr] items-stretch">
                <div className="bg-[#000080] text-white font-semibold px-2.5 py-1 flex items-center justify-end">
                  Shipping
                </div>
                <div className="border-2 border-[#000080] px-2.5 py-1 text-right">
                  {fmt(freightAmount)}
                </div>
              </div>
              <div className="grid grid-cols-[95px_1fr] items-stretch">
                <div className="bg-[#000080] text-white font-semibold px-2.5 py-1 flex items-center justify-end">
                  Other
                </div>
                <div className="border-2 border-[#000080] px-2.5 py-1 text-right">
                  {fmt(otherAdjustment)}
                </div>
              </div>
              <div className="grid grid-cols-[95px_1fr] items-stretch">
                <div className="bg-[#000080] text-white font-semibold px-2.5 py-1 flex items-center justify-end">
                  Grand Total
                </div>
                <div className="border-2 border-[#000080] px-2.5 py-1 text-right font-bold">
                  {fmt(grandTotal)}
                </div>
              </div>
            </div>
          </div>

          {/* Signature & Date */}
          <div className="mt-8 grid grid-cols-[1fr_160px] gap-6 items-end">
            <div>
              <div
                className="text-[24px] text-black px-8 pb-0.5 leading-none"
                style={{ fontFamily: "'Brush Script MT', 'Segoe Script', cursive" }}
              >
                {pmName}
              </div>
              <div className="border-t-2 border-[#000080] pt-1 text-[11.5px]">
                Authorized By
              </div>
            </div>
            <div>
              <div className="text-[16px] font-bold text-center pb-0.5 leading-none">
                {displayDate}
              </div>
              <div className="border-t-2 border-[#000080] pt-1 text-[11.5px]">
                Date
              </div>
            </div>
          </div>

          {/* Footer Note */}
          <div className="mt-4 text-center text-[11px] text-black">
            If you have any questions about this purchase order, please contact Partition Plus, Inc. at 410-879-6200.
          </div>
        </div>
      </div>
    </div>
  );
}
