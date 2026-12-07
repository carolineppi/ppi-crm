'use client';

import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '@/lib/hr/api';
import { AppUser, DEFAULT_USERS } from '@/lib/hr/auth';

export interface AccountingPayrollRound {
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
  workflow_stage: string; // 'draft', 'hr_reviewed', 'submitted_to_accounting', 'entered_connectpay', 'processed', 'finalized'
  is_frozen: boolean;
  frozen_at?: string | null;
  frozen_by?: string | null;
  connectpay_confirmation_number?: string | null;
  connectpay_submitted_by?: string | null;
  connectpay_submitted_at?: string | null;
  connectpay_processed_at?: string | null;
  accounting_notes?: string | null;
  created_at: string;
}

interface AccountingQueueViewProps {
  currentUser?: AppUser;
  onBackToDashboard?: () => void;
  onOpenSavedRounds?: () => void;
}

export default function AccountingQueueView({
  currentUser = DEFAULT_USERS[0],
  onBackToDashboard = () => {},
  onOpenSavedRounds,
}: AccountingQueueViewProps) {
  const [rounds, setRounds] = useState<AccountingPayrollRound[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [selectedRound, setSelectedRound] = useState<AccountingPayrollRound | null>(null);
  
  // Confirmation Modal State
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confirmationNumberInput, setConfirmationNumberInput] = useState('');
  const [accountingNotesInput, setAccountingNotesInput] = useState('');
  const [isSubmittingWorkflow, setIsSubmittingWorkflow] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  // Pre-finalization validation state
  const [validationResult, setValidationResult] = useState<any | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  const fetchRounds = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/payroll/rounds`);
      if (res.ok) {
        const data = await res.json();
        setRounds(data.rounds || []);
        if (!selectedRound && data.rounds && data.rounds.length > 0) {
          setSelectedRound(data.rounds[0]);
        }
      }
    } catch (err) {
      console.error('Failed to fetch accounting rounds:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRounds();
  }, []);

  const handleValidateRound = async (roundId: string) => {
    setIsValidating(true);
    setValidationResult(null);
    try {
      // Fetch round items first
      const detailRes = await fetch(`${API_BASE_URL}/api/v1/payroll/rounds/${roundId}`);
      const detailData = await detailRes.json();
      const items = detailData.items || [];

      const valRes = await fetch(`${API_BASE_URL}/api/v1/payroll/rounds/validate-readiness`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, round_id: roundId }),
      });
      const valData = await valRes.json();
      setValidationResult(valData);
    } catch (err: any) {
      console.error('Validation error:', err);
      alert('Validation check failed');
    } finally {
      setIsValidating(false);
    }
  };

  const handleAdvanceWorkflow = async (nextStage: string, confNumber?: string, notes?: string) => {
    if (!selectedRound) return;
    setIsSubmittingWorkflow(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/payroll/rounds/${selectedRound.id}/workflow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workflow_stage: nextStage,
          actor_name: currentUser.name,
          connectpay_confirmation_number: confNumber || null,
          notes: notes || null,
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to update round workflow');
      }

      const data = await res.json();
      const updatedRound = data.round;

      setRounds((prev) =>
        prev.map((r) => (r.id === selectedRound.id ? { ...r, ...updatedRound } : r))
      );
      setSelectedRound((prev) => (prev ? { ...prev, ...updatedRound } : null));
      setShowConfirmModal(false);
      setConfirmationNumberInput('');
      setAccountingNotesInput('');

      setActionSuccessMsg(`âœ“ Round '${selectedRound.round_name}' successfully transitioned to '${nextStage}'.`);
      setTimeout(() => setActionSuccessMsg(null), 4000);
    } catch (err: any) {
      console.error('Error transitioning round:', err);
      alert(err.message || 'Failed to advance workflow');
    } finally {
      setIsSubmittingWorkflow(false);
    }
  };

  const filteredRounds = rounds.filter((r) => {
    const stage = r.workflow_stage || 'hr_reviewed';
    if (stageFilter === 'all') return true;
    if (stageFilter === 'awaiting_connectpay') return stage === 'submitted_to_accounting' || stage === 'hr_reviewed';
    if (stageFilter === 'entered') return stage === 'entered_connectpay';
    if (stageFilter === 'processed') return stage === 'processed' || stage === 'checks_issued' || stage === 'finalized';
    return stage === stageFilter;
  });

  return (
    <div className="flex-1 flex flex-col bg-slate-950 text-slate-100 overflow-hidden select-text">
      {/* Top Banner Navigation */}
      <header className="h-14 bg-slate-900 border-b border-slate-800 px-6 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToDashboard}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition flex items-center gap-2 border border-slate-700 shadow-sm"
          >
            <span>&larr;</span>
            <span>Dashboard Home</span>
          </button>
          <div className="h-4 w-px bg-slate-700"></div>
          <div className="flex items-center gap-2">
            <span className="text-lg">ðŸ’¼</span>
            <h1 className="text-sm font-bold text-white tracking-wide">
              Accounting &bull; ConnectPay Processing Queue
            </h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-800 uppercase">
              Milestone 8
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {onOpenSavedRounds && (
            <button
              onClick={onOpenSavedRounds}
              className="bg-amber-900/60 hover:bg-amber-800 text-amber-200 border border-amber-700/60 px-3 py-1.5 rounded text-xs font-bold transition shadow flex items-center gap-1.5"
            >
              <span>ðŸ“</span>
              <span>All Historical Rounds</span>
            </button>
          )}

          <button
            onClick={fetchRounds}
            disabled={isLoading}
            className="p-1.5 border border-slate-700 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition"
            title="Refresh Accounting Queue"
          >
            ðŸ”„
          </button>
        </div>
      </header>

      {/* Success Notification Banner */}
      {actionSuccessMsg && (
        <div className="bg-emerald-950/90 border-b border-emerald-600 px-6 py-2.5 text-xs text-emerald-200 font-bold flex items-center justify-between animate-fadeIn">
          <span>{actionSuccessMsg}</span>
          <button onClick={() => setActionSuccessMsg(null)} className="text-emerald-400 hover:text-white">
            &times;
          </button>
        </div>
      )}

      {/* Split Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Column: Accounting Queue */}
        <div className="w-96 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0">
          {/* Status Tabs */}
          <div className="p-3 border-b border-slate-800">
            <div className="flex rounded-lg bg-slate-950 p-1 border border-slate-800 text-[11px] font-bold">
              <button
                onClick={() => setStageFilter('all')}
                className={`flex-1 py-1 rounded transition ${stageFilter === 'all' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                All ({rounds.length})
              </button>
              <button
                onClick={() => setStageFilter('awaiting_connectpay')}
                className={`flex-1 py-1 rounded transition ${stageFilter === 'awaiting_connectpay' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                Awaiting
              </button>
              <button
                onClick={() => setStageFilter('entered')}
                className={`flex-1 py-1 rounded transition ${stageFilter === 'entered' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                Entered
              </button>
              <button
                onClick={() => setStageFilter('processed')}
                className={`flex-1 py-1 rounded transition ${stageFilter === 'processed' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                Complete
              </button>
            </div>
          </div>

          {/* List of Batches */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60 p-2 space-y-1">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading payroll rounds...</div>
            ) : filteredRounds.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No rounds in this queue stage.</div>
            ) : (
              filteredRounds.map((r) => {
                const isSelected = selectedRound?.id === r.id;
                const stage = r.workflow_stage || 'hr_reviewed';
                return (
                  <div
                    key={r.id}
                    onClick={() => {
                      setSelectedRound(r);
                      setValidationResult(null);
                    }}
                    className={`p-3.5 rounded-xl border transition cursor-pointer flex flex-col gap-2 ${
                      isSelected
                        ? 'bg-blue-950/50 border-blue-500 shadow-md ring-1 ring-blue-500/30'
                        : 'bg-slate-900 hover:bg-slate-800/60 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white truncate max-w-[180px]">
                        {r.round_name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                          stage === 'processed' || stage === 'finalized'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : stage === 'entered_connectpay'
                            ? 'bg-indigo-950 text-indigo-300 border border-indigo-800'
                            : 'bg-amber-950 text-amber-300 border border-amber-800'
                        }`}
                      >
                        {stage.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>{r.period_start} &rarr; {r.period_end}</span>
                      <span className="text-blue-300 font-bold">
                        ${Number(r.total_gross_pay || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-800">
                      <span className="text-slate-500">{r.total_hours?.toFixed(2) || '0.00'} hrs &bull; {r.storage_box}</span>
                      {r.is_frozen && (
                        <span className="text-cyan-400 font-bold flex items-center gap-1">
                          <span>â„ï¸</span>
                          <span>Calculations Frozen</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Processing Workspace */}
        <div className="flex-1 flex flex-col bg-slate-950 overflow-y-auto p-6 space-y-6">
          {selectedRound ? (
            <div className="max-w-4xl mx-auto w-full space-y-6">
              {/* Top Banner Card: Batch Summary */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-950 border border-blue-800 text-blue-300">
                        {selectedRound.storage_box || 'Box 179'}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {selectedRound.round_type.toUpperCase()}
                      </span>
                      {selectedRound.is_frozen && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-950 border border-cyan-800 text-cyan-300">
                          â„ï¸ Locked &amp; Frozen
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-black text-white mt-1.5">{selectedRound.round_name}</h2>
                    <p className="text-xs text-slate-400 mt-0.5 font-mono">
                      Pay Period: {selectedRound.period_start} to {selectedRound.period_end}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <span className="text-xs text-slate-400 uppercase tracking-wider block">Total Batch Gross</span>
                    <span className="text-3xl font-mono font-black text-emerald-400">
                      ${Number(selectedRound.total_gross_pay || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Workflow Stepper Bar */}
                <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Accounting Workflow Progress
                  </span>
                  <div className="flex items-center justify-between text-xs font-mono">
                    <div className="flex items-center gap-1.5 text-emerald-400">
                      <span>âœ“</span>
                      <span>1. HR Reviewed</span>
                    </div>
                    <div className="h-px w-8 bg-slate-700"></div>
                    <div className={`flex items-center gap-1.5 ${selectedRound.workflow_stage !== 'hr_reviewed' ? 'text-emerald-400' : 'text-slate-400'}`}>
                      <span>{selectedRound.workflow_stage !== 'hr_reviewed' ? 'âœ“' : 'â—‹'}</span>
                      <span>2. Sent to Accounting</span>
                    </div>
                    <div className="h-px w-8 bg-slate-700"></div>
                    <div className={`flex items-center gap-1.5 ${['entered_connectpay', 'processed', 'checks_issued', 'finalized'].includes(selectedRound.workflow_stage) ? 'text-emerald-400' : 'text-slate-400'}`}>
                      <span>{['entered_connectpay', 'processed', 'checks_issued', 'finalized'].includes(selectedRound.workflow_stage) ? 'âœ“' : 'â—‹'}</span>
                      <span>3. In ConnectPay</span>
                    </div>
                    <div className="h-px w-8 bg-slate-700"></div>
                    <div className={`flex items-center gap-1.5 ${['processed', 'checks_issued', 'finalized'].includes(selectedRound.workflow_stage) ? 'text-emerald-400' : 'text-slate-400'}`}>
                      <span>{['processed', 'checks_issued', 'finalized'].includes(selectedRound.workflow_stage) ? 'âœ“' : 'â—‹'}</span>
                      <span>4. Completed</span>
                    </div>
                  </div>
                </div>

                {/* ConnectPay Confirmation Details if available */}
                {selectedRound.connectpay_confirmation_number && (
                  <div className="p-3.5 bg-emerald-950/40 border border-emerald-800 rounded-xl flex items-center justify-between text-xs font-mono text-emerald-200">
                    <div>
                      <span className="font-bold block">ConnectPay Batch Reference:</span>
                      <span className="text-white text-sm font-bold">{selectedRound.connectpay_confirmation_number}</span>
                    </div>
                    <div className="text-right text-[11px] text-slate-400">
                      <span>Entered by {selectedRound.connectpay_submitted_by}</span>
                      {selectedRound.connectpay_submitted_at && (
                        <div className="text-slate-500">{new Date(selectedRound.connectpay_submitted_at).toLocaleString()}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Pre-Finalization Validation Gate (Milestone 8.2) */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>ðŸ›¡ï¸</span>
                      <span>Pre-Finalization Compliance Gate (Task 8.2)</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Validates registered workers, trade classifications, prevailing wage rates, and piece-rate balances before entering ConnectPay.
                    </p>
                  </div>
                  <button
                    onClick={() => handleValidateRound(selectedRound.id)}
                    disabled={isValidating}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow"
                  >
                    <span>{isValidating ? 'Validating...' : 'Run Audit Check'}</span>
                  </button>
                </div>

                {validationResult && (
                  <div className={`p-4 rounded-xl border text-xs font-mono space-y-2 animate-fadeIn ${
                    validationResult.is_ready
                      ? 'bg-emerald-950/50 border-emerald-700 text-emerald-200'
                      : 'bg-rose-950/50 border-rose-700 text-rose-200'
                  }`}>
                    <div className="font-bold flex items-center gap-2 text-sm">
                      <span>{validationResult.is_ready ? 'âœ“' : 'âš ï¸'}</span>
                      <span>{validationResult.summary}</span>
                    </div>
                    {validationResult.blocking_issues && validationResult.blocking_issues.length > 0 && (
                      <ul className="list-disc list-inside space-y-1 text-[11px] text-rose-300">
                        {validationResult.blocking_issues.map((b: any, idx: number) => (
                          <li key={idx}><strong>{b.code}:</strong> {b.message}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Action Toolbar for Meredith (Accounting) */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs text-slate-400">
                  <span>Current Stage: <strong className="text-white font-mono uppercase">{selectedRound.workflow_stage || 'hr_reviewed'}</strong></span>
                </div>

                <div className="flex items-center gap-3">
                  {selectedRound.workflow_stage === 'hr_reviewed' && (
                    <button
                      onClick={() => handleAdvanceWorkflow('submitted_to_accounting')}
                      disabled={isSubmittingWorkflow}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow"
                    >
                      Receive into Accounting Queue
                    </button>
                  )}

                  {selectedRound.workflow_stage !== 'entered_connectpay' && selectedRound.workflow_stage !== 'processed' && selectedRound.workflow_stage !== 'finalized' && (
                    <button
                      onClick={() => setShowConfirmModal(true)}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow flex items-center gap-1.5"
                    >
                      <span>âš¡</span>
                      <span>Record ConnectPay Entry</span>
                    </button>
                  )}

                  {selectedRound.workflow_stage === 'entered_connectpay' && (
                    <button
                      onClick={() => handleAdvanceWorkflow('processed')}
                      disabled={isSubmittingWorkflow}
                      className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold transition shadow"
                    >
                      âœ“ Mark Processed &amp; Finalized
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="m-auto text-center text-slate-500">
              <span className="text-4xl block mb-2">ðŸ’¼</span>
              <span className="text-sm font-bold text-slate-400">Select a payroll round from the left queue to review</span>
            </div>
          )}
        </div>
      </div>

      {/* ConnectPay Confirmation Modal */}
      {showConfirmModal && selectedRound && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-700/80 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-white">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-950 text-emerald-400 flex items-center justify-center text-xl shrink-0 border border-emerald-800">
                âš¡
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Confirm ConnectPay Import</h3>
                <p className="text-xs text-slate-400">Record confirmation reference &amp; freeze calculations</p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-slate-300 font-bold block mb-1">
                  ConnectPay Confirmation # / Batch Ref:
                </label>
                <input
                  type="text"
                  placeholder="e.g. CP-BATCH-2026-904"
                  value={confirmationNumberInput}
                  onChange={(e) => setConfirmationNumberInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-slate-300 font-bold block mb-1">
                  Accounting Verification Notes:
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Verified with Meredith. Check batch scheduled for Thursday."
                  value={accountingNotesInput}
                  onChange={(e) => setAccountingNotesInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition"
              >
                Cancel
              </button>
              <button
                onClick={() => handleAdvanceWorkflow('entered_connectpay', confirmationNumberInput, accountingNotesInput)}
                disabled={isSubmittingWorkflow || !confirmationNumberInput.trim()}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow disabled:opacity-50"
              >
                {isSubmittingWorkflow ? 'Recording...' : 'Confirm & Freeze'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
