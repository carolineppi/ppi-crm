'use client';

import React, { useState, useEffect } from 'react';
import { AppUser } from '@/lib/hr/auth';
import { SubcontractorInvoice } from '@/app/api/hr/invoices/route';

interface InstallerApprovalViewProps {
  currentUser: AppUser;
  onLogout: () => void;
}

export default function InstallerApprovalView({
  currentUser,
  onLogout,
}: InstallerApprovalViewProps) {
  const [invoices, setInvoices] = useState<SubcontractorInvoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<SubcontractorInvoice | null>(null);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'denied' | 'all'>('pending');
  const [rounds, setRounds] = useState<any[]>([]);
  const [selectedRoundId, setSelectedRoundId] = useState<string>('all');

  // Basic Installer Inputs
  const [installerAmount, setInstallerAmount] = useState<string>('');
  const [installerNotes, setInstallerNotes] = useState<string>('');
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  // Status & Decision state
  const [showDenyModal, setShowDenyModal] = useState(false);
  const [denyReason, setDenyReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncingOutlook, setIsSyncingOutlook] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  // Sync inputs whenever the selected invoice changes
  useEffect(() => {
    if (selectedInvoice) {
      setInstallerAmount(
        selectedInvoice.amount !== undefined && selectedInvoice.amount !== null && Number(selectedInvoice.amount) > 0
          ? String(selectedInvoice.amount)
          : ''
      );
      setInstallerNotes(selectedInvoice.notes || selectedInvoice.work_description || '');
      setDenyReason('');
      setZoomLevel(1);
    }
  }, [selectedInvoice?.id]);

  const fetchInvoices = async (roundId = selectedRoundId) => {
    setIsLoading(true);
    try {
      const url =
        roundId && roundId !== 'all'
          ? `/api/hr/invoices?round_id=${encodeURIComponent(roundId)}`
          : '/api/hr/invoices';
      const res = await fetch(url);
      const data = await res.json();
      if (data.invoices && Array.isArray(data.invoices)) {
        setInvoices(data.invoices);
        if (data.invoices.length > 0) {
          const firstPending = data.invoices.find((i: any) => i.status === 'pending') || data.invoices[0];
          setSelectedInvoice(firstPending);
        } else {
          setSelectedInvoice(null);
        }
      }
    } catch (e) {
      console.error('Failed to load invoices for installer:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetch('/api/hr/rounds')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.rounds)) {
          setRounds(d.rounds);
          const readyRound = d.rounds.find(
            (r: any) => r.workflow_stage === 'awaiting_installer_approval'
          );
          if (readyRound) {
            setSelectedRoundId(readyRound.id);
            fetchInvoices(readyRound.id);
            return;
          }
        }
        fetchInvoices('all');
      })
      .catch(() => fetchInvoices('all'));
  }, []);

  const syncOutlookInvoices = async () => {
    setIsSyncingOutlook(true);
    try {
      const res = await fetch('/api/hr/invoices/sync-outlook', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setActionSuccessMsg(`âœ“ Synced ${data.imported_count || 0} invoice(s) from Outlook email attachments.`);
        await fetchInvoices();
      } else {
        alert(data.message || 'Could not sync from Outlook.');
      }
    } catch (e) {
      console.error('Failed Outlook sync:', e);
      alert('Error connecting to Outlook inbox.');
    } finally {
      setIsSyncingOutlook(false);
    }
  };

  const handleDecision = async (decision: 'approved' | 'denied', reason?: string) => {
    if (!selectedInvoice) return;
    setIsSubmitting(true);

    try {
      const finalAmount = parseFloat(installerAmount) || selectedInvoice.amount || 0;
      const finalNotes = (installerNotes || '').trim();

      const res = await fetch('/api/hr/invoices', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': currentUser.role,
          'x-user-name': currentUser.name,
          'x-user-id': currentUser.id,
        },
        body: JSON.stringify({
          id: selectedInvoice.id,
          status: decision,
          amount: finalAmount,
          notes: finalNotes,
          work_description: finalNotes || selectedInvoice.work_description,
          reviewed_by: currentUser.name,
          reviewed_at: new Date().toISOString(),
          rejection_reason: decision === 'denied' ? (reason || finalNotes || 'Denied by Installer') : null,
        }),
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.id === selectedInvoice.id
              ? {
                  ...inv,
                  status: decision,
                  amount: finalAmount,
                  notes: finalNotes,
                  work_description: finalNotes || inv.work_description,
                  reviewed_by: currentUser.name,
                  reviewed_at: new Date().toISOString(),
                  rejection_reason: decision === 'denied' ? (reason || finalNotes) : null,
                }
              : inv
          )
        );

        setSelectedInvoice((prev: any) =>
          prev
            ? {
                ...prev,
                status: decision,
                amount: finalAmount,
                notes: finalNotes,
                work_description: finalNotes || prev.work_description,
                reviewed_by: currentUser.name,
                reviewed_at: new Date().toISOString(),
                rejection_reason: decision === 'denied' ? (reason || finalNotes) : null,
              }
            : null
        );

        setShowDenyModal(false);
        setActionSuccessMsg(
          decision === 'approved'
            ? `âœ“ Approved ${selectedInvoice.job_number || selectedInvoice.contractor_name}${finalAmount > 0 ? ` ($${finalAmount.toFixed(2)})` : ''} for HR payroll.`
            : `âš ï¸ Denied ${selectedInvoice.job_number || selectedInvoice.contractor_name}. Sent back to HR.`
        );
        setTimeout(() => setActionSuccessMsg(null), 5000);
      }
    } catch (e) {
      console.error('Failed to submit installer decision:', e);
      alert('Could not save decision. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const pendingCount = invoices.filter((i) => i.status === 'pending').length;
  const approvedCount = invoices.filter((i) => i.status === 'approved').length;
  const deniedCount = invoices.filter((i) => i.status === 'denied').length;

  const filteredInvoices = invoices.filter((inv) => {
    if (statusFilter === 'all') return true;
    return inv.status === statusFilter;
  });

  return (
    <div className="min-h-screen w-full bg-[#F1F4FD] text-[#142543] flex flex-col font-sans select-none">
      {/* â”€â”€ Top Header â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200 flex items-center justify-center text-lg font-bold shadow-xs">
            <i className="fa-solid fa-hammer"></i>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-black tracking-wide text-[#142543] uppercase">
                Installer Field Approval Portal
              </h1>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F1F4FD] text-[#142543] border border-slate-300 font-mono">
                {currentUser.name}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Confirm scope completed on site, enter ticket amount from photo/PDF, and approve for HR payroll.
            </p>
          </div>
        </div>

        {/* User Badge, Round Filter & Sign Out */}
        <div className="flex items-center gap-3">
          {rounds.length > 0 && (
            <select
              value={selectedRoundId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedRoundId(val);
                fetchInvoices(val);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-[#142543] focus:outline-none cursor-pointer"
              title="Filter invoices by Payroll Round"
            >
              <option value="all">All Payroll Rounds</option>
              {rounds.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.round_name} ({r.period_start} – {r.period_end})
                </option>
              ))}
            </select>
          )}
          {pendingCount > 0 && (
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-[#2563EB] text-xs font-bold animate-pulse">
              <i className="fa-solid fa-bell"></i>
              <span>{pendingCount} Pending Approval</span>
            </div>
          )}

          <div className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#F1F4FD] border border-slate-200 shadow-xs">
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm border ${currentUser.avatarColor}`}>
              {currentUser.avatarIcon}
            </div>
            <div className="flex flex-col text-left">
              <span className="text-xs font-bold text-[#142543] leading-tight">{currentUser.name}</span>
              <span className="text-[10px] text-slate-500 leading-tight">Installation Lead</span>
            </div>
            <button
              onClick={onLogout}
              className="ml-1 p-1 rounded-md hover:bg-slate-200 text-slate-500 hover:text-[#B70020] text-xs transition cursor-pointer"
              title="Switch Account / Sign Out"
            >
              <i className="fa-solid fa-arrow-right-from-bracket"></i>
            </button>
          </div>
        </div>
      </header>

      {/* Ready-for-Review Round Alert Banner */}
      {rounds.some((r) => r.workflow_stage === 'awaiting_installer_approval') && pendingCount > 0 && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 text-xs text-amber-950 font-bold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-bell text-amber-600" />
            <span>
              You have {pendingCount} invoice{pendingCount === 1 ? '' : 's'} ready to review for HR payroll.
            </span>
          </div>
          <span className="text-[11px] font-semibold text-amber-800">
            Select each invoice below to confirm scope &amp; approve.
          </span>
        </div>
      )}

      {/* Action Notification Banner */}
      {actionSuccessMsg && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2.5 text-xs text-emerald-800 font-bold flex items-center justify-between animate-fadeIn">
          <span>{actionSuccessMsg}</span>
          <button onClick={() => setActionSuccessMsg(null)} className="text-emerald-700 hover:text-emerald-900 cursor-pointer">
            &times;
          </button>
        </div>
      )}

      {/* â”€â”€ Main Split Screen Layout â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Column: Simple Invoice Queue */}
        <div className="w-full md:w-80 lg:w-96 bg-white border-r border-slate-200 flex flex-col shrink-0">
          {/* Status Tabs */}
          <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2 bg-[#F8FAFC]">
            <div className="flex rounded-xl bg-[#F1F4FD] p-1 border border-slate-200 text-xs w-full">
              <button
                onClick={() => setStatusFilter('pending')}
                className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  statusFilter === 'pending'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                <span>Pending</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white text-[#2563EB] font-mono font-bold">
                  {pendingCount}
                </span>
              </button>
              <button
                onClick={() => setStatusFilter('approved')}
                className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  statusFilter === 'approved'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                <span>Approved</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white text-emerald-700 font-mono font-bold">
                  {approvedCount}
                </span>
              </button>
              <button
                onClick={() => setStatusFilter('all')}
                className={`flex-1 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-[#142543] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#142543]'
                }`}
              >
                All ({invoices.length})
              </button>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={syncOutlookInvoices}
                disabled={isSyncingOutlook}
                className="px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-600 disabled:opacity-50 text-white font-bold transition text-[11px] flex items-center gap-1 shadow-xs cursor-pointer"
                title="Sync from Outlook"
              >
                <i className={`fa-solid fa-cloud-arrow-down ${isSyncingOutlook ? 'animate-spin' : ''}`}></i>
              </button>
              <button
                onClick={() => fetchInvoices()}
                disabled={isLoading}
                className="p-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 transition text-xs cursor-pointer shadow-xs"
                title="Refresh Table"
              >
                <i className={`fa-solid fa-arrows-rotate ${isLoading ? 'animate-spin' : ''}`}></i>
              </button>
            </div>
          </div>

          {/* List of Invoices */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <div className="w-6 h-6 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin"></div>
                <span>Checking invoices uploaded by HR...</span>
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                <i className="fa-solid fa-circle-check text-3xl block text-slate-300"></i>
                <span className="font-bold text-[#142543]">All Caught Up!</span>
                <p>No invoices currently matching this filter.</p>
              </div>
            ) : (
              filteredInvoices.map((inv) => {
                const isSelected = selectedInvoice?.id === inv.id;
                return (
                  <div
                    key={inv.id}
                    onClick={() => setSelectedInvoice(inv)}
                    className={`p-3.5 rounded-2xl border transition cursor-pointer flex flex-col gap-1.5 ${
                      isSelected
                        ? 'bg-blue-50/80 border-[#2563EB] shadow-xs ring-1 ring-[#2563EB]/30'
                        : 'bg-white hover:bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-[#2563EB]">
                        {inv.job_number || inv.invoice_number}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          inv.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : inv.status === 'denied'
                            ? 'bg-rose-100 text-[#B70020] border border-rose-200'
                            : 'bg-blue-100 text-[#2563EB] border border-blue-200'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-xs font-bold text-[#142543] truncate">
                        {inv.job_name || 'Commercial Job Assignment'}
                      </h4>
                      <p className="text-[11px] text-slate-500 font-mono truncate">
                        {inv.contractor_name}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-100 font-mono">
                      <span className="font-bold text-emerald-600">
                        {inv.amount ? `$${Number(inv.amount).toFixed(2)}` : 'Amount Pending'}
                      </span>
                      <span className="text-slate-400 text-[10px]">
                        {new Date(inv.uploaded_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Clean Document Inspection & Simple Approval Form */}
        <div className="flex-1 flex flex-col bg-[#F1F4FD] overflow-y-auto p-6 space-y-5">
          {selectedInvoice ? (
            <div className="max-w-4xl mx-auto w-full space-y-5">
              {/* Job Header Card */}
              <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#2563EB]">
                      Job #{selectedInvoice.job_number || 'TBD'}
                    </span>
                    {selectedInvoice.is_certified_payroll && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">
                        ðŸ›ï¸ Certified Project
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        selectedInvoice.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : selectedInvoice.status === 'denied'
                          ? 'bg-rose-50 text-[#B70020] border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      Status: {selectedInvoice.status.toUpperCase()}
                    </span>
                  </div>
                  <h2 className="text-lg font-black text-[#142543] mt-1.5">
                    {selectedInvoice.job_name || 'Commercial Job Assignment'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Contractor: <strong className="text-[#142543]">{selectedInvoice.contractor_name}</strong> &bull; Uploaded by {selectedInvoice.uploaded_by} on {new Date(selectedInvoice.uploaded_at).toLocaleDateString()}
                  </p>
                </div>

                {selectedInvoice.file_url && (
                  <a
                    href={selectedInvoice.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="self-start sm:self-auto px-3.5 py-2 bg-slate-50 hover:bg-slate-100 text-[#2563EB] rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-slate-200 shadow-xs"
                    title="Open document in a separate browser tab"
                  >
                    <i className="fa-solid fa-up-right-from-square text-xs"></i>
                    <span>Open in New Tab</span>
                  </a>
                )}
              </div>

              {/* Real Document Preview (Photo / PDF) */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <i className="fa-solid fa-file-pdf text-[#B70020] text-sm"></i>
                    <span className="font-mono text-[#142543] font-bold truncate max-w-sm">
                      {selectedInvoice.file_name}
                    </span>
                  </div>

                  {selectedInvoice.file_url && !selectedInvoice.file_url.startsWith('data:application/pdf') && !selectedInvoice.file_name.toLowerCase().endsWith('.pdf') && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setZoomLevel((z) => Math.max(0.5, z - 0.2))}
                        className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-[#142543] rounded text-xs font-bold cursor-pointer"
                      >
                        -
                      </button>
                      <span className="text-[10px] font-mono px-1 font-bold text-slate-600">{Math.round(zoomLevel * 100)}%</span>
                      <button
                        onClick={() => setZoomLevel((z) => Math.min(2.5, z + 0.2))}
                        className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-[#142543] rounded text-xs font-bold cursor-pointer"
                      >
                        +
                      </button>
                      <button
                        onClick={() => setZoomLevel(1)}
                        className="text-[10px] text-[#2563EB] hover:text-blue-800 ml-1 font-bold cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                <div className="w-full bg-[#F1F4FD] rounded-2xl border border-slate-200 flex items-center justify-center overflow-hidden min-h-[480px]">
                  {selectedInvoice.file_url ? (
                    selectedInvoice.file_url.startsWith('data:application/pdf') || selectedInvoice.file_name.toLowerCase().endsWith('.pdf') ? (
                      <iframe
                        src={`${selectedInvoice.file_url}#toolbar=0&navpanes=0`}
                        className="w-full h-[580px] border-0 rounded-2xl bg-white"
                        title="Document Viewer"
                      />
                    ) : (
                      <div className="w-full h-full overflow-auto max-h-[620px] flex items-center justify-center p-2">
                        <img
                          src={selectedInvoice.file_url}
                          alt={selectedInvoice.file_name}
                          style={{ transform: `scale(${zoomLevel})`, transformOrigin: 'top center' }}
                          className="max-w-full max-h-[75vh] object-contain rounded-xl shadow-sm transition-transform"
                        />
                      </div>
                    )
                  ) : (
                    <div className="p-8 text-center text-slate-400 space-y-2">
                      <i className="fa-solid fa-file-invoice text-3xl block text-slate-300"></i>
                      <p className="text-xs">No direct document file attached to this record.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Simple Installer Input Fields & Approval Card */}
              <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Field 1: Amount Listed on PDF (Optional) */}
                  <div className="p-4 bg-[#F1F4FD] rounded-2xl border border-slate-200 space-y-1.5">
                    <label className="text-xs font-bold text-[#142543] flex items-center gap-1.5">
                      <i className="fa-solid fa-dollar-sign text-emerald-600"></i>
                      <span>Amount Listed on PDF ($)</span>
                      <span className="text-slate-500 font-normal text-[11px]">(Optional)</span>
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Enter the dollar total shown on the photo/ticket for this job (e.g. 800) so HR has it pre-filled.
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-2xl font-mono text-emerald-600 font-black">$</span>
                      <input
                        type="number"
                        step="0.01"
                        value={installerAmount}
                        onChange={(e) => setInstallerAmount(e.target.value)}
                        placeholder="e.g. 800.00"
                        className="flex-1 bg-white border border-slate-300 focus:border-[#2563EB] rounded-xl px-3 py-2 text-xl font-mono font-black text-emerald-600 outline-none transition shadow-xs"
                      />
                    </div>
                  </div>

                  {/* Field 2: Notes for HR User (Optional) */}
                  <div className="p-4 bg-[#F1F4FD] rounded-2xl border border-slate-200 space-y-1.5">
                    <label className="text-xs font-bold text-[#142543] flex items-center gap-1.5">
                      <i className="fa-solid fa-message text-[#2563EB]"></i>
                      <span>Notes for HR User</span>
                      <span className="text-slate-500 font-normal text-[11px]">(Optional)</span>
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Leave any notes or scope verification for Jaci (e.g. verified scope completed 100%).
                    </p>
                    <textarea
                      rows={2}
                      value={installerNotes}
                      onChange={(e) => setInstallerNotes(e.target.value)}
                      placeholder="e.g. Room completed, verified with supervisor..."
                      className="w-full bg-white border border-slate-300 focus:border-[#2563EB] rounded-xl p-2.5 text-xs text-[#142543] outline-none transition"
                    />
                  </div>
                </div>

                {/* Review status note if already reviewed */}
                {selectedInvoice.status !== 'pending' && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                      selectedInvoice.status === 'approved'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-[#B70020]'
                    }`}
                  >
                    <span>
                      {selectedInvoice.status === 'approved' ? 'âœ“ Approved' : 'âš ï¸ Denied'} by{' '}
                      {selectedInvoice.reviewed_by} on{' '}
                      {selectedInvoice.reviewed_at
                        ? new Date(selectedInvoice.reviewed_at).toLocaleDateString()
                        : 'recently'}
                    </span>
                    {selectedInvoice.rejection_reason && (
                      <span className="font-normal italic">
                        Reason: {selectedInvoice.rejection_reason}
                      </span>
                    )}
                  </div>
                )}

                {/* Big Action Buttons: Deny vs Approve */}
                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100">
                  <span className="text-xs text-slate-500">
                    All further subcontractor payroll math will be calculated by the HR user.
                  </span>

                  <div className="flex items-center gap-3 w-full sm:w-auto">
                    <button
                      onClick={() => setShowDenyModal(true)}
                      disabled={isSubmitting}
                      className="flex-1 sm:flex-none px-6 py-2.5 bg-white hover:bg-rose-50 text-[#B70020] border border-[#B70020] rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <i className="fa-solid fa-xmark text-xs"></i>
                      <span>Deny</span>
                    </button>

                    <button
                      onClick={() => handleDecision('approved')}
                      disabled={isSubmitting}
                      className="flex-1 sm:flex-none px-8 py-2.5 bg-[#2563EB] hover:bg-blue-600 text-white rounded-xl text-xs font-black transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isSubmitting ? (
                        <span>Saving...</span>
                      ) : (
                        <>
                          <i className="fa-solid fa-check text-xs"></i>
                          <span>Approve Invoice</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="m-auto text-center text-slate-400 space-y-2">
              <i className="fa-solid fa-file-invoice text-4xl block text-slate-300 mb-2"></i>
              <span className="text-sm font-bold text-slate-500">
                Select an invoice from the left queue to review
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Deny / Rejection Reason Modal */}
      {showDenyModal && selectedInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl text-[#142543]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 text-[#B70020] border border-rose-200 flex items-center justify-center text-lg shrink-0">
                <i className="fa-solid fa-triangle-exclamation"></i>
              </div>
              <div>
                <h3 className="text-sm font-black text-[#142543]">Deny Invoice &amp; Send to HR</h3>
                <p className="text-[11px] text-slate-500">
                  {selectedInvoice.job_number} &bull; {selectedInvoice.contractor_name}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              Please enter the reason for denial (e.g. work unfinished on site, wrong job number, missing ticket). This notice will be sent to Jacki (HR).
            </p>

            <textarea
              rows={3}
              value={denyReason || installerNotes}
              onChange={(e) => setDenyReason(e.target.value)}
              placeholder="e.g. Room not finished yet. Hold payment until punch-list is verified."
              className="w-full bg-[#F1F4FD] border border-slate-300 rounded-xl p-3 text-xs text-[#142543] focus:outline-none focus:border-[#B70020] placeholder:text-slate-400"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setShowDenyModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDecision('denied', denyReason || installerNotes || 'Denied by Installer')}
                disabled={isSubmitting}
                className="px-4 py-2 bg-[#B70020] hover:bg-red-700 text-white rounded-xl text-xs font-bold disabled:opacity-50 cursor-pointer shadow-xs"
              >
                Confirm Denial
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
