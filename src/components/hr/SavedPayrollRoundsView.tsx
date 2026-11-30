'use client';

import React, { useEffect, useState } from 'react';

export default function SavedPayrollRoundsView() {
  const [rounds, setRounds] = useState<any[]>([]);
  const [selectedRound, setSelectedRound] = useState<any | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [readiness, setReadiness] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadRounds() {
    setLoading(true);
    try {
      const res = await fetch('/api/hr/rounds');
      const data = await res.json();
      setRounds(data.rounds || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRounds();
  }, []);

  async function inspectRound(round: any) {
    setSelectedRound(round);
    const [detailRes, readyRes] = await Promise.all([
      fetch(`/api/hr/rounds/${round.id}`),
      fetch('/api/hr/rounds/validate-readiness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ round_id: round.id }),
      }),
    ]);
    const [detailData, readyData] = await Promise.all([detailRes.json(), readyRes.json()]);
    setItems(detailData.items || []);
    setReadiness(readyData);
  }

  async function runWorkflow(roundId: string, action: string) {
    const confirmation_number =
      action === 'mark_connectpay_processed'
        ? window.prompt('Enter ConnectPay Confirmation Number (optional):') || undefined
        : undefined;
    await fetch(`/api/hr/rounds/${roundId}/workflow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, confirmation_number }),
    });
    await loadRounds();
    if (selectedRound?.id === roundId) {
      const updated = rounds.find((r) => r.id === roundId) || selectedRound;
      inspectRound({ ...updated, workflow_stage: action });
    }
  }

  async function downloadConnectPayCsv(roundId: string) {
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
    a.download = `ConnectPay_Round_${roundId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Saved Payroll Rounds</h1>
        <p className="text-sm text-slate-600">
          Validate readiness, freeze payroll batches, submit to Accounting, and export ConnectPay CSVs.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-600">
            Payroll Batches ({rounds.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-slate-500 text-sm">Loading rounds...</div>
            ) : rounds.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm">
                No payroll rounds saved yet. Use TSheets Sync &amp; Calculator to create a round.
              </div>
            ) : (
              rounds.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => inspectRound(r)}
                  className={`w-full text-left px-4 py-3.5 hover:bg-slate-50 ${
                    selectedRound?.id === r.id ? 'bg-indigo-50 border-l-4 border-indigo-600' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">{r.round_name}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-700 capitalize">
                      {String(r.workflow_stage || r.status).replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {r.period_start} to {r.period_end} &bull; {Number(r.total_hours || 0).toFixed(2)} hrs &bull; $
                    {Number(r.total_gross || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-5">
          {!selectedRound ? (
            <div className="py-16 text-center text-slate-400 text-sm">
              Select a payroll round on the left to inspect readiness, line items, and workflow actions.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{selectedRound.round_name}</h2>
                  <p className="text-xs text-slate-500">
                    Stage: {selectedRound.workflow_stage} &bull; Frozen: {selectedRound.is_frozen ? 'Yes' : 'No'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadConnectPayCsv(selectedRound.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Export ConnectPay CSV
                  </button>
                  {!selectedRound.is_frozen && (
                    <button
                      type="button"
                      onClick={() => runWorkflow(selectedRound.id, 'submit_to_accounting')}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                    >
                      Freeze &amp; Submit to Accounting
                    </button>
                  )}
                  {selectedRound.is_frozen &&
                    selectedRound.workflow_stage !== 'connectpay_processed' && (
                      <button
                        type="button"
                        onClick={() => runWorkflow(selectedRound.id, 'mark_connectpay_processed')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        Mark ConnectPay Processed
                      </button>
                    )}
                </div>
              </div>

              {readiness && (
                <div
                  className={`p-3.5 rounded-xl border text-xs ${
                    readiness.ready
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <div className="font-bold">
                    {readiness.ready
                      ? 'Readiness Check Passed — Ready for ConnectPay Export'
                      : `Readiness Blockers (${readiness.blockers?.length || 0})`}
                  </div>
                  {readiness.blockers?.length > 0 && (
                    <ul className="list-disc pl-5 mt-1 space-y-0.5">
                      {readiness.blockers.map((b: string, i: number) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Employee</th>
                      <th className="px-3 py-2">Job</th>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2 text-right">Hours</th>
                      <th className="px-3 py-2 text-right">Gross Pay</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2 font-medium text-slate-900">{item.employee_name}</td>
                        <td className="px-3 py-2 font-mono">{item.job_number}</td>
                        <td className="px-3 py-2">{item.pay_code}</td>
                        <td className="px-3 py-2 text-right">{Number(item.hours_worked).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-semibold">
                          ${Number(item.gross_pay).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
