'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

export default function InstallerApprovalView() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/hr/invoices');
      const data = await res.json();
      setInvoices(data.invoices || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAction(id: string, status: 'approved' | 'rejected') {
    const rejection_reason =
      status === 'rejected' ? window.prompt('Rejection reason (optional):') || '' : undefined;
    await fetch('/api/hr/invoices', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status, rejection_reason }),
    });
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Installer &amp; Subcontractor Invoice Approvals
          </h1>
          <p className="text-sm text-slate-600">
            Shared approval queue for Project Managers, Install Coordinators, and HR.
          </p>
        </div>
        <Link
          href="/install"
          className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          &larr; Back to Install Board
        </Link>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Invoice #</th>
              <th className="px-4 py-3">Contractor</th>
              <th className="px-4 py-3">Job</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">PM / Install Decision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : invoices.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No subcontractor invoices awaiting review.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono font-semibold">{inv.invoice_number}</td>
                  <td className="px-4 py-3">{inv.contractor_name}</td>
                  <td className="px-4 py-3">
                    {inv.job_id ? (
                      <Link href={`/jobs/${inv.job_id}`} className="text-blue-600 hover:underline">
                        {inv.job_number || 'View Job'}
                      </Link>
                    ) : (
                      inv.job_number || '—'
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">
                    ${Number(inv.amount || 0).toFixed(2)}
                  </td>
                  <td className="px-4 py-3 capitalize">{inv.status}</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {inv.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAction(inv.id, 'approved')}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAction(inv.id, 'rejected')}
                          className="px-2.5 py-1 rounded bg-rose-600 text-white text-xs font-semibold"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
