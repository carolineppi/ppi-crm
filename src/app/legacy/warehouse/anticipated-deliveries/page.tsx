'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, X, Loader2, ExternalLink, Printer } from 'lucide-react';
import AirtablePinkSidebar from '@/components/forms/AirtablePinkSidebar';
import WarehouseLabelPrintModal from '@/components/forms/WarehouseLabelPrintModal';
import { parseWarehouseMetaFromRow } from '@/lib/warehouse/poLifecycle';

function fmtMoney(n: number | null | undefined): string {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtDate(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(raw);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

export default function AnticipatedDeliveriesPage() {
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [printingItem, setPrintingItem] = useState<any | null>(null);

  const loadData = useCallback(async (q: string) => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ stage: 'expected' });
      if (q.trim()) params.set('search', q.trim());
      const res = await fetch(`/api/legacy/warehouse?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.items)) {
        // Sort by anticipated delivery date (soonest first, undated last)
        const sorted = [...data.items].sort((a, b) => {
          const da = a.expected_delivery_date || '9999-12-31';
          const db = b.expected_delivery_date || '9999-12-31';
          return da.localeCompare(db);
        });
        setItems(sorted);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadData(search);
    }, 180);
    return () => clearTimeout(t);
  }, [search, loadData]);

  const totalValue = useMemo(
    () => items.reduce((s, r) => s + (Number(r.total_cost) || 0), 0),
    [items]
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col lg:flex-row font-sans">
      <AirtablePinkSidebar />

      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div>
            <h1 className="text-base font-bold text-slate-900">Anticipated Deliveries</h1>
            <p className="text-[11px] text-slate-500">
              Ordered material not yet received in the warehouse ({items.length} items &middot;{' '}
              {fmtMoney(totalValue)})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-64 max-w-full">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PO, job, vendor..."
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
            <Link
              href="/legacy/warehouse/expected"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800"
            >
              <span>Expected Material View</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Spreadsheet Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-700 z-10">
              <tr>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 whitespace-nowrap">
                  Anticipated Delivery
                </th>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 whitespace-nowrap">
                  PO #
                </th>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 min-w-[220px]">
                  Job
                </th>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 whitespace-nowrap">
                  From (Vendor)
                </th>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 text-right whitespace-nowrap">
                  Material Value
                </th>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 whitespace-nowrap">
                  Date Ordered
                </th>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 whitespace-nowrap">
                  PM
                </th>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 whitespace-nowrap">
                  Ship To
                </th>
                <th className="py-2 px-3 font-semibold border-r border-slate-200 min-w-[160px]">
                  Notes
                </th>
                <th className="py-2 px-3 font-semibold text-center whitespace-nowrap">Label</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="py-16 text-center text-slate-400">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Loading anticipated deliveries...</span>
                    </span>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-16 text-center text-slate-400">
                    No ordered, undelivered material found.
                  </td>
                </tr>
              ) : (
                items.map((r) => {
                  const jobSummary = r.job
                    ? [r.job.job_number, r.job.project_name, r.job.client_company]
                        .filter(Boolean)
                        .join(' - ')
                    : '—';
                  const { plainNotes } = parseWarehouseMetaFromRow(r);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="py-2 px-3 border-r border-slate-100 font-semibold whitespace-nowrap">
                        {fmtDate(r.expected_delivery_date)}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-100 font-mono font-bold whitespace-nowrap">
                        {r.po_number}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-100">{jobSummary}</td>
                      <td className="py-2 px-3 border-r border-slate-100 whitespace-nowrap">
                        {r.vendor || '—'}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-100 text-right font-mono whitespace-nowrap">
                        {fmtMoney(r.total_cost)}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-100 whitespace-nowrap">
                        {fmtDate(r.order_date || r.created_at)}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-100 whitespace-nowrap">
                        {r.job?.project_manager || '—'}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-100 whitespace-nowrap">
                        {r.shipping_destination || 'PPI Warehouse'}
                      </td>
                      <td className="py-2 px-3 border-r border-slate-100 max-w-[220px] truncate text-slate-600">
                        {plainNotes || '—'}
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPrintingItem(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                          title="Print Warehouse Label"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Label</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-[11px]">
              <tr>
                <td className="py-2 px-3" colSpan={4}>
                  {items.length} record{items.length === 1 ? '' : 's'}
                </td>
                <td className="py-2 px-3 text-right font-mono">Sum {fmtMoney(totalValue)}</td>
                <td colSpan={5} />
              </tr>
            </tfoot>
          </table>
        </div>
      </main>

      <WarehouseLabelPrintModal
        isOpen={Boolean(printingItem)}
        labelType="warehouse_label"
        onClose={() => setPrintingItem(null)}
        item={printingItem}
      />
    </div>
  );
}
