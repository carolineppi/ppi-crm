'use client';

import React, { useEffect, useState } from 'react';

export default function AccountingQueueView() {
  const [rounds, setRounds] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadQueue() {
    setLoading(true);
    try {
      const res = await fetch('/api/hr/rounds');
      const data = await res.json();
      setRounds(
        (data.rounds || []).filter((r: any) =>
          ['frozen', 'submitted_to_accounting', 'connectpay_processed'].includes(
            r.workflow_stage || ''
          )
        )
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadQueue();
  }, []);

  async function downloadCsv(roundId: string) {
    const res = await fetch('/api/hr/export-connectpay-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ round_id: roundId }),
    });
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ConnectPay_${roundId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function markProcessed(roundId: string) {
    const confirmation_number = window.prompt('Enter ConnectPay Confirmation # (optional):') || '';
    await fetch(`/api/hr/rounds/${roundId}/workflow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark_connectpay_processed',
        confirmation_number,
      }),
    });
    loadQueue();
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Payroll &amp; ConnectPay Queue</h2>
          <p className="text-xs text-slate-500">
            Frozen HR payroll rounds submitted for Accounting review and ConnectPay upload.
          </p>
        </div>
        <button
          type="button"
          onClick={loadQueue}
          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
        >
          Refresh
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Round Name</th>
              <th className="px-4 py-3">Pay Period</th>
              <th className="px-4 py-3 text-right">Total Hours</th>
              <th className="px-4 py-3 text-right">Total Gross</th>
              <th className="px-4 py-3">Stage</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Loading payroll queue...
                </td>
              </tr>
            ) : rounds.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No frozen payroll rounds in the Accounting queue.
                </td>
              </tr>
            ) : (
              rounds.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-900">{r.round_name}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {r.period_start} &ndash; {r.period_end}
                  </td>
                  <td className="px-4 py-3 text-right">{Number(r.total_hours || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 text-right font-semibold">
                    ${Number(r.total_gross || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                        r.workflow_stage === 'connectpay_processed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {String(r.workflow_stage).replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => downloadCsv(r.id)}
                      className="px-2.5 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      CSV
                    </button>
                    {r.workflow_stage !== 'connectpay_processed' && (
                      <button
                        type="button"
                        onClick={() => markProcessed(r.id)}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        Mark Processed
                      </button>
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
