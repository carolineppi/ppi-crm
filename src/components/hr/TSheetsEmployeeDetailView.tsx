'use client';

import React, { useState, useEffect } from 'react';
import type { EmployeeParsedData, WorkerRecord } from '@/components/hr/TSheetsSyncView';

interface TSheetsEmployeeDetailViewProps {
  currentEmp: EmployeeParsedData | null;
  currentMatchedWorker?: WorkerRecord;
  defaultTrade: string;
  onOpenAddWorkerModal: (empName: string) => void;
  onUpdateEmployee: (updated: EmployeeParsedData) => void;
}

export default function TSheetsEmployeeDetailView({
  currentEmp,
  currentMatchedWorker,
  defaultTrade,
  onOpenAddWorkerModal,
  onUpdateEmployee,
}: TSheetsEmployeeDetailViewProps) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedNameInput, setEditedNameInput] = useState('');

  // Reset name edit mode if selected employee changes
  useEffect(() => {
    setIsEditingName(false);
    setEditedNameInput(currentEmp?.employee_name || '');
  }, [currentEmp?.employee_id, currentEmp?.employee_name]);

  if (!currentEmp) {
    return (
      <div className="flex-1 flex items-center justify-center text-slate-400 text-xs bg-[#F1F4FD] p-6">
        Select an employee on the left to inspect shift breakdown.
      </div>
    );
  }

  const handleSaveInlineName = () => {
    if (!editedNameInput.trim()) return;
    onUpdateEmployee({
      ...currentEmp,
      employee_name: editedNameInput.trim(),
    });
    setIsEditingName(false);
  };

  const handleAmendJobHours = (jIdx: number, newHours: number) => {
    const updated = [...currentEmp.job_breakdown];
    const target = updated[jIdx];
    if (target) {
      const oldHours = target.total_hours;
      const diff = newHours - oldHours;
      const auditNote = `Amended from ${oldHours.toFixed(2)}h to ${newHours.toFixed(2)}h (${diff >= 0 ? '+' : ''}${diff.toFixed(2)}h) by HR`;
      const notes = target.notes ? [...target.notes, auditNote] : [auditNote];
      updated[jIdx] = { ...target, total_hours: newHours, notes };

      // Recalculate summary totals
      const newTotalHours = Math.max(0, currentEmp.summary.total_hours + diff);
      const newRegular = Math.max(0, currentEmp.summary.regular_hours + diff);

      onUpdateEmployee({
        ...currentEmp,
        job_breakdown: updated,
        summary: {
          ...currentEmp.summary,
          total_hours: newTotalHours,
          regular_hours: newRegular,
        },
      });
    }
  };

  const handleAmendShiftDuration = (shiftId: string, newDuration: number) => {
    const sIdx = currentEmp.shifts.findIndex((s) => s.id === shiftId);
    if (sIdx >= 0) {
      const updatedShifts = [...currentEmp.shifts];
      const target = updatedShifts[sIdx];
      const oldDur = target.duration;
      const diff = newDuration - oldDur;
      const auditNote = target.notes ? `${target.notes} | [Hours adjusted: ${oldDur.toFixed(2)}h -> ${newDuration.toFixed(2)}h]` : `[Hours adjusted: ${oldDur.toFixed(2)}h -> ${newDuration.toFixed(2)}h]`;
      updatedShifts[sIdx] = { ...target, duration: newDuration, notes: auditNote };

      // Update matching job breakdown total
      const updatedJb = currentEmp.job_breakdown.map((jb) => {
        if (jb.job_code === target.job_code) {
          const jbNewHours = Math.max(0, jb.total_hours + diff);
          const jbNote = `Shift adjusted: ${oldDur.toFixed(2)}h -> ${newDuration.toFixed(2)}h by HR`;
          return { ...jb, total_hours: jbNewHours, notes: [...(jb.notes || []), jbNote] };
        }
        return jb;
      });

      onUpdateEmployee({
        ...currentEmp,
        shifts: updatedShifts,
        job_breakdown: updatedJb,
        summary: {
          ...currentEmp.summary,
          total_hours: Math.max(0, currentEmp.summary.total_hours + diff),
          regular_hours: Math.max(0, currentEmp.summary.regular_hours + diff),
        },
      });
    }
  };

  const handleTradeChange = (jIdx: number, newTrade: string) => {
    const updated = [...currentEmp.job_breakdown];
    if (updated[jIdx]) {
      updated[jIdx] = { ...updated[jIdx], trade_name: newTrade };
      onUpdateEmployee({ ...currentEmp, job_breakdown: updated });
    }
  };

  const handleDriveTimeChange = (jIdx: number, driveTime: number) => {
    const updated = [...currentEmp.job_breakdown];
    if (updated[jIdx]) {
      updated[jIdx] = { ...updated[jIdx], drive_time: driveTime };
      onUpdateEmployee({ ...currentEmp, job_breakdown: updated });
    }
  };

  const handleSubcontractorFeeChange = (jIdx: number, fee: number) => {
    const updated = [...currentEmp.job_breakdown];
    if (updated[jIdx]) {
      updated[jIdx] = { ...updated[jIdx], subcontractor_fee_total: fee };
      onUpdateEmployee({ ...currentEmp, job_breakdown: updated });
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-[#F1F4FD] p-6 space-y-5 text-[#142543]">
      {/* Unregistered Worker Prompt Banner */}
      {!currentMatchedWorker && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs animate-fadeIn">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center text-lg shrink-0 border border-amber-200">
              <i className="fa-solid fa-user-plus"></i>
            </div>
            <div>
              <h4 className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <span>New Employee Detected:</span>
                <span className="font-mono text-[#142543] underline font-bold">{currentEmp.employee_name}</span>
              </h4>
              <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                This worker is not currently listed in your company personnel database. Add them to
                classify as W2 In-House or 1099 Subcontractor and maintain audit compliance.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onOpenAddWorkerModal(currentEmp.employee_name)}
              className="px-4 py-2 bg-[#2563EB] hover:bg-blue-600 text-white font-bold rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fa-solid fa-user-plus text-xs"></i>
              <span>+ Add to Workers Database</span>
            </button>
          </div>
        </div>
      )}

      {/* Employee Profile Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-3">
            {isEditingName ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={editedNameInput}
                  onChange={(e) => setEditedNameInput(e.target.value)}
                  className="bg-white border border-[#2563EB] text-[#142543] rounded-lg px-2.5 py-1 text-sm font-bold focus:outline-none"
                />
                <button
                  onClick={handleSaveInlineName}
                  className="px-2.5 py-1 bg-[#2563EB] hover:bg-blue-600 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  Save
                </button>
                <button
                  onClick={() => setIsEditingName(false)}
                  className="px-2 py-1 bg-slate-100 text-slate-600 hover:text-slate-900 text-xs rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-black text-[#142543] select-all">{currentEmp.employee_name}</h2>
                <button
                  onClick={() => {
                    setEditedNameInput(currentEmp.employee_name);
                    setIsEditingName(true);
                  }}
                  className="text-slate-400 hover:text-[#2563EB] text-xs px-2 py-1 rounded hover:bg-slate-100 transition cursor-pointer"
                  title="Edit or correct employee name"
                >
                  <i className="fa-solid fa-pen-to-square text-xs"></i>
                </button>
              </div>
            )}

            <span className="px-2.5 py-0.5 rounded-full bg-[#F1F4FD] border border-slate-200 text-slate-600 text-xs font-mono select-all">
              {currentEmp.pay_period_start} to {currentEmp.pay_period_end}
            </span>

            {currentMatchedWorker ? (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                âœ“ {currentMatchedWorker.worker_type === 'in_house' ? 'In-House W2' : `1099 (${currentMatchedWorker.subcontractor_company || 'Subcontractor'})`}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                âš ï¸ Not in Database
              </span>
            )}
          </div>

          <p className="text-xs text-slate-500 mt-1">
            Total Logged Shifts: <strong className="text-[#142543] select-all">{currentEmp.shifts.length}</strong> &bull;{' '}
            Distinct Projects: <strong className="text-[#142543] select-all">{currentEmp.job_breakdown.length}</strong>
            {currentEmp.employee_id && (
              <> &bull; Employee ID: <strong className="text-[#2563EB] font-mono select-all">{currentEmp.employee_id}</strong></>
            )}
          </p>
        </div>

        <div className="flex items-center gap-4 bg-[#F1F4FD] px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-mono">
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Regular</span>
            <span className="text-[#142543] font-bold text-sm select-all">
              {currentEmp.summary.regular_hours.toFixed(2)}h
            </span>
          </div>
          <div className="w-px h-6 bg-slate-300"></div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Overtime</span>
            <span className={`font-bold text-sm select-all ${currentEmp.summary.ot_hours > 0 ? 'text-[#B70020]' : 'text-slate-400'}`}>
              {currentEmp.summary.ot_hours.toFixed(2)}h
            </span>
          </div>
          <div className="w-px h-6 bg-slate-300"></div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Certified</span>
            <span className={`font-bold text-sm select-all ${currentEmp.analytics.certified_payroll_hours > 0 ? 'text-[#2563EB]' : 'text-slate-400'}`}>
              {currentEmp.analytics.certified_payroll_hours.toFixed(2)}h
            </span>
          </div>
          <div className="w-px h-6 bg-slate-300"></div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">Total Hours</span>
            <span className="text-[#2563EB] font-bold text-sm select-all">
              {currentEmp.summary.total_hours.toFixed(2)}h
            </span>
          </div>
        </div>
      </div>

      {/* Section 1: Job Allocation Breakdown */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#142543] flex items-center gap-2">
            <i className="fa-solid fa-building text-[#2563EB]"></i>
            <span>Project Hours Allocation</span>
          </h3>
          <span className="text-xs text-slate-500 font-mono select-all">
            {currentEmp.job_breakdown.length} distinct project codes
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 font-mono text-[11px] text-[#142543] uppercase font-bold">
              <tr>
                <th className="py-2.5 px-3">Job Code</th>
                <th className="py-2.5 px-3">Job Name / Description</th>
                <th className="py-2.5 px-3 text-center">Type</th>
                <th className="py-2.5 px-3 text-center">Trade</th>
                <th className="py-2.5 px-3 text-right">Gross Hrs</th>
                <th className="py-2.5 px-3 text-right">Drive Time</th>
                <th className="py-2.5 px-3 text-right">Net CP Hrs</th>
                {currentMatchedWorker?.worker_type === 'subcontractor' && (
                  <th className="py-2.5 px-3 text-right">Piece Rate Fee ($)</th>
                )}
                <th className="py-2.5 px-3 text-right">Pay Code</th>
                <th className="py-2.5 px-3">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentEmp.job_breakdown.map((jb, jIdx) => {
                const driveTime = jb.drive_time || 0;
                const netCpHours = Math.max(0, jb.total_hours - driveTime);

                return (
                  <tr key={jb.job_code + jIdx} className="hover:bg-slate-50/80 transition">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#2563EB] select-all">
                      {jb.job_code}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 select-all max-w-[180px] truncate" title={jb.job_name}>
                      {jb.job_name}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {jb.is_certified ? (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] border border-blue-200 text-[10px] font-bold">
                          Certified (CP)
                        </span>
                      ) : jb.is_warehouse ? (
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                          Warehouse
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                          Standard
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <select
                        value={jb.trade_name || defaultTrade}
                        onChange={(e) => handleTradeChange(jIdx, e.target.value)}
                        className="bg-white border border-slate-300 text-[#142543] rounded px-2 py-0.5 text-[11px] focus:outline-none focus:border-[#2563EB]"
                      >
                        <option value="Carpenter">Carpenter</option>
                        <option value="Laborer">Laborer</option>
                        <option value="Skilled Craftsman">Skilled Craftsman</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <input
                          type="number"
                          step="0.25"
                          min="0"
                          value={jb.total_hours}
                          onChange={(e) => handleAmendJobHours(jIdx, parseFloat(e.target.value) || 0)}
                          className="w-16 bg-white border border-slate-300 text-[#142543] font-mono text-right rounded px-1.5 py-0.5 text-xs font-bold focus:outline-none focus:border-[#2563EB]"
                          title="Click to amend total hours for this project (tracked in audit log)"
                        />
                        <span className="text-[10px] text-slate-400">h</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        max={jb.total_hours}
                        placeholder="0.00"
                        value={jb.drive_time !== undefined ? jb.drive_time : ''}
                        onChange={(e) => handleDriveTimeChange(jIdx, parseFloat(e.target.value) || 0)}
                        className="w-16 bg-white border border-slate-300 text-amber-700 font-mono text-right rounded px-1.5 py-0.5 text-xs focus:outline-none focus:border-amber-500"
                        title="Enter drive-time hours to deduct from on-site Certified Payroll calculation"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600 select-all">
                      {netCpHours.toFixed(2)}h
                    </td>
                    {currentMatchedWorker?.worker_type === 'subcontractor' && (
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          step="10"
                          placeholder="$0.00"
                          value={jb.subcontractor_fee_total !== undefined ? jb.subcontractor_fee_total : ''}
                          onChange={(e) => handleSubcontractorFeeChange(jIdx, parseFloat(e.target.value) || 0)}
                          className="w-20 bg-white border border-slate-300 text-purple-700 font-mono text-right rounded px-1.5 py-0.5 text-xs focus:outline-none focus:border-[#2563EB]"
                          title="Total invoice piece-rate fee. CP wages will be deducted from this to compute the 1099 check balance."
                        />
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right font-mono text-[#2563EB] font-bold select-all">
                      {jb.is_certified ? 'CP_REG' : jb.is_warehouse ? 'WHSE' : 'REG'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 font-mono text-[11px] truncate max-w-xs select-all">
                      {jb.notes && jb.notes.length > 0 ? (
                        <div className="flex items-center gap-1.5 truncate">
                          {jb.notes.some(n => n.includes('Amended') || n.includes('adjusted')) && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-bold shrink-0">
                              Amended
                            </span>
                          )}
                          <span className="truncate">{jb.notes.join(' | ')}</span>
                        </div>
                      ) : 'â€”'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Shift Ledger Timeline */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#142543] flex items-center gap-2">
            <i className="fa-solid fa-calendar-days text-[#2563EB]"></i>
            <span>Shift Log &amp; Time Entries (Click Duration to Amend)</span>
          </h3>
          <span className="text-xs text-slate-500 font-mono select-all">
            {currentEmp.shifts.length} individual shifts
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 font-mono text-[11px] text-[#142543] uppercase font-bold">
              <tr>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Shift Time</th>
                <th className="py-2.5 px-4 text-right">Duration (Hours)</th>
                <th className="py-2.5 px-4">Project / Job</th>
                <th className="py-2.5 px-4">Contractor / City</th>
                <th className="py-2.5 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {currentEmp.shifts.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/80 transition">
                  <td className="py-2.5 px-4 text-slate-800 font-bold select-all">
                    {s.date_display}
                  </td>
                  <td className="py-2.5 px-4 text-slate-500 select-all">
                    {s.time_in && s.time_out ? `${s.time_in} - ${s.time_out}` : 'Standard'}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        value={s.duration}
                        onChange={(e) => handleAmendShiftDuration(s.id, parseFloat(e.target.value) || 0)}
                        className="w-16 bg-white border border-slate-300 text-[#142543] font-mono text-right rounded px-1.5 py-0.5 text-xs font-bold focus:outline-none focus:border-[#2563EB]"
                        title="Amend this individual shift duration (tracked in audit log)"
                      />
                      <span className="text-[10px] text-slate-400">h</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-[#2563EB] font-sans font-semibold select-all">
                    <div className="flex items-center gap-1.5">
                      {s.is_certified && (
                        <span className="px-1.5 py-0.2 rounded bg-blue-50 text-[#2563EB] border border-blue-200 text-[9px] font-bold font-mono">
                          CP
                        </span>
                      )}
                      <span>{s.job_code || (s.is_warehouse ? 'WAREHOUSE' : 'UNASSIGNED')}</span>
                      <span className="text-slate-500 font-normal truncate max-w-xs">
                        - {s.job_name}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-slate-500 font-sans truncate max-w-xs select-all">
                    {s.general_contractor || s.location ? `${s.general_contractor} (${s.location})` : 'â€”'}
                  </td>
                  <td className="py-2.5 px-4 text-amber-700 text-[11px] font-sans truncate max-w-xs select-all">
                    {s.notes || 'â€”'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
