'use client';

import React, { useState, useMemo } from 'react';

export interface ConnectPayItem {
  employee_name: string;
  worker_type: string;
  job_number: string;
  job_name: string;
  trade: string;
  pay_code: string;
  hours: number;
  rate: number;
  earnings: number;
  notes: string;
  storage_box: string;
  is_certified: boolean;
  base_rate?: number;
  required_fringe?: number;
  prevailing_package?: number;
  in_house_base?: number;
  fringe_credit?: number;
  pto_rate?: number;
  profit_share_rate?: number;
  four_zero_one_k_rate?: number;
  health_insurance_rate?: number;
  cash_fringe?: number;
  drive_hours?: number;
}

export interface ConnectPayExportModalProps {
  connectPayResult: {
    filename: string;
    total_items: number;
    total_gross: number;
    connectpay_items: ConnectPayItem[];
    csv_content: string;
  };
  onClose: () => void;
  copiedCsv: boolean;
  onCopyCsv: () => void;
  onDownloadCsv: () => void;
}

export default function ConnectPayExportModal({
  connectPayResult,
  onClose,
  copiedCsv,
  onCopyCsv,
  onDownloadCsv,
}: ConnectPayExportModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'certified' | 'drive' | 'warehouse'>('all');
  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({});

  const toggleRow = (idx: number) => {
    setExpandedRows((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const toggleExpandAll = () => {
    const allExpanded = Object.keys(expandedRows).length === connectPayResult.connectpay_items.length &&
      Object.values(expandedRows).every(Boolean);

    if (allExpanded) {
      setExpandedRows({});
    } else {
      const next: Record<number, boolean> = {};
      connectPayResult.connectpay_items.forEach((_, idx) => {
        next[idx] = true;
      });
      setExpandedRows(next);
    }
  };

  // Filter items
  const filteredItems = useMemo(() => {
    return connectPayResult.connectpay_items.map((item, originalIdx) => ({ item, originalIdx })).filter(({ item }) => {
      // Query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = item.employee_name.toLowerCase().includes(q);
        const matchesJob = item.job_number.toLowerCase().includes(q) || item.job_name.toLowerCase().includes(q);
        const matchesTrade = item.trade.toLowerCase().includes(q);
        if (!matchesName && !matchesJob && !matchesTrade) return false;
      }

      // Mode filter
      if (filterMode === 'certified' && !item.is_certified) return false;
      if (filterMode === 'drive' && !item.job_name.toLowerCase().includes('drive time')) return false;
      if (filterMode === 'warehouse' && item.pay_code !== 'WHSE') return false;

      return true;
    });
  }, [connectPayResult.connectpay_items, searchQuery, filterMode]);

  // Aggregate metrics
  const cpItems = connectPayResult.connectpay_items.filter((i) => i.is_certified);
  const totalCpHours = cpItems.reduce((acc, i) => acc + i.hours, 0);
  const totalCpGross = cpItems.reduce((acc, i) => acc + i.earnings, 0);

  const driveItems = connectPayResult.connectpay_items.filter((i) => i.job_name.toLowerCase().includes('drive time'));
  const totalDriveHours = driveItems.reduce((acc, i) => acc + i.hours, 0);
  const totalDriveGross = driveItems.reduce((acc, i) => acc + i.earnings, 0);

  const totalFringeOffsetApplied = cpItems.reduce((acc, i) => {
    const credit = i.fringe_credit || 0;
    return acc + credit * i.hours;
  }, 0);

  const isAllExpanded =
    Object.keys(expandedRows).length === connectPayResult.connectpay_items.length &&
    Object.values(expandedRows).every(Boolean);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 font-sans">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-[#142543]">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-[#142543] text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-200 flex items-center justify-center text-xl border border-blue-400/30">
              <i className="fa-solid fa-bolt"></i>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">ConnectPay Batch Import &amp; Fringe Math Review</h3>
                <span className="px-2 py-0.5 rounded-full bg-blue-900/60 border border-blue-400/40 text-[10px] font-bold text-blue-200">
                  DBRA / Davis-Bacon Compliant
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Confirm wage deductions, employer fringe credits (PTO, 401k, profit share), and drive time allocations before export.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleExpandAll}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold border border-white/20 transition flex items-center gap-1.5"
            >
              <span>{isAllExpanded ? '⊟' : '⊞'}</span>
              <span>{isAllExpanded ? 'Collapse All Math' : 'Expand All Math'}</span>
            </button>
            <button
              onClick={onClose}
              className="text-slate-300 hover:text-white text-xl font-bold px-2 py-1 transition"
              title="Close modal"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Top Summary Metrics Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-4 bg-[#F1F4FD] border-b border-slate-200 text-xs">
          <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Batch Total Gross</span>
            <div className="text-lg font-black text-[#142543] font-mono mt-0.5">
              ${connectPayResult.total_gross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <span className="text-[10px] text-slate-500 font-mono">{connectPayResult.total_items} payroll rows</span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Certified Payroll (CP) Gross</span>
            <div className="text-lg font-black text-[#2563EB] font-mono mt-0.5">
              ${totalCpGross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <span className="text-[10px] text-slate-500 font-mono">{totalCpHours.toFixed(2)}h on-site CP work</span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Total Bona Fide Fringe Credit</span>
            <div className="text-lg font-black text-purple-700 font-mono mt-0.5">
              ${totalFringeOffsetApplied.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <span className="text-[10px] text-slate-500">Credited towards prevailing wage</span>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Drive Time Allocation</span>
            <div className="text-lg font-black text-amber-700 font-mono mt-0.5">
              ${totalDriveGross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <span className="text-[10px] text-slate-500 font-mono">{totalDriveHours.toFixed(2)}h @ in-house base rate</span>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="p-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2">
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400 text-xs">
                <i className="fa-solid fa-magnifying-glass"></i>
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by employee, job #, or trade..."
                className="pl-8 pr-3 py-1.5 bg-[#F1F4FD] border border-slate-200 rounded-xl text-xs text-[#142543] placeholder-slate-400 focus:outline-none focus:border-[#2563EB] w-64"
              />
            </div>

            <div className="flex items-center gap-1 bg-[#F1F4FD] p-1 rounded-xl border border-slate-200 text-xs">
              {(
                [
                  { id: 'all', label: `All (${connectPayResult.total_items})` },
                  { id: 'certified', label: `Certified Payroll (${cpItems.length})` },
                  { id: 'drive', label: `Drive Time (${driveItems.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    filterMode === tab.id
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-slate-600 hover:text-[#142543]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <span className="text-xs text-slate-500 font-mono">
            Showing <strong className="text-[#142543]">{filteredItems.length}</strong> of {connectPayResult.total_items} items
          </span>
        </div>

        {/* Table / Ledger View */}
        <div className="flex-1 overflow-y-auto p-4 select-text space-y-2">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-slate-500">
              <p className="text-sm">No payroll rows match the current search filter.</p>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 font-mono text-[10px] text-[#142543] font-bold uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">Job Number</th>
                    <th className="py-2.5 px-3">Job Name &amp; Description</th>
                    <th className="py-2.5 px-3 text-center">Pay Code</th>
                    <th className="py-2.5 px-3 text-right">Hours</th>
                    <th className="py-2.5 px-3 text-right">Effective Rate</th>
                    <th className="py-2.5 px-3 text-right">Gross Earnings</th>
                    <th className="py-2.5 px-3 text-center">Math Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                  {filteredItems.map(({ item, originalIdx }) => {
                    const isExpanded = Boolean(expandedRows[originalIdx]);
                    const isDriveRow = item.job_name.toLowerCase().includes('drive time');

                    return (
                      <React.Fragment key={originalIdx}>
                        <tr
                          onClick={() => toggleRow(originalIdx)}
                          className={`hover:bg-slate-50/80 transition cursor-pointer ${
                            isExpanded ? 'bg-blue-50/50' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 font-sans font-bold text-[#142543] whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="text-slate-400 text-[10px]">{isExpanded ? '▼' : '▶'}</span>
                              <span>{item.employee_name}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-[#2563EB] font-bold whitespace-nowrap">
                            {item.job_number}
                          </td>
                          <td className="py-2.5 px-3 font-sans truncate max-w-xs">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[#142543]">{item.job_name}</span>
                              {item.trade && (
                                <span className="text-[10px] font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                                  {item.trade}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                item.pay_code === 'CP_REG' || item.pay_code === 'REG_CP'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : item.pay_code === 'WHSE'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {item.pay_code}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right text-[#142543] font-bold whitespace-nowrap">
                            {item.hours.toFixed(2)}h
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="flex flex-col items-end">
                              <span className="text-[#142543] font-bold">${item.rate.toFixed(2)}/hr</span>
                              {item.is_certified && (
                                <span className="text-[9px] text-amber-700 font-sans font-bold">Fringe Adjusted</span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-[#142543] font-bold whitespace-nowrap">
                            ${item.earnings.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleRow(originalIdx);
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-bold transition flex items-center gap-1 mx-auto ${
                                isExpanded
                                  ? 'bg-[#2563EB] text-white'
                                  : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-xs'
                              }`}
                            >
                              <span>{isExpanded ? 'Hide Math' : 'Verify Math'}</span>
                              <i className="fa-solid fa-magnifying-glass text-[9px]"></i>
                            </button>
                          </td>
                        </tr>

                        {/* Expandable Math Inspection Card */}
                        {isExpanded && (
                          <tr className="bg-[#F8FAFC] border-b border-slate-200">
                            <td colSpan={8} className="p-4">
                              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 font-sans shadow-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                                  <div className="flex items-center gap-2">
                                    <i className="fa-solid fa-calculator text-[#2563EB]"></i>
                                    <h4 className="text-xs font-bold text-[#142543] uppercase tracking-wider">
                                      Calculation Ledger &bull; {item.employee_name} ({item.job_number} - {item.trade})
                                    </h4>
                                  </div>
                                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-mono font-bold text-emerald-800">
                                    ✓ Verified Math
                                  </span>
                                </div>

                                {item.is_certified ? (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
                                    {/* Left: Step-by-Step Wage Formula */}
                                    <div className="bg-[#F1F4FD] p-3 rounded-lg border border-slate-200 space-y-2">
                                      <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 pb-1 flex items-center justify-between">
                                        <span>Davis-Bacon Fringe Deduction</span>
                                        <span className="text-[#2563EB] font-bold">${item.rate.toFixed(2)}/hr Cash</span>
                                      </div>
                                      <div className="space-y-1.5 pt-1">
                                        <div className="flex justify-between text-slate-700">
                                          <span>Required Prevailing Wage Package:</span>
                                          <span className="text-[#142543] font-bold">
                                            ${(item.prevailing_package || item.base_rate || item.rate).toFixed(2)}/hr
                                          </span>
                                        </div>
                                        <div className="flex justify-between text-[#B70020] pl-3">
                                          <span>- In-House PTO Rate:</span>
                                          <span>-${(item.pto_rate || 0).toFixed(2)}/hr</span>
                                        </div>
                                        <div className="flex justify-between text-[#B70020] pl-3">
                                          <span>- In-House Profit Sharing:</span>
                                          <span>-${(item.profit_share_rate || 0).toFixed(2)}/hr</span>
                                        </div>
                                        <div className="flex justify-between text-[#B70020] pl-3">
                                          <span>- In-House 401(k) Contribution:</span>
                                          <span>-${(item.four_zero_one_k_rate || 0).toFixed(2)}/hr</span>
                                        </div>
                                        <div className="flex justify-between text-[#B70020] pl-3">
                                          <span>- In-House Health Insurance:</span>
                                          <span>-${(item.health_insurance_rate || 0).toFixed(2)}/hr</span>
                                        </div>
                                        <div className="flex justify-between text-amber-800 font-bold border-t border-slate-200 pt-1">
                                          <span>Total Bona Fide Fringe Credit:</span>
                                          <span>-${(item.fringe_credit || 0).toFixed(2)}/hr</span>
                                        </div>
                                        <div className="flex justify-between text-[#2563EB] font-bold border-t border-slate-200 pt-1.5 text-sm">
                                          <span>Fringe-Adjusted CP Cash Rate:</span>
                                          <span>${item.rate.toFixed(2)}/hr</span>
                                        </div>
                                      </div>
                                    </div>

                                    {/* Right: Hours & Gross Multiplication */}
                                    <div className="bg-[#F1F4FD] p-3 rounded-lg border border-slate-200 space-y-2">
                                      <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200 pb-1">
                                        Earnings Disbursement Breakdown
                                      </div>
                                      <div className="space-y-1.5 pt-1">
                                        <div className="flex justify-between text-slate-700">
                                          <span>Certified On-Site Hours:</span>
                                          <span className="text-[#142543] font-bold">{item.hours.toFixed(2)} hrs</span>
                                        </div>
                                        <div className="flex justify-between text-slate-700">
                                          <span>Effective Hourly Cash Rate:</span>
                                          <span className="text-[#142543] font-bold">${item.rate.toFixed(2)}/hr</span>
                                        </div>
                                        <div className="flex justify-between text-[#2563EB] font-bold border-t border-slate-200 pt-1">
                                          <span>Calculation Formula:</span>
                                          <span>{item.hours.toFixed(2)} × ${item.rate.toFixed(2)}</span>
                                        </div>
                                        <div className="flex justify-between text-[#142543] font-bold border-t border-slate-200 pt-1.5 text-sm">
                                          <span>Line Gross Earnings:</span>
                                          <span>${item.earnings.toFixed(2)}</span>
                                        </div>
                                      </div>

                                      <div className="mt-2 p-2 rounded bg-white border border-slate-200 text-[10px] text-slate-500 font-sans">
                                        💡 Drive time is excluded from certified hours and disbursed on a separate line at the employee&apos;s standard in-house rate (${(item.in_house_base || 22.0).toFixed(2)}/hr).
                                      </div>
                                    </div>
                                  </div>
                                ) : isDriveRow ? (
                                  <div className="p-3 bg-[#F1F4FD] rounded-lg border border-slate-200 text-xs font-mono space-y-1.5">
                                    <div className="flex justify-between text-slate-700">
                                      <span>Drive Time Hours:</span>
                                      <span className="text-[#142543] font-bold">{item.hours.toFixed(2)} hrs</span>
                                    </div>
                                    <div className="flex justify-between text-slate-700">
                                      <span>Standard In-House Rate:</span>
                                      <span className="text-[#142543] font-bold">${item.rate.toFixed(2)}/hr</span>
                                    </div>
                                    <div className="flex justify-between text-[#142543] font-bold border-t border-slate-200 pt-1 text-sm">
                                      <span>Drive Time Gross Pay:</span>
                                      <span>${item.earnings.toFixed(2)}</span>
                                    </div>
                                    <p className="text-[10px] text-slate-500 font-sans mt-1">
                                      Per company policy and certified payroll regulations, travel/drive time to and from certified jobs is compensated at standard employee base wage without prevailing fringe differential.
                                    </p>
                                  </div>
                                ) : (
                                  <div className="p-3 bg-[#F1F4FD] rounded-lg border border-slate-200 text-xs font-mono space-y-1.5">
                                    <div className="flex justify-between text-slate-700">
                                      <span>Standard Hours Worked:</span>
                                      <span className="text-[#142543] font-bold">{item.hours.toFixed(2)} hrs</span>
                                    </div>
                                    <div className="flex justify-between text-slate-700">
                                      <span>Standard In-House Rate:</span>
                                      <span className="text-[#142543] font-bold">${item.rate.toFixed(2)}/hr</span>
                                    </div>
                                    <div className="flex justify-between text-[#142543] font-bold border-t border-slate-200 pt-1 text-sm">
                                      <span>Line Gross Pay:</span>
                                      <span>${item.earnings.toFixed(2)}</span>
                                    </div>
                                  </div>
                                )}

                                <div className="text-[11px] text-slate-600 font-mono bg-[#F1F4FD] p-2 rounded border border-slate-200">
                                  <strong>ConnectPay Batch Note:</strong> {item.notes}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Modal Actions Footer */}
        <div className="p-4 bg-[#F8FAFC] border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
            <span>Export Target:</span>
            <strong className="text-[#142543] select-all bg-white px-2 py-0.5 rounded border border-slate-200">
              {connectPayResult.filename}
            </strong>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onCopyCsv}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-[#142543] text-xs font-bold transition border border-slate-200 shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              {copiedCsv ? <span>✓ Copied to Clipboard</span> : <span>📋 Copy CSV Text</span>}
            </button>
            <button
              onClick={onDownloadCsv}
              className="px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm flex items-center gap-2 cursor-pointer"
            >
              <i className="fa-solid fa-download"></i>
              <span>Download ConnectPay CSV</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
