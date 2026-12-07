'use client';

import React, { useState } from 'react';
import { EmployeeDetailsSummary, EmployeeJoinedData } from '@/types/payroll';

interface EmployeeDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  summary: EmployeeDetailsSummary | null;
  isLoading: boolean;
  onSaveUpdates: (updatedData: Partial<EmployeeJoinedData> & {
    base_hourly_rate?: number;
    vacation_rate?: number;
    holiday_rate?: number;
    profit_sharing_rate?: number | null;
    profit_share_rate?: number | null;
    pto_rate?: number | null;
    four_zero_one_k_rate?: number | null;
    health_insurance_rate?: number | null;
    has_401k?: boolean;
    has_health_insurance?: boolean;
    change_notes?: string;
  }) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning', message: string) => void;
}

export default function EmployeeDetailModal({
  isOpen,
  onClose,
  summary,
  isLoading,
  onSaveUpdates,
  onToast,
}: EmployeeDetailModalProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'rate_history' | 'recent_jobs' | 'audit_trail' | 'edit'>('overview');
  const [isSaving, setIsSaving] = useState(false);

  // Editable Form State
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    date_of_hire: '',
    status: 'Active',
    base_hourly_rate: 0,
    vacation_rate: 0,
    holiday_rate: 0,
    pto_rate: 0,
    profit_sharing_rate: '',
    four_zero_one_k_rate: '',
    health_insurance_rate: '',
    has_401k: false,
    has_health_insurance: false,
    change_notes: '',
  });

  // Populate edit form whenever summary loads
  React.useEffect(() => {
    if (summary?.employee) {
      const emp = summary.employee;
      const vac = emp.current_rate?.vacation_rate || 0;
      const hol = emp.current_rate?.holiday_rate || 0;
      const pto =
        emp.current_rate?.pto_rate !== null && emp.current_rate?.pto_rate !== undefined
          ? emp.current_rate.pto_rate
          : Number((vac + hol).toFixed(2));
      const prof =
        emp.current_rate?.profit_share_rate !== null && emp.current_rate?.profit_share_rate !== undefined
          ? String(emp.current_rate.profit_share_rate)
          : emp.current_rate?.profit_sharing_rate !== null && emp.current_rate?.profit_sharing_rate !== undefined
          ? String(emp.current_rate.profit_sharing_rate)
          : '';
      const k401 =
        emp.current_rate?.four_zero_one_k_rate !== null && emp.current_rate?.four_zero_one_k_rate !== undefined
          ? String(emp.current_rate.four_zero_one_k_rate)
          : '';
      const healthRate =
        emp.current_rate?.health_insurance_rate !== null && emp.current_rate?.health_insurance_rate !== undefined
          ? String(emp.current_rate.health_insurance_rate)
          : '';

      setEditForm({
        first_name: emp.first_name || '',
        last_name: emp.last_name || '',
        date_of_hire: emp.date_of_hire || '',
        status: emp.status || 'Active',
        base_hourly_rate: emp.current_rate?.base_hourly_rate || 0,
        vacation_rate: vac,
        holiday_rate: hol,
        pto_rate: pto,
        profit_sharing_rate: prof,
        four_zero_one_k_rate: k401,
        health_insurance_rate: healthRate,
        has_401k: Boolean(emp.benefits?.has_401k || (Number(k401) > 0)),
        has_health_insurance: Boolean(emp.benefits?.has_health_insurance || (Number(healthRate) > 0)),
        change_notes: '',
      });
    }
  }, [summary]);

  if (!isOpen) return null;

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm.first_name.trim() || !editForm.last_name.trim()) {
      onToast('error', 'First and last name are required.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveUpdates({
        first_name: editForm.first_name.trim(),
        last_name: editForm.last_name.trim(),
        date_of_hire: editForm.date_of_hire || null,
        status: editForm.status,
        base_hourly_rate: Number(editForm.base_hourly_rate) || 0,
        vacation_rate: Number(editForm.vacation_rate) || 0,
        holiday_rate: Number(editForm.holiday_rate) || 0,
        pto_rate: Number(editForm.pto_rate) || 0,
        profit_sharing_rate: editForm.profit_sharing_rate ? Number(editForm.profit_sharing_rate) : null,
        profit_share_rate: editForm.profit_sharing_rate ? Number(editForm.profit_sharing_rate) : null,
        four_zero_one_k_rate: editForm.four_zero_one_k_rate ? Number(editForm.four_zero_one_k_rate) : 0,
        health_insurance_rate: editForm.health_insurance_rate ? Number(editForm.health_insurance_rate) : 0,
        has_401k: editForm.has_401k,
        has_health_insurance: editForm.has_health_insurance,
        change_notes: editForm.change_notes || 'HR Admin Manual Adjustment',
      });
      onToast('success', 'Employee payroll record updated and changes tracked in audit trail!');
      setActiveTab('overview');
    } catch (err: any) {
      onToast('error', err.message || 'Failed to save updates.');
    } finally {
      setIsSaving(false);
    }
  };

  const emp = summary?.employee;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fadeIn">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl max-w-4xl w-full flex flex-col overflow-hidden my-auto max-h-[92vh]">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex justify-between items-start bg-slate-950 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center text-xl font-bold">
              {emp ? `${emp.first_name[0]}${emp.last_name[0]}` : '👤'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">
                  {emp ? emp.full_name : 'Employee Profile'}
                </h2>
                {emp && (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      emp.status === 'Active'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : 'bg-amber-950 text-amber-300 border border-amber-800'
                    }`}
                  >
                    {emp.status}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-[11px] font-mono text-slate-400">
                  UUID: {emp?.employee_id || '...'}
                </p>
                {emp?.tsheets_user_id && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800">
                    T-Sheets #{emp.tsheets_user_id}
                  </span>
                )}
                {emp?.username && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    @{emp.username}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab(activeTab === 'edit' ? 'overview' : 'edit')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border ${
                activeTab === 'edit'
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-blue-300 border-slate-700'
              }`}
            >
              <span>✏️</span>
              <span>{activeTab === 'edit' ? 'Cancel Edit' : 'Edit Employee'}</span>
            </button>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white text-lg font-bold p-1 ml-2"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-5 gap-1 shrink-0 overflow-x-auto">
          {[
            { id: 'overview', label: 'Overview & Compensation', icon: '👤' },
            { id: 'recent_jobs', label: `Recent Projects (${summary?.recent_jobs.length || 0})`, icon: '🏢' },
            { id: 'rate_history', label: `Rate History (${summary?.rate_history.length || 0})`, icon: '📈' },
            { id: 'audit_trail', label: `Change Audit Trail (${summary?.audit_logs.length || 0})`, icon: '🛡️' },
            { id: 'edit', label: 'HR Editor', icon: '✏️' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-4 py-3 text-xs font-bold transition border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-blue-500 text-blue-400 bg-blue-950/30'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading && !summary ? (
            <div className="py-20 text-center space-y-3">
              <span className="inline-block w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin"></span>
              <p className="text-xs text-slate-400">Loading joined employee profile and ledger...</p>
            </div>
          ) : (
            <>
              {/* TAB 1: OVERVIEW & COMPENSATION */}
              {activeTab === 'overview' && emp && (
                <div className="space-y-6">
                  {/* Top Stats Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Base Rate</span>
                      <div className="text-2xl font-black text-emerald-400 font-mono mt-1">
                        ${emp.current_rate?.base_hourly_rate.toFixed(2) || '0.00'}
                        <span className="text-xs text-slate-500 font-sans">/hr</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">Effective: {emp.current_rate?.effective_date || 'N/A'}</p>
                    </div>

                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Last Paid Date</span>
                      <div className="text-xl font-bold text-white font-mono mt-1">
                        {summary?.last_paid_date || 'No timesheets'}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">
                        {summary?.last_paid_amount ? `Gross: $${summary.last_paid_amount.toFixed(2)}` : 'Awaiting payroll log'}
                      </p>
                    </div>

                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Total Logged Hours</span>
                      <div className="text-2xl font-black text-blue-400 font-mono mt-1">
                        {summary?.total_historical_hours.toFixed(1) || '0.0'}h
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">
                        Gross Pay: ${summary?.total_historical_gross.toFixed(2) || '0.00'}
                      </p>
                    </div>

                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Fringe Coverage</span>
                      <div className="flex items-center gap-2 mt-2">
                        {emp.benefits?.has_401k ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 border border-indigo-800 text-[10px] font-bold">
                            401(k) ✓
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-500 text-[10px]">
                            No 401(k)
                          </span>
                        )}
                        {emp.benefits?.has_health_insurance ? (
                          <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800 text-[10px] font-bold">
                            Health ✓
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-500 text-[10px]">
                            No Health
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Wage & Benefit Breakdown Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                          <span>💵</span>
                          <span>Full Wage &amp; Fringe Schedule</span>
                        </h4>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-800 text-emerald-300 font-mono font-bold">
                          Total Fringe: ${(
                            (emp.current_rate?.pto_rate ?? ((emp.current_rate?.vacation_rate || 0) + (emp.current_rate?.holiday_rate || 0))) +
                            (emp.current_rate?.profit_share_rate ?? (emp.current_rate?.profit_sharing_rate || 0)) +
                            (emp.current_rate?.four_zero_one_k_rate || 0) +
                            (emp.current_rate?.health_insurance_rate || 0)
                          ).toFixed(2)}/hr
                        </span>
                      </div>
                      <div className="space-y-2 text-xs font-mono">
                        <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                          <span className="text-slate-400">Base Hourly Rate:</span>
                          <span className="text-white font-bold">${emp.current_rate?.base_hourly_rate.toFixed(2) || '0.00'}/hr</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                          <div className="flex flex-col">
                            <span className="text-slate-300 font-medium">Total PTO Fringe Rate:</span>
                            <span className="text-[10px] text-slate-500 font-sans">
                              (Vacation: ${emp.current_rate?.vacation_rate.toFixed(2) || '0.00'} + Holiday: ${emp.current_rate?.holiday_rate.toFixed(2) || '0.00'})
                            </span>
                          </div>
                          <span className="text-white font-bold">
                            ${(emp.current_rate?.pto_rate ?? ((emp.current_rate?.vacation_rate || 0) + (emp.current_rate?.holiday_rate || 0))).toFixed(2)}/hr
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                          <span className="text-slate-300 font-medium">401(k) Retirement Fringe:</span>
                          <span className="text-white font-bold">
                            ${(emp.current_rate?.four_zero_one_k_rate || 0).toFixed(2)}/hr
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                          <span className="text-slate-300 font-medium">Health Insurance Fringe:</span>
                          <span className="text-cyan-300 font-bold">
                            ${(emp.current_rate?.health_insurance_rate || 0).toFixed(2)}/hr
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                          <span className="text-slate-300 font-medium">Profit Sharing Fringe:</span>
                          <span className="text-white font-bold">
                            ${(emp.current_rate?.profit_share_rate ?? (emp.current_rate?.profit_sharing_rate || 0)).toFixed(2)}/hr
                          </span>
                        </div>
                        <div className="flex justify-between py-2 bg-blue-950/20 px-2 rounded-lg border border-blue-900/40">
                          <span className="text-blue-300 font-bold">Total Bona Fide Fringe Credit:</span>
                          <span className="text-emerald-400 font-bold text-sm">
                            ${(
                              (emp.current_rate?.pto_rate ?? ((emp.current_rate?.vacation_rate || 0) + (emp.current_rate?.holiday_rate || 0))) +
                              (emp.current_rate?.profit_share_rate ?? (emp.current_rate?.profit_sharing_rate || 0)) +
                              (emp.current_rate?.four_zero_one_k_rate || 0) +
                              (emp.current_rate?.health_insurance_rate || 0)
                            ).toFixed(2)}/hr
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-[11px] text-slate-300 leading-relaxed font-sans">
                        <div className="flex items-center gap-1.5 text-amber-400 font-bold mb-1">
                          <span>⚖️</span>
                          <span>Davis-Bacon Certified Payroll Offset</span>
                        </div>
                        When working Certified Payroll jobs, this total fringe credit (${(
                          (emp.current_rate?.pto_rate ?? ((emp.current_rate?.vacation_rate || 0) + (emp.current_rate?.holiday_rate || 0))) +
                          (emp.current_rate?.profit_share_rate ?? (emp.current_rate?.profit_sharing_rate || 0)) +
                          (emp.current_rate?.four_zero_one_k_rate || 0) +
                          (emp.current_rate?.health_insurance_rate || 0)
                        ).toFixed(2)}/hr) is subtracted from the prevailing wage package. Drive time is paid at normal base rate (${emp.current_rate?.base_hourly_rate.toFixed(2) || '0.00'}/hr).
                      </div>
                    </div>

                    <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-3">
                      <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                        <span>📋</span>
                        <span>Employment &amp; Hire Metadata</span>
                      </h4>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                          <span className="text-slate-400">Hire Date:</span>
                          <span className="text-white font-mono">{emp.date_of_hire || 'Unspecified'}</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                          <span className="text-slate-400">Current Status:</span>
                          <span className="text-emerald-400 font-bold">{emp.status}</span>
                        </div>
                        <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                          <span className="text-slate-400">401(k) Plan:</span>
                          <span className={emp.benefits?.has_401k ? 'text-indigo-400 font-bold' : 'text-slate-500'}>
                            {emp.benefits?.has_401k ? 'Enrolled Active' : 'Not Enrolled'}
                          </span>
                        </div>
                        <div className="flex justify-between py-1.5">
                          <span className="text-slate-400">Health Coverage:</span>
                          <span className={emp.benefits?.has_health_insurance ? 'text-cyan-400 font-bold' : 'text-slate-500'}>
                            {emp.benefits?.has_health_insurance ? 'Enrolled Active' : 'Not Covered'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: RECENT JOBS & TIMESHEET HISTORY */}
              {activeTab === 'recent_jobs' && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="text-sm font-bold text-white">Recent Project Assignments &amp; Shifts</h3>
                    <span className="text-xs text-slate-400 font-mono">
                      {summary?.recent_jobs.length || 0} recorded job shift(s)
                    </span>
                  </div>

                  {summary?.recent_jobs && summary.recent_jobs.length > 0 ? (
                    <div className="border border-slate-800 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950 text-slate-400 font-bold uppercase text-[10px] border-b border-slate-800">
                          <tr>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Job Number / Name</th>
                            <th className="py-2.5 px-3">Trade</th>
                            <th className="py-2.5 px-3 text-right">Hours</th>
                            <th className="py-2.5 px-3 text-right">Applied Rate</th>
                            <th className="py-2.5 px-3 text-right">Gross Pay</th>
                            <th className="py-2.5 px-3 text-center">Type</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800 font-mono">
                          {summary.recent_jobs.map((job, jIdx) => (
                            <tr key={jIdx} className="hover:bg-slate-800/40">
                              <td className="py-2 px-3 text-slate-300">{job.work_date}</td>
                              <td className="py-2 px-3 font-sans">
                                <span className="font-mono font-bold text-blue-400 bg-blue-950/60 px-1 py-0.5 rounded text-[10px] mr-1.5">
                                  {job.job_number}
                                </span>
                                <span className="text-white text-xs">{job.job_name}</span>
                              </td>
                              <td className="py-2 px-3 font-sans text-slate-300">{job.trade_name}</td>
                              <td className="py-2 px-3 text-right font-bold text-white">{job.hours_worked.toFixed(2)}h</td>
                              <td className="py-2 px-3 text-right text-slate-400">${job.applied_base_rate.toFixed(2)}</td>
                              <td className="py-2 px-3 text-right font-bold text-emerald-400">${job.gross_pay.toFixed(2)}</td>
                              <td className="py-2 px-3 text-center">
                                {job.is_certified_payroll ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 text-[9px] font-sans font-bold">
                                    Certified
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[9px] font-sans">
                                    Standard
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center text-slate-500">
                      <p className="text-xs">No project timesheet shifts logged for this employee yet.</p>
                      <p className="text-[11px] text-slate-600 mt-1">Timesheets logged via Invoice Intake or TSheets Sync will automatically populate here.</p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: PAYROLL RATE VERSION HISTORY */}
              {activeTab === 'rate_history' && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div>
                      <h3 className="text-sm font-bold text-white">Payroll Rate Evolution &amp; Effective Dates</h3>
                      <p className="text-xs text-slate-400">
                        Immutable record of all historical wage updates for audit compliance.
                      </p>
                    </div>
                    <span className="text-xs text-slate-400 font-mono">
                      {summary?.rate_history.length || 0} rate version(s)
                    </span>
                  </div>

                  <div className="border border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 font-bold uppercase text-[10px] border-b border-slate-800">
                        <tr>
                          <th className="py-2.5 px-3">Effective Date</th>
                          <th className="py-2.5 px-3 text-right">Base Hourly Rate</th>
                          <th className="py-2.5 px-3 text-right">Total PTO</th>
                          <th className="py-2.5 px-3 text-right">401(k) Fringe</th>
                          <th className="py-2.5 px-3 text-right">Health Ins</th>
                          <th className="py-2.5 px-3 text-right">Profit Sharing</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800 font-mono">
                        {summary?.rate_history.map((rh, rIdx) => {
                          const pto = rh.pto_rate !== null && rh.pto_rate !== undefined ? rh.pto_rate : (rh.vacation_rate + rh.holiday_rate);
                          const k401 = rh.four_zero_one_k_rate ?? rh['401k_rate'] ?? 0;
                          const health = rh.health_insurance_rate || 0;
                          return (
                            <tr key={rIdx} className={rIdx === 0 ? 'bg-emerald-950/20' : 'hover:bg-slate-800/40'}>
                              <td className="py-2.5 px-3 font-bold text-white">{rh.effective_date}</td>
                              <td className="py-2.5 px-3 text-right font-black text-emerald-400 text-sm">
                                ${rh.base_hourly_rate.toFixed(2)}/hr
                              </td>
                              <td className="py-2.5 px-3 text-right text-emerald-300">
                                ${pto.toFixed(2)}/hr
                              </td>
                              <td className="py-2.5 px-3 text-right text-indigo-300 font-bold">
                                ${k401.toFixed(2)}/hr
                              </td>
                              <td className="py-2.5 px-3 text-right text-cyan-300 font-bold">
                                ${health.toFixed(2)}/hr
                              </td>
                              <td className="py-2.5 px-3 text-right text-amber-300">
                                {rh.profit_share_rate !== null && rh.profit_share_rate !== undefined
                                  ? `$${rh.profit_share_rate.toFixed(2)}/hr`
                                  : rh.profit_sharing_rate !== null
                                  ? `$${rh.profit_sharing_rate.toFixed(2)}/hr`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-sans">
                                {rIdx === 0 ? (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-900/60 text-emerald-300 border border-emerald-700 text-[10px] font-bold">
                                    Current Active
                                  </span>
                                ) : (
                                  <span className="text-slate-500 text-[10px]">Archived</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 4: CHANGE AUDIT TRAIL */}
              {activeTab === 'audit_trail' && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <div>
                      <h3 className="text-sm font-bold text-white">Compliance Audit Trail &amp; Modifications</h3>
                      <p className="text-xs text-slate-400">
                        Tracks every modification, prior value, and new value made by HR.
                      </p>
                    </div>
                    <span className="text-xs text-slate-400 font-mono">
                      {summary?.audit_logs.length || 0} change event(s)
                    </span>
                  </div>

                  {summary?.audit_logs && summary.audit_logs.length > 0 ? (
                    <div className="border border-slate-800 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-950 text-slate-400 font-bold uppercase text-[10px] border-b border-slate-800">
                          <tr>
                            <th className="py-2.5 px-3">Timestamp</th>
                            <th className="py-2.5 px-3">Category</th>
                            <th className="py-2.5 px-3">Field</th>
                            <th className="py-2.5 px-3">Old Value</th>
                            <th className="py-2.5 px-3">New Value</th>
                            <th className="py-2.5 px-3">Changed By</th>
                            <th className="py-2.5 px-3">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                          {summary.audit_logs.map((log, lIdx) => (
                            <tr key={lIdx} className="hover:bg-slate-800/40">
                              <td className="py-2.5 px-3 font-mono text-slate-400 text-[11px] whitespace-nowrap">
                                {new Date(log.changed_at).toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-800 text-slate-300">
                                  {log.change_category}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold text-white">{log.field_name}</td>
                              <td className="py-2.5 px-3 text-rose-400 font-mono line-through">{log.old_value || 'None'}</td>
                              <td className="py-2.5 px-3 text-emerald-400 font-mono font-bold">{log.new_value || 'None'}</td>
                              <td className="py-2.5 px-3 text-slate-300 text-xs">{log.changed_by}</td>
                              <td className="py-2.5 px-3 text-slate-400 text-[11px] max-w-xs truncate">{log.notes || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center text-slate-500">
                      <p className="text-xs">No manual modifications recorded yet.</p>
                      <p className="text-[11px] text-slate-600 mt-1">Updates made through the HR Editor tab will be recorded here automatically.</p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: HR EDIT FORM */}
              {activeTab === 'edit' && (
                <form onSubmit={handleEditSubmit} className="space-y-5 bg-slate-950 p-6 rounded-2xl border border-slate-800">
                  <div className="border-b border-slate-800 pb-3">
                    <h3 className="text-sm font-bold text-white">HR Employee &amp; Payroll Rate Editor</h3>
                    <p className="text-xs text-slate-400">
                      All changes made here are logged in the audit trail table with previous values preserved.
                    </p>
                  </div>

                  {/* Name & Hire */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">First Name *</label>
                      <input
                        type="text"
                        required
                        value={editForm.first_name}
                        onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">Last Name *</label>
                      <input
                        type="text"
                        required
                        value={editForm.last_name}
                        onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">Date of Hire</label>
                      <input
                        type="date"
                        value={editForm.date_of_hire}
                        onChange={(e) => setEditForm({ ...editForm, date_of_hire: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {/* Status */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">Employment Status</label>
                    <select
                      value={editForm.status}
                      onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-blue-500 cursor-pointer"
                    >
                      <option value="Active">Active</option>
                      <option value="On Leave">On Leave</option>
                      <option value="Terminated">Terminated</option>
                    </select>
                  </div>

                  {/* Rates */}
                  <div className="pt-3 border-t border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 font-mono">
                        Hourly Wage &amp; Bona Fide Fringe Rates ($/hr)
                      </span>
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-950 border border-emerald-800 text-emerald-300 font-mono font-bold">
                        Total Fringe Credit: ${(
                          (parseFloat(String(editForm.pto_rate)) || 0) +
                          (parseFloat(String(editForm.profit_sharing_rate)) || 0) +
                          (parseFloat(String(editForm.four_zero_one_k_rate)) || 0) +
                          (parseFloat(String(editForm.health_insurance_rate)) || 0)
                        ).toFixed(2)}/hr
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Base Rate ($/hr) *</label>
                        <input
                          type="number"
                          step="0.01"
                          required
                          value={editForm.base_hourly_rate}
                          onChange={(e) => setEditForm({ ...editForm, base_hourly_rate: parseFloat(e.target.value) || 0 })}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:border-blue-500 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Total PTO Rate ($/hr)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={editForm.pto_rate}
                          onChange={(e) => setEditForm({ ...editForm, pto_rate: parseFloat(e.target.value) || 0 })}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-emerald-400 font-mono focus:border-blue-500 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">401(k) Rate ($/hr)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={editForm.four_zero_one_k_rate}
                          onChange={(e) => {
                            const val = e.target.value;
                            const num = parseFloat(val) || 0;
                            setEditForm({
                              ...editForm,
                              four_zero_one_k_rate: val,
                              has_401k: num > 0 ? true : editForm.has_401k,
                            });
                          }}
                          placeholder="0.00"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-indigo-400 font-mono focus:border-blue-500 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Health Ins Rate ($/hr)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={editForm.health_insurance_rate}
                          onChange={(e) => {
                            const val = e.target.value;
                            const num = parseFloat(val) || 0;
                            setEditForm({
                              ...editForm,
                              health_insurance_rate: val,
                              has_health_insurance: num > 0 ? true : editForm.has_health_insurance,
                            });
                          }}
                          placeholder="0.00"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-cyan-400 font-mono focus:border-blue-500 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-0.5">Profit Sharing ($/hr)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={editForm.profit_sharing_rate}
                          onChange={(e) => setEditForm({ ...editForm, profit_sharing_rate: e.target.value })}
                          placeholder="0.00"
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-amber-400 font-mono focus:border-blue-500 font-bold"
                        />
                      </div>
                    </div>

                    {/* Sub-breakdown of vacation & holiday */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 bg-slate-900/50 p-2.5 rounded-xl border border-slate-800">
                      <div>
                        <label className="block text-[9px] uppercase font-bold text-slate-400 mb-0.5">Vacation Component ($/hr)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={editForm.vacation_rate}
                          onChange={(e) => {
                            const vac = parseFloat(e.target.value) || 0;
                            const hol = editForm.holiday_rate || 0;
                            setEditForm({
                              ...editForm,
                              vacation_rate: vac,
                              pto_rate: parseFloat((vac + hol).toFixed(2)),
                            });
                          }}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-300 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] uppercase font-bold text-slate-400 mb-0.5">Holiday Component ($/hr)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={editForm.holiday_rate}
                          onChange={(e) => {
                            const hol = parseFloat(e.target.value) || 0;
                            const vac = editForm.vacation_rate || 0;
                            setEditForm({
                              ...editForm,
                              holiday_rate: hol,
                              pto_rate: parseFloat((vac + hol).toFixed(2)),
                            });
                          }}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-300 font-mono"
                        />
                      </div>
                      <div className="col-span-2 flex items-center text-[10px] text-slate-400 font-sans pl-2">
                        💡 Changing Vacation or Holiday automatically synchronizes the Total PTO Rate. Total Fringe Credit is credited on Certified Payroll.
                      </div>
                    </div>
                  </div>

                  {/* Benefits */}
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400 font-mono">
                      Fringe Benefits Enrollments
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="flex items-center gap-2.5 cursor-pointer bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                        <input
                          type="checkbox"
                          checked={editForm.has_401k}
                          onChange={(e) => setEditForm({ ...editForm, has_401k: e.target.checked })}
                          className="w-4 h-4 text-indigo-600 rounded border-slate-700 bg-slate-950 focus:ring-indigo-500"
                        />
                        <span className="text-xs font-bold text-white">401(k) Retirement Plan</span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                        <input
                          type="checkbox"
                          checked={editForm.has_health_insurance}
                          onChange={(e) => setEditForm({ ...editForm, has_health_insurance: e.target.checked })}
                          className="w-4 h-4 text-cyan-600 rounded border-slate-700 bg-slate-950 focus:ring-cyan-500"
                        />
                        <span className="text-xs font-bold text-white">Health Insurance Coverage</span>
                      </label>
                    </div>
                  </div>

                  {/* Audit Note */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                      Reason for Modification (Audit Trail Note)
                    </label>
                    <input
                      type="text"
                      value={editForm.change_notes}
                      onChange={(e) => setEditForm({ ...editForm, change_notes: e.target.value })}
                      placeholder="e.g. Annual merit rate increase; enrolled in health insurance"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-blue-500"
                    />
                  </div>

                  <div className="pt-4 border-t border-slate-800 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('overview')}
                      className="px-4 py-2 border border-slate-700 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs transition shadow flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {isSaving ? (
                        <>
                          <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                          <span>Recording Changes...</span>
                        </>
                      ) : (
                        <span>Save &amp; Log Changes &rarr;</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/80 flex justify-between items-center text-xs text-slate-400 shrink-0">
          <span className="font-mono text-[11px]">
            Complies with DOL &amp; Davis-Bacon Prevailing Wage Record Retention
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
