'use client';

import React, { useEffect } from 'react';
import { Printer, X } from 'lucide-react';

interface WarehouseLabelPrintModalProps {
  isOpen: boolean;
  labelType: 'warehouse_label' | 'dispatch_label';
  onClose: () => void;
  item: any;
}

function fmtShortDate(raw: string | null | undefined): string {
  const d = raw ? new Date(raw.includes('T') ? raw : `${raw}T00:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return String(raw || '');
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

export default function WarehouseLabelPrintModal({
  isOpen,
  labelType,
  onClose,
  item,
}: WarehouseLabelPrintModalProps) {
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

  if (!isOpen || !item) return null;

  const job = item.job || {};
  const jobLabel = [job.job_number, job.project_name].filter(Boolean).join(' - ') || '—';
  const pmName = job.project_manager || item.created_by || '';
  const pmEmail = item.pm_email || '';
  const contactText = [pmName, pmEmail ? `(${pmEmail})` : ''].filter(Boolean).join(' ');
  const customerName = job.client_company || '';
  const pieces = item.wh_meta?.piecesReceived || '';
  const dateText = fmtShortDate(item.date_received);
  const dispatchDateText = fmtShortDate(item.dispatch_date);

  const isWarehouse = labelType === 'warehouse_label';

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
          #printable-warehouse-label,
          #printable-warehouse-label * {
            visibility: visible;
          }
          #printable-warehouse-label {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: 100%;
            box-shadow: none !important;
            border: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${
          isWarehouse ? 'max-w-[960px]' : 'max-w-[680px]'
        } bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 print:my-0 print:shadow-none print:border-0`}
      >
        {/* Action Bar */}
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="text-xs font-bold">
            {isWarehouse ? 'Warehouse Label' : 'Outbound Dispatch Label'} — {item.po_number}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg bg-[#dd04a8] hover:bg-[#b8048b] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Label</span>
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

        {/* Printable Label Content */}
        {isWarehouse ? (
          <div
            id="printable-warehouse-label"
            className="bg-white text-black px-10 py-10 font-sans flex flex-col justify-between min-h-[600px]"
            style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
          >
            <div className="space-y-9">
              {/* JOB */}
              <div className="border-b-[6px] border-[#6b787c] pb-2">
                <div className="flex items-baseline gap-4">
                  <span className="text-[44px] font-light tracking-tight text-[#787878] uppercase leading-none shrink-0">
                    JOB:
                  </span>
                  <span className="text-[36px] font-black uppercase tracking-tight text-black leading-tight break-words">
                    {jobLabel}
                  </span>
                </div>
              </div>

              {/* MATERIAL */}
              <div className="border-b-[6px] border-[#6b787c] pb-2">
                <div className="flex items-baseline gap-4">
                  <span className="text-[44px] font-light tracking-tight text-[#787878] uppercase leading-none shrink-0">
                    MATERIAL:
                  </span>
                  <span className="text-[34px] font-black uppercase tracking-tight text-black leading-tight break-words">
                    {item.vendor || '—'}
                  </span>
                </div>
              </div>

              {/* PO */}
              <div className="border-b-[6px] border-[#6b787c] pb-2">
                <div className="flex items-baseline gap-4">
                  <span className="text-[44px] font-light tracking-tight text-[#787878] uppercase leading-none shrink-0">
                    PO:
                  </span>
                  <span className="text-[38px] font-black uppercase tracking-tight text-black leading-tight font-mono">
                    {item.po_number}
                  </span>
                </div>
              </div>

              {/* DATE */}
              <div className="border-b-[6px] border-[#6b787c] pb-2 max-w-[540px]">
                <div className="flex items-baseline gap-4">
                  <span className="text-[44px] font-light tracking-tight text-[#787878] uppercase leading-none shrink-0">
                    DATE:
                  </span>
                  <span className="text-[42px] font-black italic tracking-tight text-black leading-none">
                    {dateText}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Footer Bar */}
            <div className="pt-10 flex flex-wrap items-end justify-between gap-4 text-[#787878]">
              <div className="flex items-center gap-5">
                <div className="inline-flex flex-col leading-none select-none">
                  <span className="text-[20px] font-black tracking-tight text-[#5e5e5e]">
                    PartitionPlus
                  </span>
                  <span className="text-[8px] font-black tracking-widest text-[#787878] self-end">
                    INC.
                  </span>
                </div>
                <span className="text-[12px] tracking-wide uppercase">
                  410-879-6200 &bull; 341 GRANARY ROAD, SUITE A, FOREST HILL, MD 21014
                </span>
              </div>
              <div className="text-[13px] font-semibold uppercase text-[#5e5e5e]">
                PM: <span className="text-black font-bold">{pmName || '—'}</span>
              </div>
            </div>
          </div>
        ) : (
          <div
            id="printable-warehouse-label"
            className="p-10 font-sans"
            style={{
              backgroundImage:
                'repeating-linear-gradient(-45deg, #2b2e34 0px, #2b2e34 26px, #ffffff 26px, #ffffff 52px)',
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact',
            }}
          >
            <div className="bg-white px-7 py-6 relative">
              <div className="absolute top-2.5 right-3 text-[9px] text-slate-500 font-medium">
                03/23
              </div>

              {/* Centered Dark Logo */}
              <div className="flex flex-col items-center justify-center mb-3 select-none">
                <div className="inline-flex flex-col items-stretch">
                  <div className="text-[38px] font-black tracking-tight leading-none text-[#2b2e34]">
                    PartitionPlus
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <div
                      className="h-2.5 flex-1"
                      style={{
                        background: 'linear-gradient(90deg, #2b2e34 0%, #c9c9c9 100%)',
                      }}
                    />
                    <span className="text-[11px] font-black tracking-wider text-[#2b2e34] leading-none">
                      INC.
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-center text-[22px] tracking-wide text-[#787878] uppercase mb-5">
                OUTBOUND MATERIAL
              </div>

              <div className="space-y-4">
                {/* FOR JOB */}
                <div>
                  <div className="text-[20px] font-semibold uppercase text-[#2b2e34] mb-1">
                    FOR JOB:
                  </div>
                  <div className="border-[5px] border-[#2b2e34] px-3 py-3 min-h-[58px] flex items-center text-[20px] font-black text-black">
                    {jobLabel}
                  </div>
                </div>

                {/* CONTACT (PARTITION PLUS) */}
                <div>
                  <div className="text-[20px] font-semibold uppercase text-[#2b2e34] mb-1">
                    CONTACT (PARTITION PLUS):
                  </div>
                  <div className="border-[5px] border-[#2b2e34] px-3 py-3 min-h-[58px] flex items-center text-[17px] font-bold text-black">
                    {contactText || '—'}
                  </div>
                </div>

                {/* FOR CONTRACTOR/CUSTOMER */}
                <div>
                  <div className="text-[20px] font-semibold uppercase text-[#2b2e34] mb-1">
                    FOR CONTRACTOR/CUSTOMER:
                  </div>
                  <div className="border-[5px] border-[#2b2e34] px-3 py-3 min-h-[58px] flex items-center text-[20px] font-black text-black">
                    {customerName || '—'}
                  </div>
                </div>

                {/* PIECES & DISPATCHED */}
                <div className="grid grid-cols-2 gap-6 pt-1">
                  <div>
                    <div className="text-[20px] font-semibold uppercase text-[#2b2e34] mb-1">
                      PIECES:
                    </div>
                    <div className="border-[5px] border-[#2b2e34] px-3 py-4 min-h-[78px] flex items-center justify-center text-[22px] font-bold text-[#2b2e34] gap-2">
                      <span className="inline-block min-w-[36px] border-b-2 border-slate-400 text-center">
                        &nbsp;
                      </span>
                      <span>OF</span>
                      <span>{pieces || '____'}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[20px] font-semibold uppercase text-[#2b2e34] mb-1">
                      DISPATCHED:
                    </div>
                    <div className="border-[5px] border-[#2b2e34] px-3 py-4 min-h-[78px] flex items-center justify-center text-[26px] font-bold text-black">
                      {dispatchDateText}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 text-center text-[10px] tracking-wide uppercase text-[#555]">
                PARTITION PLUS, INC. &bull; 410-879-6200 &bull; 341 GRANARY ROAD, SUITE A, FOREST HILL, MD 21014
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
