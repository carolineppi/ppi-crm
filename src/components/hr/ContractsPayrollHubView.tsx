'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { MasterJob } from '@/app/hr/page';
import { SubcontractorInvoice } from '@/app/api/hr/invoices/route';
import { API_BASE_URL } from '@/lib/hr/api';

interface ContractsPayrollHubViewProps {
  masterJobs: MasterJob[];
  onOpenAuditVault: () => void;
  onJobSelectedForPayment: (job: MasterJob, invoice?: SubcontractorInvoice) => void;
  onSwitchToUpload: () => void;
  onOpenJobCpForm?: (job: MasterJob, initialPeriodEnd?: string) => void;
}

type DatePreset = 'all' | 'today' | 'this_week' | 'last_7_days' | 'pay_period' | 'custom';
type StatusFilter = 'all' | 'approved' | 'pending' | 'denied';

export default function ContractsPayrollHubView({
  masterJobs,
  onOpenAuditVault,
  onJobSelectedForPayment,
  onSwitchToUpload,
  onOpenJobCpForm,
}: ContractsPayrollHubViewProps) {
  const [invoices, setInvoices] = useState<SubcontractorInvoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<SubcontractorInvoice | null>(null);

  // Filters
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Discard / Trash Can State
  const [invoiceToDelete, setInvoiceToDelete] = useState<SubcontractorInvoice | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toastNotice, setToastNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Document Viewer Zoom
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [docTab, setDocTab] = useState<'document' | 'details'>('document');

  // Load Invoices from Supabase API
  const fetchInvoices = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/hr/invoices');
      const data = await res.json();
      if (data.invoices && Array.isArray(data.invoices)) {
        setInvoices(data.invoices);
        if (!selectedInvoice && data.invoices.length > 0) {
          setSelectedInvoice(data.invoices[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load subcontractor invoices:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  // Discard / Delete an Invoice (HR action)
  const handleConfirmDelete = async () => {
    if (!invoiceToDelete) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/hr/invoices?id=${invoiceToDelete.id}`, {
        method: 'DELETE',
        headers: {
          'x-user-role': 'hr',
          'x-user-name': 'Jacki (HR)',
          'x-user-id': 'jacki',
        },
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        const removedId = invoiceToDelete.id;
        setInvoices((prev) => prev.filter((i) => i.id !== removedId));
        if (selectedInvoice?.id === removedId) {
          setSelectedInvoice(null);
        }
        setToastNotice({
          type: 'success',
          message: `âœ“ Discarded invoice "${invoiceToDelete.invoice_number}" (${invoiceToDelete.job_number}).`,
        });
        setTimeout(() => setToastNotice(null), 5000);
        setInvoiceToDelete(null);
      } else {
        throw new Error(data.message || 'Failed to delete invoice');
      }
    } catch (err: any) {
      console.error('Failed to delete invoice:', err);
      setToastNotice({
        type: 'error',
        message: `Failed to delete invoice: ${err.message}`,
      });
      setTimeout(() => setToastNotice(null), 5000);
    } finally {
      setIsDeleting(false);
    }
  };

  // Set date ranges according to preset
  const handleSelectPreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const now = new Date();

    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'today') {
      const todayStr = now.toISOString().split('T')[0];
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === 'this_week') {
      // Monday of current week
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(now.setDate(diff));
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      setStartDate(monday.toISOString().split('T')[0]);
      setEndDate(sunday.toISOString().split('T')[0]);
    } else if (preset === 'last_7_days') {
      const past = new Date();
      past.setDate(past.getDate() - 7);
      setStartDate(past.toISOString().split('T')[0]);
      setEndDate(now.toISOString().split('T')[0]);
    } else if (preset === 'pay_period') {
      const past14 = new Date();
      past14.setDate(past14.getDate() - 14);
      setStartDate(past14.toISOString().split('T')[0]);
      setEndDate(now.toISOString().split('T')[0]);
    }
  };

  // Filtered invoices
  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      // 1. Status Filter
      if (statusFilter !== 'all' && inv.status !== statusFilter) {
        return false;
      }

      // 2. Date Filter
      if (startDate) {
        const invDate = new Date(inv.uploaded_at || inv.reviewed_at || Date.now());
        const start = new Date(`${startDate}T00:00:00`);
        if (invDate < start) return false;
      }
      if (endDate) {
        const invDate = new Date(inv.uploaded_at || inv.reviewed_at || Date.now());
        const end = new Date(`${endDate}T23:59:59`);
        if (invDate > end) return false;
      }

      // 3. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesContractor = (inv.contractor_name || '').toLowerCase().includes(q);
        const matchesJobNumber = (inv.job_number || '').toLowerCase().includes(q);
        const matchesJobName = (inv.job_name || '').toLowerCase().includes(q);
        const matchesInvNum = (inv.invoice_number || '').toLowerCase().includes(q);
        if (!matchesContractor && !matchesJobNumber && !matchesJobName && !matchesInvNum) {
          return false;
        }
      }

      return true;
    });
  }, [invoices, statusFilter, startDate, endDate, searchQuery]);

  // Keep selected invoice aligned
  useEffect(() => {
    if (filteredInvoices.length > 0) {
      if (!selectedInvoice || !filteredInvoices.find((i) => i.id === selectedInvoice.id)) {
        setSelectedInvoice(filteredInvoices[0]);
      }
    } else {
      setSelectedInvoice(null);
    }
  }, [filteredInvoices]);

  // Calculate Metrics
  const totalCount = invoices.length;
  const approvedCount = invoices.filter((i) => i.status === 'approved').length;
  const pendingCount = invoices.filter((i) => i.status === 'pending').length;
  const deniedCount = invoices.filter((i) => i.status === 'denied').length;
  const totalApprovedAmount = invoices
    .filter((i) => i.status === 'approved')
    .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  // Find linked master job for the selected invoice
  const selectedMasterJob = useMemo(() => {
    if (!selectedInvoice?.job_number) return null;
    const cleanNum = selectedInvoice.job_number.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    return (
      masterJobs.find(
        (j) =>
          (j.job_number || '').replace(/[^A-Za-z0-9]/g, '').toLowerCase() === cleanNum ||
          (cleanNum.length >= 5 && (j.job_number || '').replace(/[^A-Za-z0-9]/g, '').toLowerCase().includes(cleanNum))
      ) || {
        id: `auto_${selectedInvoice.job_number}`,
        job_number: selectedInvoice.job_number,
        job_name: selectedInvoice.job_name || 'Commercial Job Assignment',
        address: 'Site Address Verified on File',
        is_certified: selectedInvoice.is_certified_payroll ?? false,
      }
    );
  }, [selectedInvoice, masterJobs]);

  return (
    <div className="flex-1 flex flex-col bg-[#F1F4FD] font-sans overflow-hidden">
      {/* â”€â”€ Top Header Bar â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] border border-blue-200">
              HR Module
            </span>
            <h1 className="text-base font-black text-[#142543] tracking-tight">
              Contracts &amp; Subcontractor Payroll Review Hub
            </h1>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" title="Database Connected"></span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Review all uploaded contracts across multi-day intakes, inspect PDF documents, and launch wage calculations.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onSwitchToUpload}
            className="px-3.5 py-2 bg-[#2563EB] hover:bg-blue-600 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <i className="fa-solid fa-cloud-arrow-up text-xs"></i>
            <span>Upload New Contracts</span>
          </button>
          <button
            onClick={fetchInvoices}
            disabled={isLoading}
            className="p-2 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs transition border border-slate-300 cursor-pointer shadow-xs"
            title="Refresh Invoices from Database"
          >
            <i className={`fa-solid fa-arrows-rotate text-xs ${isLoading ? 'animate-spin' : ''}`}></i>
          </button>
          <button
            onClick={onOpenAuditVault}
            className="px-3 py-2 bg-white hover:bg-slate-50 text-[#142543] border border-slate-300 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
            title="Open Compliance Audit Vault"
          >
            <i className="fa-solid fa-vault text-xs text-[#2563EB]"></i>
            <span>Audit Vault</span>
          </button>
        </div>
      </header>

      {/* â”€â”€ Action Notification Toast â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      {toastNotice && (
        <div
          className={`px-6 py-2.5 text-xs font-bold flex items-center justify-between border-b shrink-0 ${
            toastNotice.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <span>{toastNotice.message}</span>
          <button
            onClick={() => setToastNotice(null)}
            className="text-slate-400 hover:text-slate-700 font-bold ml-4"
          >
            &times;
          </button>
        </div>
      )}

      {/* â”€â”€ Filter Bar & Metrics â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <div className="bg-white border-b border-slate-200 px-6 py-3 shrink-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        {/* Date Filter Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-500 font-bold uppercase tracking-wider text-[10px] mr-1">
            Date Frame:
          </span>
          <button
            onClick={() => handleSelectPreset('all')}
            className={`px-2.5 py-1 rounded-lg font-bold transition text-xs cursor-pointer ${
              datePreset === 'all'
                ? 'bg-[#142543] text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            All Time
          </button>
          <button
            onClick={() => handleSelectPreset('this_week')}
            className={`px-2.5 py-1 rounded-lg font-bold transition text-xs cursor-pointer ${
              datePreset === 'this_week'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            This Week (Mon-Sun)
          </button>
          <button
            onClick={() => handleSelectPreset('last_7_days')}
            className={`px-2.5 py-1 rounded-lg font-bold transition text-xs cursor-pointer ${
              datePreset === 'last_7_days'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Last 7 Days
          </button>
          <button
            onClick={() => handleSelectPreset('pay_period')}
            className={`px-2.5 py-1 rounded-lg font-bold transition text-xs cursor-pointer ${
              datePreset === 'pay_period'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Pay Period (14 Days)
          </button>
          <button
            onClick={() => setDatePreset('custom')}
            className={`px-2.5 py-1 rounded-lg font-bold transition text-xs cursor-pointer ${
              datePreset === 'custom'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Custom Range
          </button>

          {/* Custom Date Inputs */}
          {datePreset === 'custom' && (
            <div className="flex items-center gap-1.5 ml-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs text-slate-700 outline-none"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs text-slate-700 outline-none"
              />
            </div>
          )}
        </div>

        {/* Status Filter Tabs & Search */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-white p-0.5 border border-slate-200 text-xs shadow-xs">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-[#142543] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#142543]'
              }`}
            >
              All ({invoices.length})
            </button>
            <button
              onClick={() => setStatusFilter('approved')}
              className={`px-2.5 py-1 rounded-md font-bold transition flex items-center gap-1 cursor-pointer ${
                statusFilter === 'approved'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <span>âœ“ Approved</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-mono font-bold">
                {approvedCount}
              </span>
            </button>
            <button
              onClick={() => setStatusFilter('pending')}
              className={`px-2.5 py-1 rounded-md font-bold transition flex items-center gap-1 cursor-pointer ${
                statusFilter === 'pending'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'text-[#2563EB] hover:bg-blue-50'
              }`}
            >
              <span>â³ Pending</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 text-[#2563EB] font-mono font-bold">
                {pendingCount}
              </span>
            </button>
            <button
              onClick={() => setStatusFilter('denied')}
              className={`px-2.5 py-1 rounded-md font-bold transition flex items-center gap-1 cursor-pointer ${
                statusFilter === 'denied'
                  ? 'bg-[#B70020] text-white shadow-xs'
                  : 'text-[#B70020] hover:bg-rose-50'
              }`}
            >
              <span>âœ• Denied</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-100 text-[#B70020] font-mono font-bold">
                {deniedCount}
              </span>
            </button>
          </div>

          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search contractor, job #..."
              className="bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-lg px-2.5 py-1 text-xs text-slate-800 outline-none w-44"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1 text-slate-400 hover:text-slate-600 font-bold"
              >
                &times;
              </button>
            )}
          </div>
        </div>
      </div>

      {/* â”€â”€ Main Split Screen Layout â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Left Column: Contracts Queue List */}
        <div className="w-full md:w-80 lg:w-96 bg-white border-r border-slate-200 flex flex-col shrink-0">
          <div className="p-3 border-b border-slate-100 bg-slate-50 text-[11px] text-slate-500 flex justify-between items-center">
            <span>
              Showing <strong>{filteredInvoices.length}</strong> of {totalCount} contract(s)
            </span>
            <span className="font-mono text-emerald-600 font-bold">
              ${totalApprovedAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} Ready
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                <span>Loading contracts from Supabase...</span>
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                <span className="text-3xl block">ðŸ“‹</span>
                <span className="font-bold text-slate-700">No Invoices Found</span>
                <p>No uploaded contracts match the selected date frame or filter.</p>
                <button
                  onClick={() => {
                    handleSelectPreset('all');
                    setStatusFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold mt-1"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              filteredInvoices.map((inv) => {
                const isSelected = selectedInvoice?.id === inv.id;
                return (
                  <div
                    key={inv.id}
                    onClick={() => setSelectedInvoice(inv)}
                    className={`p-3.5 rounded-xl border transition cursor-pointer flex flex-col gap-2 ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-500 shadow-sm ring-1 ring-blue-500/20'
                        : 'bg-white hover:bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-blue-700">
                        {inv.invoice_number || 'INV-DRAFT'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            inv.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : inv.status === 'denied'
                              ? 'bg-rose-100 text-rose-800 border border-rose-300'
                              : 'bg-amber-100 text-amber-800 border border-amber-300'
                          }`}
                        >
                          {inv.status === 'approved'
                            ? `âœ“ Approved`
                            : inv.status === 'denied'
                            ? 'Denied'
                            : 'Pending'}
                        </span>
                        {/* Trash Can Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInvoiceToDelete(inv);
                          }}
                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition border border-transparent hover:border-rose-200"
                          title={`Discard / throw away invoice ${inv.invoice_number}`}
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-xs font-bold text-slate-900 truncate">
                        {inv.contractor_name || 'Subcontractor Crew'}
                      </h4>
                      <p className="text-[11px] text-slate-600 font-mono mt-0.5 truncate">
                        Job: <strong className="text-slate-800">{inv.job_number}</strong> &bull; {inv.job_name}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-100">
                      <span className="font-mono font-extrabold text-emerald-700">
                        ${Number(inv.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                      <span className="text-slate-400 text-[10px]">
                        {new Date(inv.uploaded_at || Date.now()).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Side-by-Side PDF & Calculation Workspace */}
        <div className="flex-1 flex flex-col bg-[#F1F4FD] overflow-y-auto">
          {selectedInvoice ? (
            <div className="flex-1 flex flex-col h-full">
              {/* Selected Invoice Banner */}
              <div className="bg-white border-b border-slate-200 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0 shadow-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#2563EB]">
                      {selectedInvoice.invoice_number}
                    </span>
                    {selectedInvoice.is_certified_payroll && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">
                        ðŸ›ï¸ Certified Prevailing Wage
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        selectedInvoice.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {selectedInvoice.status === 'approved'
                        ? `âœ“ Approved by ${selectedInvoice.reviewed_by || 'Install Dept'}`
                        : 'â³ Pending Jared / Scott Approval'}
                    </span>
                  </div>
                  <h2 className="text-lg font-black text-[#142543] mt-1">
                    {selectedInvoice.contractor_name}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Job: <strong className="text-[#142543] font-mono">[{selectedInvoice.job_number}]</strong> {selectedInvoice.job_name}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">
                      Installer Approved Total
                    </span>
                    <span className="text-2xl font-mono font-black text-emerald-600">
                      ${Number(selectedInvoice.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {/* Discard / Trash Can button */}
                  <button
                    onClick={() => setInvoiceToDelete(selectedInvoice)}
                    className="px-3 py-2 bg-white hover:bg-rose-50 border border-rose-200 text-[#B70020] rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                    title="Permanently discard / delete this invoice from the database"
                  >
                    <i className="fa-solid fa-trash-can text-xs"></i>
                    <span>Discard</span>
                  </button>

                  <button
                    onClick={() => {
                      if (selectedMasterJob) {
                        onJobSelectedForPayment(selectedMasterJob, selectedInvoice);
                      }
                    }}
                    className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-600 text-white rounded-xl text-xs font-black transition shadow-sm flex items-center gap-2 shrink-0 cursor-pointer"
                    title="Open Payroll Calculator with this contract's job and piece rate pre-filled"
                  >
                    <i className="fa-solid fa-calculator text-xs"></i>
                    <span>Calculate Pay</span>
                    <i className="fa-solid fa-arrow-right text-xs"></i>
                  </button>
                </div>
              </div>

              {/* Workspace Split: Left (Document Viewer) & Right (Review & Wage Schedules) */}
              <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
                {/* Document Viewer Pane (55%) */}
                <div className="flex-1 lg:w-7/12 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 pb-2 border-b border-slate-100 mb-2">
                    <div className="flex items-center gap-2">
                      <i className="fa-solid fa-file-pdf text-[#B70020] text-sm"></i>
                      <span className="font-mono text-[#142543] font-bold truncate max-w-xs">
                        {selectedInvoice.file_name}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {selectedInvoice.file_url && (
                        <a
                          href={selectedInvoice.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 bg-slate-50 hover:bg-slate-100 text-[#2563EB] rounded-lg text-xs font-bold transition flex items-center gap-1 border border-slate-200 shadow-xs"
                        >
                          <i className="fa-solid fa-up-right-from-square text-[11px]"></i>
                          <span>Pop Out</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 w-full flex items-center justify-center overflow-hidden bg-slate-50 rounded-xl border border-slate-200 relative">
                    {selectedInvoice.file_url ? (
                      selectedInvoice.file_url.startsWith('data:application/pdf') ||
                      selectedInvoice.file_name.toLowerCase().endsWith('.pdf') ? (
                        <iframe
                          src={`${selectedInvoice.file_url}#toolbar=0&navpanes=0`}
                          className="w-full h-full min-h-[500px] border-0 rounded-xl"
                          title="Contract PDF Viewer"
                        />
                      ) : (
                        <div className="w-full h-full overflow-auto flex items-center justify-center p-2">
                          <img
                            src={selectedInvoice.file_url}
                            alt={selectedInvoice.file_name}
                            style={{ transform: `scale(${zoomLevel})` }}
                            className="max-w-full max-h-[75vh] object-contain rounded transition-transform"
                          />
                        </div>
                      )
                    ) : (
                      <div className="text-center p-8 space-y-2 text-slate-400">
                        <i className="fa-solid fa-file-invoice text-3xl block text-slate-300"></i>
                        <p className="text-xs">Original file is not attached to this record.</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Review Pane (45%): Installer Sign-off & Job Rates */}
                <div className="lg:w-5/12 p-6 overflow-y-auto space-y-5 bg-white text-[#142543]">
                  {/* Installer Approval Card */}
                  <div className="bg-[#F1F4FD] rounded-xl p-4 border border-slate-200 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                      <span className="text-xs font-bold text-[#142543] uppercase tracking-wider flex items-center gap-1.5">
                        <i className="fa-solid fa-hammer text-[#2563EB]"></i>
                        <span>Installer Department Sign-off</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          selectedInvoice.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {selectedInvoice.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between items-center text-slate-600">
                        <span>Reviewing Lead:</span>
                        <strong className="text-[#142543]">{selectedInvoice.reviewed_by || 'Awaiting Jared / Scott'}</strong>
                      </div>
                      {selectedInvoice.reviewed_at && (
                        <div className="flex justify-between items-center text-slate-600">
                          <span>Reviewed On:</span>
                          <span className="text-slate-800 font-medium">{new Date(selectedInvoice.reviewed_at).toLocaleDateString()}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-center text-slate-600 pt-1 border-t border-slate-200">
                        <span>Submitted / Approved Amount:</span>
                        <span className="text-base font-mono font-bold text-emerald-600">
                          ${Number(selectedInvoice.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                      {selectedInvoice.rejection_reason && (
                        <div className="bg-rose-50 border border-rose-200 p-2.5 rounded-lg text-xs text-[#B70020] space-y-1">
                          <span className="font-bold text-[#B70020] flex items-center gap-1">
                            <i className="fa-solid fa-circle-xmark"></i>
                            <span>Denial Reason from {selectedInvoice.reviewed_by || 'Installer'}:</span>
                          </span>
                          <p className="text-rose-900 pl-4">{selectedInvoice.rejection_reason}</p>
                        </div>
                      )}
                    </div>

                    <div className="bg-white p-3 rounded-lg border border-slate-200 text-xs space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Work Description &amp; Verification Notes:
                      </span>
                      <p className="text-slate-700 leading-relaxed">
                        {selectedInvoice.work_description || 'No work description specified.'}
                      </p>
                      {selectedInvoice.notes && (
                        <p className="text-[11px] text-amber-700 font-medium italic pt-1 border-t border-slate-100">
                          Note: {selectedInvoice.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Prevailing Wage Rate Schedules Card */}
                  <div className="bg-[#F1F4FD] rounded-xl p-4 border border-slate-200 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                      <span className="text-xs font-bold text-[#142543] uppercase tracking-wider flex items-center gap-1.5">
                        <i className="fa-solid fa-scale-balanced text-[#2563EB]"></i>
                        <span>Commercial Job Rates</span>
                      </span>
                      {selectedInvoice.is_certified_payroll ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Certified Wage Required
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-500">Standard Project</span>
                      )}
                    </div>

                    <div className="text-xs space-y-1.5 text-slate-700">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Project Code:</span>
                        <span className="font-mono font-bold text-[#142543]">{selectedInvoice.job_number}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Project Name:</span>
                        <span className="font-semibold text-[#142543]">{selectedInvoice.job_name}</span>
                      </div>
                      {selectedMasterJob?.address && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Location:</span>
                          <span className="text-slate-700">{selectedMasterJob.address}</span>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 space-y-2">
                      <button
                        onClick={() => {
                          if (selectedMasterJob) {
                            onJobSelectedForPayment(selectedMasterJob, selectedInvoice);
                          }
                        }}
                        className="w-full py-2.5 bg-[#2563EB] hover:bg-blue-600 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                      >
                        <i className="fa-solid fa-bolt text-xs"></i>
                        <span>Launch Payroll Calculator for this Job</span>
                        <i className="fa-solid fa-arrow-right text-xs"></i>
                      </button>

                      {(selectedInvoice.is_certified_payroll || selectedMasterJob?.is_certified) && onOpenJobCpForm && selectedMasterJob && (
                        <button
                          onClick={() => {
                            const refDate = selectedInvoice.uploaded_at
                              ? String(selectedInvoice.uploaded_at).slice(0, 10)
                              : undefined;
                            onOpenJobCpForm(selectedMasterJob, refDate);
                          }}
                          className="w-full py-2 bg-[#142543] hover:bg-slate-800 text-white border border-slate-700 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                        >
                          <i className="fa-solid fa-file-contract text-xs text-[#2563EB]"></i>
                          <span>Open Job Certified Payroll Form (WH-347 / PA / VA)</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="m-auto text-center p-8 text-slate-500 space-y-2">
              <span className="text-4xl block mb-2">ðŸ“‘</span>
              <span className="text-sm font-bold text-slate-400">
                Select an invoice from the left queue to review
              </span>
            </div>
          )}
        </div>
      </div>

      {/* â”€â”€ Discard Invoice Confirmation Modal â”€â”€ */}
      {invoiceToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-rose-50 text-[#B70020] border border-rose-100 flex items-center justify-center text-lg shrink-0">
                <i className="fa-solid fa-trash-can"></i>
              </div>
              <div className="flex-1">
                <h3 className="text-base font-black text-[#142543]">
                  Discard Invoice {invoiceToDelete.invoice_number}?
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to throw away this invoice? It will be permanently removed from the system and approval portals.
                </p>

                <div className="mt-3.5 bg-[#F1F4FD] rounded-xl p-3 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Contractor:</span>
                    <strong className="text-[#142543]">{invoiceToDelete.contractor_name}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Job:</span>
                    <strong className="text-[#142543] font-mono">[{invoiceToDelete.job_number}] {invoiceToDelete.job_name}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Status:</span>
                    <span className={`font-bold uppercase text-[10px] px-1.5 py-0.2 rounded ${
                      invoiceToDelete.status === 'denied'
                        ? 'bg-rose-100 text-[#B70020]'
                        : invoiceToDelete.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-blue-100 text-[#2563EB]'
                    }`}>
                      {invoiceToDelete.status}
                    </span>
                  </div>
                  {invoiceToDelete.rejection_reason && (
                    <div className="pt-1.5 border-t border-slate-200 text-[#B70020] text-xs">
                      <span className="text-[10px] font-bold uppercase block">Installer Denial Reason:</span>
                      <span>{invoiceToDelete.rejection_reason}</span>
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setInvoiceToDelete(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleConfirmDelete}
                    className="px-4 py-2 bg-[#B70020] hover:bg-red-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    {isDeleting ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>Deleting...</span>
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-trash-can text-xs"></i>
                        <span>Yes, Discard Invoice</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

