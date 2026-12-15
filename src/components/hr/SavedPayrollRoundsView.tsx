'use client';

import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '@/lib/hr/api';

export interface PayrollRoundItem {
  id: string;
  round_id: string;
  employee_name: string;
  worker_id: string | null;
  worker_type: string;
  subcontractor_company: string | null;
  job_number: string;
  job_name: string;
  trade_name: string;
  pay_code: string;
  hours_worked: number;
  drive_time_hours: number;
  net_cp_hours: number;
  base_rate: number;
  fringe_rate: number;
  fringe_credit_deducted: number;
  effective_pay_rate: number;
  gross_pay: number;
  subcontractor_fee_total: number | null;
  subcontractor_fee_balance: number | null;
  is_certified: boolean;
  is_warehouse: boolean;
  notes: string | null;
  shift_details?: any[];
  created_at?: string;
}

export interface PayrollRoundSummary {
  id: string;
  round_name: string;
  period_start: string;
  period_end: string;
  round_type: string;
  storage_box: string;
  source_filename: string;
  total_workers: number;
  total_hours: number;
  total_cp_hours: number;
  total_gross_pay: number;
  status: string;
  workflow_stage?: string;
  notes?: string;
  created_at: string;
  items?: PayrollRoundItem[];
  invoices?: any[];
  cp_reports?: any[];
  audit_events?: any[];
}

interface SavedPayrollRoundsViewProps {
  onBackToDashboard: () => void;
  onOpenTSheets?: () => void;
  onReopenRound?: (round: any) => void;
}

