'use client';

import React, { useEffect } from 'react';
import { Printer, X } from 'lucide-react';

interface ChangeOrderPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  job: any;
  co: any;
  pmContact?: { fullName?: string | null; email?: string | null } | null;
}

function fmt(n: number | null | undefined) {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatLongDate(raw: string | null | undefined): string {
  const d = raw ? new Date(raw) : new Date();
  if (Number.isNaN(d.getTime())) return String(raw || '');
  return d.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ChangeOrderPrintModal({
  isOpen,
  onClose,
  job,
  co,
  pmContact,
}: ChangeOrderPrintModalProps) {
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

  if (!isOpen || !job || !co) return null;

  const coAmt = Math.abs(Number(co.amount) || 0);
  const isDeduction = co.type === 'deduction';

  const pmName = pmContact?.fullName || job.project_manager || 'Project Manager';
  const pmEmail = pmContact?.email || '';
  const displayDate = formatLongDate(co.created_at);

  const refText = [job.project_name || job.job_number, co.title].filter(Boolean).join(' - ');
  const toText = [job.client_name, job.client_company].filter(Boolean).join(', ') || 'Customer';

  const coItems: Array<{ description: string; quantity?: number | string }> =
    Array.isArray(co.items) && co.items.length > 0
      ? co.items.map((it: any) => ({
          description: String(it?.description || co.title || '').trim(),
          quantity: it?.quantity ?? 1,
        }))
      : [{ description: co.title || 'Change Order Scope', quantity: 1 }];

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
          #printable-co-sheet,
          #printable-co-sheet * {
            visibility: visible;
          }
          #printable-co-sheet {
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
        className="w-full max-w-[820px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6 print:my-0 print:shadow-none print:border-0"
      >
        {/* Non-print Action Bar */}
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="text-xs font-bold">
            Change Order — {co.co_number} ({co.title})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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

        {/* Printable Document matching PartitionPlus Change Order template */}
        <div
          id="printable-co-sheet"
          className="px-12 py-10 bg-white text-black font-sans text-[13px] leading-relaxed"
          style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
        >
          {/* Centered Logo */}
          <div className="flex flex-col items-center justify-center mb-8 select-none">
            <div className="inline-flex flex-col items-stretch">
              <div className="text-[36px] font-black tracking-tight leading-none">
                <span className="text-[#1a2b6d]">Partition</span>
                <span className="text-[#b91c1c]">Plus</span>
              </div>
              <div className="flex items-center gap-1.5 mt-1">
                <div
                  className="h-2.5 flex-1"
                  style={{
                    background: 'linear-gradient(90deg, #1a2b6d 0%, #c7d2fe 100%)',
                  }}
                />
                <span className="text-[12px] font-black tracking-wider text-[#1a2b6d] leading-none">
                  INC.
                </span>
              </div>
            </div>
          </div>

          {/* Date (Right-aligned) */}
          <div className="text-right text-[13px] mb-5">{displayDate}</div>

          {/* REF / FROM / TO / CO# */}
          <div className="grid grid-cols-[110px_1fr] gap-y-1 text-[13px] mb-6">
            <div className="uppercase">REF:</div>
            <div>{refText}</div>

            <div className="uppercase">FROM:</div>
            <div>
              {pmName}, Partition Plus, Inc.{pmEmail ? ` (${pmEmail})` : ''}
            </div>

            <div className="uppercase">TO:</div>
            <div>{toText}</div>

            <div className="uppercase">CO#:</div>
            <div>{co.co_number}</div>
          </div>

          {/* Title & Intro */}
          <div className="font-bold underline uppercase text-[14px] tracking-wide mb-4">
            CHANGE ORDER
          </div>

          <p className="mb-4">We are pleased to enter our price on the following:</p>

          {/* Description / Quantity Box */}
          <div className="border border-black px-3.5 py-3 mb-6">
            <div className="grid grid-cols-[1fr_140px] mb-3">
              <div className="underline">Description</div>
              <div className="underline">Quantity</div>
            </div>

            <div className="space-y-0.5 min-h-[72px]">
              {coItems.map((it, idx) => {
                const qtyNum = Number(it.quantity);
                const qtyFormatted =
                  !Number.isNaN(qtyNum) && qtyNum > 0
                    ? String(qtyNum).padStart(2, '0')
                    : String(it.quantity || '01');
                return (
                  <div key={idx} className="grid grid-cols-[1fr_140px]">
                    <div className="pr-4">{it.description}</div>
                    <div>{qtyFormatted}</div>
                  </div>
                );
              })}
            </div>

            {co.reason && (
              <div className="mt-4 whitespace-pre-wrap">
                <span className="font-bold">Note:</span> {co.reason}
              </div>
            )}

            <div className="grid grid-cols-[1fr_140px] mt-4">
              <div />
              <div className="font-medium">
                {isDeduction ? `-${fmt(coAmt)}` : fmt(coAmt)}
              </div>
            </div>
          </div>

          {/* Terms of Offer */}
          <div className="mb-8">
            <div className="underline mb-1">Terms of Offer</div>
            <p className="text-[12.5px] leading-relaxed">
              This offer is good for ten days, after the above date. Terms are Net 30 after written
              credit approval from this office. We&apos;ve specifically excluded any BIM requirements,
              delegated design, in-wall cutouts, and in-wall blocking, unless specifically noted as
              included. Invoice upon delivery or installation. Please indicate acceptance with
              contract, purchase order, or by signing this agreement. The above prices are based
              upon a complete package. If individual sections are awarded, prices are subject to
              change.
            </p>
          </div>

          {/* Respectfully Submitted */}
          <div className="flex justify-end mb-10">
            <div className="w-[260px] text-left">
              <div>Respectfully Submitted,</div>
              <div>Partition Plus, Inc.</div>
            </div>
          </div>

          {/* Acceptance & Date */}
          <div className="grid grid-cols-[1fr_240px] gap-6 items-end mb-14 text-[13px]">
            <div className="flex items-end gap-2">
              <span className="shrink-0">Acceptance:</span>
              <div className="border-b border-black flex-1 h-4" />
            </div>
            <div className="flex items-end gap-2">
              <span className="shrink-0">Date:</span>
              <div className="border-b border-black flex-1 h-4" />
            </div>
          </div>

          {/* Footer */}
          <div className="text-center font-bold text-[11.5px] pt-2">
            Partition Plus, Inc. | P.O. Box 8, Fallston, MD 21047 | 410-879-6200
          </div>
        </div>
      </div>
    </div>
  );
}
