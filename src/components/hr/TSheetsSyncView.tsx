'use client';

import React, { useState } from 'react';
import { computeDeterministicPayroll } from '@/lib/hr/payrollEngine';

export default function TSheetsSyncView() {
  const [parsing, setParsing] = useState(false);
  const [syncingLive, setSyncingLive] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [parsedData, setParsedData] = useState<any | null>(null);
  const [calculatedItems, setCalculatedItems] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingRound, setSavingRound] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSavedMessage(null);
    setParsing(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const parseRes = await fetch('/api/hr/tsheets/parse', {
        method: 'POST',
        body: formData,
      });
      const parseJson = await parseRes.json();
      if (!parseRes.ok) throw new Error(parseJson.error || 'Failed to parse TSheets file');

      const recRes = await fetch('/api/hr/tsheets/reconcile-connectpay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employees: parseJson.employees || [] }),
      });
      const recJson = await recRes.json();
      const employees = recJson.employees || parseJson.employees || [];
      setParsedData({ ...parseJson, employees });
      await buildCalculatedItems(employees);
    } catch (err: any) {
      setError(err?.message || 'Error parsing TSheets file');
    } finally {
      setParsing(false);
    }
  }

  async function handleLiveSync() {
    if (!startDate || !endDate) {
      setError('Please select start and end dates for live QuickBooks Time sync.');
      return;
    }
    setError(null);
    setSyncingLive(true);
    try {
      const res = await fetch('/api/hr/tsheets/sync-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start_date: startDate, end_date: endDate }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Live sync failed');

      const recRes = await fetch('/api/hr/tsheets/reconcile-connectpay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employees: json.employees || [] }),
      });
      const recJson = await recRes.json();
      const employees = recJson.employees || json.employees || [];
      setParsedData({ ...json, employees });
      await buildCalculatedItems(employees);
    } catch (err: any) {
      setError(err?.message || 'Live sync error');
    } finally {
      setSyncingLive(false);
    }
  }

  async function buildCalculatedItems(employees: any[]) {
    const items: any[] = [];
    for (const emp of employees) {
      for (const grp of emp.job_breakdown || []) {
        const master = grp.linked_master_job;
        const isCert = Boolean(grp.is_certified || master?.is_certified);
        const hrs = Number(grp.total_hours || 0);
        const regHrs = Math.min(hrs, 40);
        const otHrs = Math.max(0, hrs - 40);

        const calc = computeDeterministicPayroll({
          job_id: master?.id,
          job_number: grp.job_code,
          job_name: grp.job_name,
          is_certified: isCert,
          worker_id: emp.worker_id,
          worker_name: emp.employee_name,
          worker_type: 'in_house',
          trade_name: 'Carpenter',
          applied_prevailing_rate: isCert ? emp.in_house_base_rate || 35 : emp.in_house_base_rate || 0,
          applied_fringe_rate: 0,
          regular_hours: regHrs,
          ot_hours: otHrs,
          in_house_base_rate: emp.in_house_base_rate || 0,
          allowable_benefit_credits: emp.allowable_benefit_credits || 0,
        });

        items.push({
          worker_id: emp.worker_id || null,
          employee_name: emp.employee_name,
          worker_type: emp.worker_type || 'in_house',
          job_id: master?.id || null,
          job_number: grp.job_code || 'GENERAL',
          job_name: grp.job_name,
          trade_name: 'Carpenter',
          pay_code: grp.is_warehouse ? 'WHSE' : isCert ? 'CP_REG' : 'REG',
          hours_worked: hrs,
          drive_time_hours: 0,
          net_cp_hours: hrs,
          base_rate: (calc.breakdown.rates as any)?.base_rate || 0,
          fringe_rate: (calc.breakdown.rates as any)?.gross_fringe_rate || 0,
          fringe_credit_deducted: (calc.breakdown.rates as any)?.allowable_benefit_credits_rate || 0,
          effective_pay_rate:
            ((calc.breakdown.rates as any)?.base_rate || 0) +
            ((calc.breakdown.rates as any)?.cash_fringe_rate || 0),
          gross_pay:
            'final_gross_pay' in calc.summary
              ? calc.summary.final_gross_pay
              : calc.summary.total_disbursed,
          is_certified: isCert,
          is_warehouse: Boolean(grp.is_warehouse),
          notes:
            'connectpay_notes' in calc.breakdown
              ? calc.breakdown.connectpay_notes
              : calc.breakdown.reconciliation_notes,
        });
      }
    }
    setCalculatedItems(items);
  }

  async function savePayrollRound() {
    if (calculatedItems.length === 0) return;
    setSavingRound(true);
    setSavedMessage(null);
    try {
      const firstEmp = parsedData?.employees?.[0];
      const pStart = firstEmp?.pay_period_start || new Date().toISOString().slice(0, 10);
      const pEnd = firstEmp?.pay_period_end || new Date().toISOString().slice(0, 10);
      const res = await fetch('/api/hr/rounds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          round_name: `TSheets Payroll (${pStart} - ${pEnd})`,
          period_start: pStart.includes('/') ? new Date().toISOString().slice(0, 10) : pStart,
          period_end: pEnd.includes('/') ? new Date().toISOString().slice(0, 10) : pEnd,
          items: calculatedItems,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save round');
      setSavedMessage(`Saved Payroll Round "${json.round.round_name}" with ${calculatedItems.length} line items.`);
    } catch (err: any) {
      setError(err?.message || 'Error saving payroll round');
    } finally {
      setSavingRound(false);
    }
  }

  async function exportCsv() {
    const res = await fetch('/api/hr/export-connectpay-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: calculatedItems }),
    });
    const csvText = await res.text();
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ConnectPay_Export_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">TSheets Sync &amp; Payroll Calculator</h1>
          <p className="text-sm text-slate-600">
            Parse TSheets PDF/MD exports or sync live QuickBooks Time, reconcile CRM worker rates &amp; fringe credits, and save a payroll round.
          </p>
        </div>

        <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-sm">
          <i className="fa-solid fa-file-arrow-up" />
          <span>{parsing ? 'Parsing Timesheet...' : 'Upload TSheets PDF / MD / TXT'}</span>
          <input
            type="file"
            accept=".pdf,.md,.txt"
            className="hidden"
            onChange={handleFileUpload}
            disabled={parsing}
          />
        </label>
      </div>

      {/* Live Sync Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Period Start</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Period End</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={handleLiveSync}
          disabled={syncingLive}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
        >
          {syncingLive ? 'Syncing QuickBooks Time...' : 'Sync Live from QuickBooks Time'}
        </button>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
          {error}
        </div>
      )}
      {savedMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-4 text-sm font-medium">
          {savedMessage}
        </div>
      )}

      {calculatedItems.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-slate-900">
                Calculated Payroll Lines ({calculatedItems.length})
              </h2>
              <p className="text-xs text-slate-500">
                Total Hours: {calculatedItems.reduce((s, i) => s + Number(i.hours_worked || 0), 0).toFixed(2)} &bull; Total Gross: $
                {calculatedItems
                  .reduce((s, i) => s + Number(i.gross_pay || 0), 0)
                  .toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={exportCsv}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                Export ConnectPay CSV
              </button>
              <button
                type="button"
                onClick={savePayrollRound}
                disabled={savingRound}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                {savingRound ? 'Saving Round...' : 'Save as Payroll Round'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Job</th>
                  <th className="px-4 py-2.5">Pay Code</th>
                  <th className="px-4 py-2.5 text-right">Hours</th>
                  <th className="px-4 py-2.5 text-right">Base Rate</th>
                  <th className="px-4 py-2.5 text-right">Fringe Credit</th>
                  <th className="px-4 py-2.5 text-right">Gross Pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {calculatedItems.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{item.employee_name}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-mono text-xs font-semibold">{item.job_number}</span>
                      <div className="text-xs text-slate-500 truncate max-w-[200px]">
                        {item.job_name}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          item.is_certified
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.pay_code}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">{Number(item.hours_worked).toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right">${Number(item.base_rate).toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right">
                      ${Number(item.fringe_credit_deducted).toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
                      ${Number(item.gross_pay).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