export default function SavedPayrollRoundsView({
  onBackToDashboard,
  onOpenTSheets,
  onReopenRound,
}: SavedPayrollRoundsViewProps) {
  const [rounds, setRounds] = useState<PayrollRoundSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Search and filter
  const [searchQuery, setSearchQuery] = useState('');
  const [storageBoxFilter, setStorageBoxFilter] = useState('all');

  // Selected round for detailed modal view
  const [selectedRound, setSelectedRound] = useState<PayrollRoundSummary | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<'all' | 'certified' | 'subcontractors' | 'invoices' | 'cp_reports' | 'audit'>('all');

  const fetchRounds = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/hr/rounds');
      if (!res.ok) {
        throw new Error(`Failed to load payroll rounds (${res.status})`);
      }
      const data = await res.json();
      const mapped: PayrollRoundSummary[] = (data.rounds || []).map((r: any) => ({
        ...r,
        total_workers: r.total_workers ?? r.item_count ?? 0,
        total_hours: Number(r.total_hours || 0),
        total_cp_hours: Number(r.total_cp_hours || 0),
        total_gross_pay: Number(r.total_gross_pay ?? r.total_gross ?? 0),
        storage_box: r.storage_box || 'Box 179',
        source_filename: r.source_filename || 'Payroll Round',
      }));
      setRounds(mapped);
    } catch (err: any) {
      console.error('Error fetching payroll rounds:', err);
      setErrorMsg(err.message || 'Unable to connect to payroll rounds archive.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRounds();
  }, []);

  const openRoundDetails = async (roundId: string) => {
    setIsLoadingDetail(true);
    setDetailTab('all');
    try {
      const res = await fetch(`/api/hr/rounds/${roundId}`);
      if (!res.ok) {
        throw new Error(`Failed to load round details (${res.status})`);
      }
      const data = await res.json();
      const r = data.round || {};
      const items: PayrollRoundItem[] = data.items || [];
      setSelectedRound({
        ...r,
        total_workers: new Set(items.map((i) => i.employee_name)).size || r.total_workers || 0,
        total_hours: Number(r.total_hours || 0),
        total_cp_hours: items.filter((i) => i.is_certified).reduce((s, i) => s + Number(i.hours_worked || 0), 0),
        total_gross_pay: Number(r.total_gross_pay ?? r.total_gross ?? 0),
        storage_box: r.storage_box || 'Box 179',
        source_filename: r.source_filename || 'Payroll Round',
        items,
        invoices: data.invoices || [],
        cp_reports: data.cp_reports || [],
        audit_events: data.audit_events || [],
      });
    } catch (err: any) {
      console.error('Error fetching round detail:', err);
      alert(err.message || 'Could not load round details');
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleExportConnectPayCsv = async (round: PayrollRoundSummary) => {
    try {
      const res = await fetch('/api/hr/export-connectpay-csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ round_id: round.id }),
      });
      if (!res.ok) throw new Error('Failed to export ConnectPay CSV');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ConnectPay_${round.period_start}_${round.period_end}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.message || 'Error exporting ConnectPay CSV');
    }
  };

  const handleReopen = async (round: PayrollRoundSummary) => {
    if (!onReopenRound) return;
    if (round.items && round.items.length > 0) {
      onReopenRound(round);
      return;
    }
    try {
      const res = await fetch(`/api/hr/rounds/${round.id}`);
      if (res.ok) {
        const data = await res.json();
        onReopenRound({ ...(data.round || round), items: data.items || [] });
      } else {
        onReopenRound(round);
      }
    } catch (err) {
      console.error('Error reopening round:', err);
      onReopenRound(round);
    }
  };

  // Export CSV from saved round items
  const downloadRoundCsv = (round: PayrollRoundSummary) => {
    if (!round.items || round.items.length === 0) {
      alert('No line items recorded for this payroll round.');
      return;
    }

    const headers = [
      'Employee Name',
      'Worker Type',
      'Subcontractor Company',
      'Job Number',
      'Job Name',
      'Trade',
      'Pay Code',
      'Hours Worked',
      'Drive Time (Hrs)',
      'Net CP Hours',
      'Effective Rate ($)',
      'Gross Pay ($)',
      'Piece Rate Total ($)',
      'Subcontractor Balance ($)',
      'Certified',
      'Storage Box',
    ];

    const rows = round.items.map((it) => [
      `"${it.employee_name}"`,
      `"${it.worker_type}"`,
      `"${it.subcontractor_company || ''}"`,
      `"${it.job_number}"`,
      `"${it.job_name.replace(/"/g, '""')}"`,
      `"${it.trade_name}"`,
      `"${it.pay_code}"`,
      Number(it.hours_worked || 0).toFixed(2),
      Number(it.drive_time_hours || 0).toFixed(2),
      Number(it.net_cp_hours || 0).toFixed(2),
      Number(it.effective_pay_rate || 0).toFixed(2),
      Number(it.gross_pay || 0).toFixed(2),
      it.subcontractor_fee_total != null ? Number(it.subcontractor_fee_total).toFixed(2) : '',
      it.subcontractor_fee_balance != null ? Number(it.subcontractor_fee_balance).toFixed(2) : '',
      it.is_certified ? 'YES' : 'NO',
      `"${round.storage_box}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${round.round_name.replace(/[^a-zA-Z0-9_-]/g, '_')}_Archive.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filter rounds
  const filteredRounds = rounds.filter((r) => {
    if (storageBoxFilter !== 'all' && r.storage_box !== storageBoxFilter) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = (r.round_name || '').toLowerCase().includes(q);
      const matchFile = (r.source_filename || '').toLowerCase().includes(q);
      const matchBox = (r.storage_box || '').toLowerCase().includes(q);
      return matchName || matchFile || matchBox;
    }
    return true;
  });

  const uniqueBoxes = Array.from(new Set(rounds.map((r) => r.storage_box).filter(Boolean)));

  return (
    <div className="flex-1 flex flex-col bg-[#F1F4FD] text-[#142543] overflow-hidden select-text">
      {/* Top Banner Navigation */}
      <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between flex-shrink-0 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToDashboard}
            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-[#142543] text-xs font-bold transition flex items-center gap-2 border border-slate-200 shadow-sm"
          >
            <i className="fa-solid fa-arrow-left text-slate-500"></i>
            <span>Dashboard Home</span>
          </button>
          <div className="h-4 w-px bg-slate-200"></div>
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-folder-open text-[#2563EB] text-base"></i>
            <h1 className="text-sm font-bold text-[#142543] tracking-wide">
              Payroll Rounds Archive &amp; Multi-Year Audit Explorer
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 uppercase tracking-wider">
              Compliance Storage
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {onOpenTSheets && (
            <button
              onClick={onOpenTSheets}
              className="bg-[#2563EB] hover:bg-blue-700 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-2"
            >
              <i className="fa-solid fa-clock"></i>
              <span>Launch TSheets Uploader</span>
            </button>
          )}

          <button
            onClick={fetchRounds}
            disabled={isLoading}
            className="p-1.5 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 text-slate-600 text-xs transition shadow-sm"
            title="Refresh Archive"
          >
            <i className={`fa-solid fa-rotate-right ${isLoading ? 'animate-spin text-[#2563EB]' : ''}`}></i>
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex-1 flex flex-col overflow-y-auto p-6 max-w-7xl mx-auto w-full space-y-6">
        {/* Header Hero Banner */}
        <div className="bg-white border border-[#DDE5F5] p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shadow-sm">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200 text-xs font-bold mb-2">
              <i className="fa-solid fa-box-archive"></i>
              <span>Long-Term Audit Retention (Federal 3-Year &amp; State Standards)</span>
            </div>
            <h2 className="text-xl font-black text-[#142543]">Historical Payroll Rounds &amp; Batches</h2>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Consult saved payroll cycles, verify itemized worker breakdowns, check drive-time deductions, inspect subcontractor piece-rate deductions, and locate physical paper folders via Storage Box indices.
            </p>
          </div>

          <div className="flex items-center gap-3 bg-[#F1F4FD] p-3 rounded-xl border border-slate-200 text-xs font-mono shadow-inner">
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold">Total Rounds</span>
              <strong className="text-[#142543] text-base">{rounds.length}</strong>
            </div>
            <div className="w-px h-8 bg-slate-200"></div>
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold">Storage Boxes</span>
              <strong className="text-amber-700 text-base">{uniqueBoxes.length || 1}</strong>
            </div>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="bg-white border border-slate-200 p-4 rounded-xl flex flex-col sm:flex-row justify-between items-center gap-3 shadow-sm">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search rounds by title, filename, or storage box (e.g. 'Box 179')..."
            className="w-full sm:max-w-md bg-[#F1F4FD] border border-slate-200 text-[#142543] rounded-lg px-3 py-1.5 text-xs placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
          />

          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <span className="text-xs text-slate-500 font-bold">Filter Box:</span>
            <select
              value={storageBoxFilter}
              onChange={(e) => setStorageBoxFilter(e.target.value)}
              className="bg-[#F1F4FD] border border-slate-200 text-[#142543] rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-[#2563EB] font-mono"
            >
              <option value="all">All Storage Boxes</option>
              {uniqueBoxes.map((box) => (
                <option key={box} value={box}>
                  {box}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Error message */}
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-[#B70020] p-4 rounded-xl text-xs flex justify-between items-center">
            <span className="flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation"></i>
              <span>{errorMsg}</span>
            </span>
            <button onClick={fetchRounds} className="underline text-[#B70020] font-bold ml-4">
              Retry
            </button>
          </div>
        )}

        {/* Rounds Table */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          {isLoading ? (
            <div className="p-12 text-center text-xs text-slate-500">
              <span className="inline-block w-4 h-4 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mr-2"></span>
              Loading historical payroll rounds...
            </div>
          ) : filteredRounds.length === 0 ? (
            <div className="p-12 text-center text-slate-500 space-y-3">
              <div className="text-3xl text-slate-400">
                <i className="fa-regular fa-folder-open"></i>
              </div>
              <p className="text-sm font-bold text-[#142543]">No Payroll Rounds Recorded Yet</p>
              <p className="text-xs max-w-md mx-auto text-slate-500">
                Process a timesheet batch via the <strong>TSheets Sync</strong> tool and click <strong>&quot;Save Payroll Round&quot;</strong> to establish a permanent audit snapshot here.
              </p>
              {onOpenTSheets && (
                <button
                  onClick={onOpenTSheets}
                  className="bg-[#2563EB] hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-bold transition shadow-sm"
                >
                  Go to TSheets Sync
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Round Name &amp; Period</th>
                    <th className="py-3 px-3">Storage Box</th>
                    <th className="py-3 px-3 text-center">Workers</th>
                    <th className="py-3 px-3 text-right">Total Hours</th>
                    <th className="py-3 px-3 text-right">Certified (CP)</th>
                    <th className="py-3 px-3 text-right">Total Gross</th>
                    <th className="py-3 px-3">Source File</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                  {filteredRounds.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4 font-sans">
                        <div className="font-bold text-[#142543] text-sm hover:text-[#2563EB] cursor-pointer" onClick={() => openRoundDetails(r.id)}>
                          {r.round_name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          Period: {r.period_start} &rarr; {r.period_end}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-sans">
                        <span className="inline-block px-2.5 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 font-mono">
                          ðŸ“ {r.storage_box || 'Box 179'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-[#142543]">
                        {r.total_workers}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-[#142543]">
                        {Number(r.total_hours || 0).toFixed(2)}h
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-emerald-600">
                        {Number(r.total_cp_hours || 0).toFixed(2)}h
                      </td>
                      <td className="py-3 px-3 text-right font-black text-[#142543]">
                        ${Number(r.total_gross_pay || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 font-sans text-slate-500 max-w-[150px] truncate" title={r.source_filename}>
                        {r.source_filename || 'TSheet Upload'}
                      </td>
                      <td className="py-3 px-3 text-right font-sans">
                        <div className="flex items-center justify-end gap-2">
                          {onReopenRound && (
                            <button
                              onClick={() => handleReopen(r)}
                              className="px-2.5 py-1 bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 rounded text-xs font-bold transition shadow-sm flex items-center gap-1.5"
                              title="Reopen round into TSheets editor to make changes or resume drafting"
                            >
                              <i className="fa-solid fa-folder-open text-amber-600"></i>
                              <span>Reopen</span>
                            </button>
                          )}
                          <button
                            onClick={() => openRoundDetails(r.id)}
                            className="px-3 py-1 bg-[#2563EB] hover:bg-blue-700 text-white rounded text-xs font-bold transition shadow-sm"
                          >
                            Inspect &rarr;
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Round Details Inspector Modal */}
      {selectedRound && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-5xl w-full flex flex-col max-h-[90vh] overflow-hidden animate-fadeIn">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-200 bg-[#F8FAFC] flex justify-between items-start">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono">
                    ðŸ“ {selectedRound.storage_box}
                  </span>
                  <span className="text-xs font-mono text-slate-500">
                    Archived: {new Date(selectedRound.created_at).toLocaleDateString()}
                  </span>
                </div>
                <h3 className="text-lg font-black text-[#142543] mt-1">
                  {selectedRound.round_name}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Pay Period: {selectedRound.period_start} to {selectedRound.period_end} &bull; Source: {selectedRound.source_filename}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {onReopenRound && (
                  <button
                    onClick={() => {
                      handleReopen(selectedRound);
                      setSelectedRound(null);
                    }}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                    title="Reopen round into TSheets editor to make changes or resume drafting"
                  >
                    <i className="fa-solid fa-folder-open text-amber-600"></i>
                    <span>Reopen &amp; Edit</span>
                  </button>
                )}
                <button
                  onClick={() => handleExportConnectPayCsv(selectedRound)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                  title="Export ConnectPay CSV for Accounting"
                >
                  <i className="fa-solid fa-file-csv"></i>
                  <span>ConnectPay CSV</span>
                </button>
                <button
                  onClick={() => downloadRoundCsv(selectedRound)}
                  className="px-3 py-1.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                  title="Download line-item CSV audit report"
                >
                  <i className="fa-solid fa-download"></i>
                  <span>Audit CSV</span>
                </button>
                <button
                  onClick={() => setSelectedRound(null)}
                  className="text-slate-400 hover:text-slate-700 font-bold text-xl px-2 py-1 rounded"
                >
                  âœ•
                </button>
              </div>
            </div>

            {/* Modal KPI bar */}
            <div className="bg-[#F1F4FD] border-b border-slate-200 px-6 py-3 flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
              <div>
                <span className="text-slate-500">Total Workers: </span>
                <strong className="text-[#142543] font-bold">{selectedRound.total_workers}</strong>
              </div>
              <div>
                <span className="text-slate-500">Total Hours: </span>
                <strong className="text-[#142543] font-bold">{Number(selectedRound.total_hours || 0).toFixed(2)}h</strong>
              </div>
              <div>
                <span className="text-[#2563EB]">Certified (CP) Hours: </span>
                <strong className="text-[#2563EB] font-bold">{Number(selectedRound.total_cp_hours || 0).toFixed(2)}h</strong>
              </div>
              <div>
                <span className="text-slate-500">Total Gross: </span>
                <strong className="text-emerald-700 font-bold">
                  ${Number(selectedRound.total_gross_pay || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </div>
            </div>

            {/* Tabs for Filtering Lines */}
            <div className="bg-white border-b border-slate-200 px-6 py-2 flex items-center gap-2 text-xs">
              <button
                onClick={() => setDetailTab('all')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  detailTab === 'all' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                All Entries ({selectedRound.items?.length || 0})
              </button>
              <button
                onClick={() => setDetailTab('certified')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  detailTab === 'certified' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                Certified Jobs ({selectedRound.items?.filter((i) => i.is_certified).length || 0})
              </button>
              <button
                onClick={() => setDetailTab('invoices')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  detailTab === 'invoices' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                Sub Invoices ({selectedRound.invoices?.length || 0})
              </button>
              <button
                onClick={() => setDetailTab('cp_reports')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  detailTab === 'cp_reports' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                WH-347 Reports ({selectedRound.cp_reports?.length || 0})
              </button>
              <button
                onClick={() => setDetailTab('audit')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  detailTab === 'audit' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                Audit Log ({selectedRound.audit_events?.length || 0})
              </button>
              <button
                onClick={() => setDetailTab('subcontractors')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  detailTab === 'subcontractors' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                Subcontractors / 1099 ({selectedRound.items?.filter((i) => i.worker_type === 'subcontractor' || i.subcontractor_fee_total).length || 0})
              </button>
            </div>

            {/* Line Items Table */}
            <div className="p-6 overflow-y-auto flex-1">
              {isLoadingDetail ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  <span className="inline-block w-4 h-4 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin mr-2"></span>
                  Loading pay period audit data...
                </div>
              ) : detailTab === 'invoices' ? (
                !selectedRound.invoices || selectedRound.invoices.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    No subcontractor invoices linked to this payroll round yet.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px]">
                        <tr>
                          <th className="py-2.5 px-3">Invoice #</th>
                          <th className="py-2.5 px-3">Job # &amp; Name</th>
                          <th className="py-2.5 px-3">Contractor</th>
                          <th className="py-2.5 px-3 text-right">Amount</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Reviewed By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {selectedRound.invoices.map((inv: any) => (
                          <tr key={inv.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-mono font-bold text-[#142543]">{inv.invoice_number}</td>
                            <td className="py-2.5 px-3">
                              <span className="font-mono font-bold text-blue-700">{inv.job_number || '—'}</span>{' '}
                              <span className="text-slate-600">{inv.job_name || ''}</span>
                            </td>
                            <td className="py-2.5 px-3">{inv.contractor_name}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold">
                              ${Number(inv.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                inv.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : inv.status === 'denied'
                                    ? 'bg-red-50 text-red-700'
                                    : 'bg-amber-50 text-amber-800'
                              }`}>
                                {inv.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-500">{inv.reviewed_by || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : detailTab === 'cp_reports' ? (
                !selectedRound.cp_reports || selectedRound.cp_reports.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    No WH-347 / Certified Payroll reports generated for this pay period yet.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px]">
                        <tr>
                          <th className="py-2.5 px-3">Job # &amp; Name</th>
                          <th className="py-2.5 px-3">Form / Report #</th>
                          <th className="py-2.5 px-3 text-right">Workers</th>
                          <th className="py-2.5 px-3 text-right">Hours</th>
                          <th className="py-2.5 px-3 text-right">Gross Pay</th>
                          <th className="py-2.5 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {selectedRound.cp_reports.map((rep: any) => (
                          <tr key={rep.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3">
                              <span className="font-mono font-bold text-blue-700">{rep.job_number}</span>{' '}
                              <span>{rep.job_name}</span>
                            </td>
                            <td className="py-2.5 px-3 font-mono">
                              {rep.report_type || 'WH-347'} #{rep.payroll_number || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">{rep.total_workers ?? 0}</td>
                            <td className="py-2.5 px-3 text-right font-mono">{Number(rep.total_hours || 0).toFixed(2)}h</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                              ${Number(rep.total_gross_pay || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold uppercase">
                                {rep.status || 'generated'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : detailTab === 'audit' ? (
                !selectedRound.audit_events || selectedRound.audit_events.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    No workflow audit events recorded for this payroll round yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {selectedRound.audit_events.map((ev: any) => (
                      <div key={ev.id} className="px-4 py-3 bg-white flex items-center justify-between gap-4 text-xs">
                        <div>
                          <span className="font-mono font-bold text-[#142543] uppercase">{ev.action_type}</span>
                          <span className="text-slate-500 ml-2">by {ev.actor_email} ({ev.actor_role})</span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">
                          {ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              ) : !selectedRound.items || selectedRound.items.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No T-Sheet line items saved for this payroll round yet.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px]">
                      <tr>
                        <th className="py-2.5 px-3">Worker &amp; Type</th>
                        <th className="py-2.5 px-3">Job # &amp; Description</th>
                        <th className="py-2.5 px-3">Trade</th>
                        <th className="py-2.5 px-3 text-right">Gross Hrs</th>
                        <th className="py-2.5 px-3 text-right">Drive Time</th>
                        <th className="py-2.5 px-3 text-right">Net CP Hrs</th>
                        <th className="py-2.5 px-3 text-right">Rate</th>
                        <th className="py-2.5 px-3 text-right">Gross Pay</th>
                        <th className="py-2.5 px-3 text-right">Piece Rate Bal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                      {selectedRound.items
                        .filter((it) => {
                          if (detailTab === 'certified' && !it.is_certified) return false;
                          if (detailTab === 'subcontractors' && it.worker_type !== 'subcontractor' && !it.subcontractor_fee_total) return false;
                          return true;
                        })
                        .map((it, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/80">
                            <td className="py-2.5 px-3 font-sans">
                              <div className="font-bold text-[#142543]">{it.employee_name}</div>
                              <div className="text-[10px] text-slate-500">
                                {it.worker_type === 'subcontractor'
                                  ? `Subcontractor: ${it.subcontractor_company || '1099'}`
                                  : 'In-House (W-2)'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-sans">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-[#2563EB] bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded text-[11px]">
                                  {it.job_number}
                                </span>
                                {it.is_certified && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                    ðŸ›ï¸ CP
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[200px]">{it.job_name}</div>
                            </td>
                            <td className="py-2.5 px-3 font-sans text-slate-600">{it.trade_name}</td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#142543]">
                              {Number(it.hours_worked || 0).toFixed(2)}h
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-500">
                              {it.drive_time_hours ? `${Number(it.drive_time_hours).toFixed(2)}h` : '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-emerald-600">
                              {Number(it.net_cp_hours || 0).toFixed(2)}h
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-700">
                              ${Number(it.effective_pay_rate || 0).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#142543]">
                              ${Number(it.gross_pay || 0).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {it.subcontractor_fee_balance != null ? (
                                <span className="font-bold text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded">
                                  ${Number(it.subcontractor_fee_balance).toFixed(2)}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-200 bg-[#F8FAFC] flex justify-between items-center text-xs text-slate-500">
              <div>
                Audit reference: <strong className="text-[#142543]">{selectedRound.round_name}</strong> &bull; Location: <strong className="text-[#142543]">{selectedRound.storage_box}</strong>
              </div>
              <button
                onClick={() => setSelectedRound(null)}
                className="px-4 py-1.5 bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 rounded-lg font-bold transition shadow-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
