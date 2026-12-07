'use client';

import React, { useState } from 'react';

import { API_BASE_URL } from '@/lib/hr/api';

interface AuditRecord {
  work_date?: string;
  worker_name?: string;
  worker_type?: string;
  subcontractor_company?: string | null;
  job_number?: string;
  job_name?: string;
  trade_name?: string;
  hours_worked?: number | string;
  applied_base_rate?: number | string;
  applied_fringe_rate?: number | string;
  gross_pay?: number | string;
  is_certified_payroll?: boolean;
}

interface CpReportItem {
  id: string;
  job_number: string;
  job_name?: string;
  payroll_number?: string;
  period_start?: string;
  period_end?: string;
  report_type: string;
  status: 'draft' | 'submitted' | 'accepted' | 'rejected';
  portal_confirmation_number?: string | null;
  total_workers: number;
  total_hours: number;
  total_gross_pay: number;
  storage_box?: string;
  generated_at?: string;
  submitted_at?: string;
  submitted_by?: string;
}

interface ComplianceAuditVaultViewProps {
  auditRecords: AuditRecord[];
  isLoading: boolean;
  onRefresh: () => void;
  onBackToDashboard: () => void;
}

interface AuditEventItem {
  id: string;
  actor_email: string;
  actor_role: string;
  event_category: string;
  entity_table: string;
  entity_id: string;
  action_type: string;
  override_reason?: string | null;
  created_at: string;
}

export default function ComplianceAuditVaultView({
  auditRecords,
  isLoading,
  onRefresh,
  onBackToDashboard,
}: ComplianceAuditVaultViewProps) {
  const [vaultTab, setVaultTab] = useState<'cp_queue' | 'audit_ledger' | 'timesheets'>('cp_queue');
  const [auditSearchQuery, setAuditSearchQuery] = useState('');
  const [auditFilterCertified, setAuditFilterCertified] = useState<'all' | 'certified' | 'standard'>('all');
  
  // CP Reports Queue (Milestone 9.7)
  const [cpReports, setCpReports] = useState<CpReportItem[]>([]);
  const [isLoadingCpReports, setIsLoadingCpReports] = useState(false);
  const [cpFilterStatus, setCpFilterStatus] = useState<string>('all');
  const [confirmModalReport, setConfirmModalReport] = useState<CpReportItem | null>(null);
  const [confirmNumberInput, setConfirmNumberInput] = useState('');
  const [isSubmittingConfirm, setIsSubmittingConfirm] = useState(false);

  // Immutable Audit Events Ledger (Milestone 10.1)
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [eventCategoryFilter, setEventCategoryFilter] = useState('all');

  // DOL Investigator Package Export (Milestone 10.5)
  const [isGeneratingPackage, setIsGeneratingPackage] = useState(false);
  const [showPackageModal, setShowPackageModal] = useState(false);
  const [packageJobNumber, setPackageJobNumber] = useState('');
  const [packageStorageBox, setPackageStorageBox] = useState('Box 179');

  const fetchCpReports = async () => {
    setIsLoadingCpReports(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/payroll/reports`);
      const data = await res.json();
      if (data.reports) {
        setCpReports(data.reports);
      }
    } catch (err) {
      console.error('Failed to fetch CP reports:', err);
    } finally {
      setIsLoadingCpReports(false);
    }
  };

  const fetchAuditEvents = async () => {
    setIsLoadingEvents(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/audit/events`);
      const data = await res.json();
      if (data.events) {
        setAuditEvents(data.events);
      }
    } catch (err) {
      console.error('Failed to fetch audit events:', err);
    } finally {
      setIsLoadingEvents(false);
    }
  };

  React.useEffect(() => {
    fetchCpReports();
    fetchAuditEvents();
  }, []);

  const handleDownloadAuditPackage = async () => {
    setIsGeneratingPackage(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/audit/generate-package`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_number: packageJobNumber.trim() || undefined,
          storage_box: packageStorageBox.trim() || 'Box 179',
          requested_by: 'Caroline (Admin)',
          include_timesheets: true,
          include_cp_reports: true,
          include_invoices: true,
          include_audit_trail: true,
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to generate audit package');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DOL_Audit_Package_${packageJobNumber || 'AllProjects'}_${new Date().toISOString().split('T')[0]}.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      setShowPackageModal(false);
    } catch (err) {
      alert('Error downloading audit package ZIP.');
    } finally {
      setIsGeneratingPackage(false);
    }
  };

  const handleConfirmSubmission = async () => {
    if (!confirmModalReport || !confirmNumberInput.trim()) {
      alert('Please enter a portal confirmation number.');
      return;
    }
    setIsSubmittingConfirm(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/payroll/reports/${confirmModalReport.id}/confirm-submission`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portal_confirmation_number: confirmNumberInput.trim(),
          submitted_by: 'Jacki (HR)',
          reporting_portal: 'LCPtracker / eComply',
        }),
      });
      if (res.ok) {
        setConfirmModalReport(null);
        setConfirmNumberInput('');
        fetchCpReports();
      } else {
        alert('Failed to save confirmation.');
      }
    } catch (err) {
      alert('Network error while saving confirmation.');
    } finally {
      setIsSubmittingConfirm(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-[#F1F4FD] p-8 font-sans text-[#142543]">
      <div className="max-w-6xl mx-auto w-full space-y-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <button
                onClick={onBackToDashboard}
                className="text-xs font-bold text-slate-500 hover:text-[#142543] transition flex items-center gap-1.5"
              >
                <i className="fa-solid fa-arrow-left"></i>
                <span>Back to Dashboard</span>
              </button>
              <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200 text-xs font-bold">
                <i className="fa-solid fa-vault"></i>
                <span>Compliance Audit Vault</span>
              </div>
            </div>
            <h2 className="text-xl font-black text-[#142543]">
              Permanent Compliance Vault &amp; Audit Trail
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Federal 3-Year Retention Mandate &bull; Immutable Global Audit Ledger &bull; DBRA Enforcement Packages
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowPackageModal(true)}
              className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-2"
            >
              <i className="fa-solid fa-box-archive"></i>
              <span>Generate Investigator ZIP</span>
            </button>
            <button
              onClick={onRefresh}
              disabled={isLoading}
              className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-bold text-[#142543] hover:bg-slate-50 bg-white transition shadow-sm flex items-center gap-2"
            >
              <i className={`fa-solid fa-rotate-right ${isLoading ? 'animate-spin text-[#2563EB]' : ''}`}></i>
              <span>Refresh Records</span>
            </button>
          </div>
        </div>

        {/* Header Tabs */}
        <div className="flex border-b border-slate-200 gap-4">
          <button
            onClick={() => setVaultTab('cp_queue')}
            className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition ${
              vaultTab === 'cp_queue'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-500 hover:text-[#142543]'
            }`}
          >
            <i className="fa-solid fa-file-lines"></i>
            <span>Certified Payroll Reports Queue ({cpReports.length})</span>
          </button>
          <button
            onClick={() => setVaultTab('audit_ledger')}
            className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition ${
              vaultTab === 'audit_ledger'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-500 hover:text-[#142543]'
            }`}
          >
            <i className="fa-solid fa-shield-halved"></i>
            <span>Immutable Audit Events Ledger ({auditEvents.length})</span>
          </button>
          <button
            onClick={() => setVaultTab('timesheets')}
            className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition ${
              vaultTab === 'timesheets'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-500 hover:text-[#142543]'
            }`}
          >
            <i className="fa-regular fa-folder-open"></i>
            <span>Timesheet Line Item Archive ({auditRecords.length})</span>
          </button>
        </div>

        {/* TAB 1: CERTIFIED PAYROLL REPORTS QUEUE (Milestone 9.7) */}
        {vaultTab === 'cp_queue' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 shadow-sm">
              <div className="inline-flex rounded-lg border border-slate-200 bg-[#F1F4FD] p-1 text-xs">
                {['all', 'draft', 'submitted', 'accepted'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setCpFilterStatus(st)}
                    className={`px-3 py-1 rounded-md font-bold capitalize transition ${
                      cpFilterStatus === st ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                    }`}
                  >
                    {st === 'all' ? `All (${cpReports.length})` : st}
                  </button>
                ))}
              </div>

              <button
                onClick={fetchCpReports}
                disabled={isLoadingCpReports}
                className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-[#142543] hover:bg-slate-50 bg-white transition shadow-sm flex items-center gap-1.5"
              >
                <i className={`fa-solid fa-rotate-right ${isLoadingCpReports ? 'animate-spin text-[#2563EB]' : ''}`}></i>
                <span>Refresh Queue</span>
              </button>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Report ID / Job #</th>
                    <th className="py-2.5 px-3">Period &amp; Week End</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3 text-right">Workers</th>
                    <th className="py-2.5 px-3 text-right">Total Hours</th>
                    <th className="py-2.5 px-3 text-right">Total Gross</th>
                    <th className="py-2.5 px-3">Status &amp; Portal Ref</th>
                    <th className="py-2.5 px-3">Box #</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                  {cpReports
                    .filter((r) => cpFilterStatus === 'all' || r.status === cpFilterStatus)
                    .map((rep) => (
                      <tr key={rep.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 font-sans">
                          <span className="font-mono font-bold text-[#2563EB] bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded text-[11px]">
                            {rep.job_number}
                          </span>
                          <div className="text-[11px] text-[#142543] font-medium mt-0.5">{rep.job_name || 'Prevailing Wage Project'}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                          {rep.period_end || '2026-09-28'}
                          <div className="text-[10px] text-slate-400">Payroll #{rep.payroll_number || '1'}</div>
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F1F4FD] text-[#142543] border border-slate-200">
                            {rep.report_type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-sans font-bold text-[#142543]">{rep.total_workers}</td>
                        <td className="py-2.5 px-3 text-right text-slate-700">{Number(rep.total_hours).toFixed(2)}h</td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#142543]">${Number(rep.total_gross_pay).toFixed(2)}</td>
                        <td className="py-2.5 px-3 font-sans">
                          {rep.status === 'submitted' ? (
                            <div>
                              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                                ðŸš€ Submitted
                              </span>
                              {rep.portal_confirmation_number && (
                                <div className="text-[10px] font-mono text-purple-800 mt-0.5">
                                  Ref: #{rep.portal_confirmation_number}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                              â³ Draft (Pending)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <span className="font-mono font-bold text-[#142543] bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">
                            {rep.storage_box || 'Box 179'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-sans">
                          {rep.status !== 'submitted' ? (
                            <button
                              onClick={() => {
                                setConfirmModalReport(rep);
                                setConfirmNumberInput('');
                              }}
                              className="px-2.5 py-1 bg-[#2563EB] hover:bg-blue-700 text-white rounded text-[11px] font-bold transition shadow-sm"
                            >
                              Confirm Filing
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-700">âœ“ Logged</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  {cpReports.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-6 text-center text-slate-500 font-sans">
                        No Certified Payroll reports generated yet. Generate reports from the Dashboard or Saved Payroll Rounds.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: IMMUTABLE AUDIT EVENTS LEDGER (Milestone 10.1) */}
        {vaultTab === 'audit_ledger' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 shadow-sm">
              <div className="inline-flex rounded-lg border border-slate-200 bg-[#F1F4FD] p-1 text-xs overflow-x-auto max-w-full">
                {['all', 'payroll_freeze', 'rate_override', 'invoice_approval', 'cp_submission', 'audit_export'].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setEventCategoryFilter(cat)}
                    className={`px-3 py-1 rounded-md font-bold capitalize transition whitespace-nowrap ${
                      eventCategoryFilter === cat ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                    }`}
                  >
                    {cat === 'all' ? `All Events (${auditEvents.length})` : cat.replace('_', ' ')}
                  </button>
                ))}
              </div>

              <button
                onClick={fetchAuditEvents}
                disabled={isLoadingEvents}
                className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold text-[#142543] hover:bg-slate-50 bg-white transition shadow-sm flex items-center gap-1.5"
              >
                <i className={`fa-solid fa-rotate-right ${isLoadingEvents ? 'animate-spin text-[#2563EB]' : ''}`}></i>
                <span>Refresh Audit Ledger</span>
              </button>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Timestamp (UTC)</th>
                    <th className="py-2.5 px-3">Actor &amp; Role</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Entity Table &amp; ID</th>
                    <th className="py-2.5 px-3">Action Type</th>
                    <th className="py-2.5 px-3">Override Reason / Audit Note</th>
                    <th className="py-2.5 px-3 text-right">Integrity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                  {auditEvents
                    .filter((ev) => eventCategoryFilter === 'all' || ev.event_category === eventCategoryFilter)
                    .map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                          {new Date(ev.created_at).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-bold text-[#142543]">{ev.actor_email}</div>
                          <div className="text-[10px] text-slate-500 capitalize">{ev.actor_role}</div>
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-[#2563EB] border border-blue-200">
                            {ev.event_category}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#142543]">
                          <span className="font-bold text-[#142543]">{ev.entity_table}</span>
                          <span className="text-slate-400">#</span>
                          <span>{ev.entity_id ? ev.entity_id.slice(0, 8) + '...' : ''}</span>
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#F1F4FD] text-[#142543] border border-slate-200">
                            {ev.action_type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-600 text-xs">
                          {ev.override_reason || <span className="text-slate-400 italic">Standard authorized system event</span>}
                        </td>
                        <td className="py-2.5 px-3 text-right font-sans">
                          <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                            ðŸ”’ Immutable
                          </span>
                        </td>
                      </tr>
                    ))}
                  {auditEvents.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500 font-sans">
                        No audit events recorded yet. Actions across approvals, overrides, and report submissions will appear here permanently.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: TIMESHEET LINE ITEM ARCHIVE */}
        {vaultTab === 'timesheets' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 shadow-sm">
              <input
                type="text"
                value={auditSearchQuery}
                onChange={(e) => setAuditSearchQuery(e.target.value)}
                placeholder="Search by worker name, job #, project, or trade..."
                className="w-full sm:max-w-md bg-[#F1F4FD] border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-[#142543] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
              />

              <div className="inline-flex rounded-lg border border-slate-200 bg-[#F1F4FD] p-1 text-xs">
                <button
                  onClick={() => setAuditFilterCertified('all')}
                  className={`px-3 py-1 rounded-md font-bold transition ${
                    auditFilterCertified === 'all' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                  }`}
                >
                  All ({auditRecords.length})
                </button>
                <button
                  onClick={() => setAuditFilterCertified('certified')}
                  className={`px-3 py-1 rounded-md font-bold transition ${
                    auditFilterCertified === 'certified' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                  }`}
                >
                  Certified Only
                </button>
                <button
                  onClick={() => setAuditFilterCertified('standard')}
                  className={`px-3 py-1 rounded-md font-bold transition ${
                    auditFilterCertified === 'standard' ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#142543]'
                  }`}
                >
                  Standard
                </button>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F8FAFC] text-[#142543] font-bold border-b border-slate-200 text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Worker &amp; Type</th>
                    <th className="py-2.5 px-3">Job # &amp; Name</th>
                    <th className="py-2.5 px-3">Trade</th>
                    <th className="py-2.5 px-3 text-right">Hours</th>
                    <th className="py-2.5 px-3 text-right">Base / Fringe</th>
                    <th className="py-2.5 px-3 text-right">Gross Pay</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Paper Box #</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                  {auditRecords
                    .filter((rec) => {
                      if (auditFilterCertified === 'certified' && !rec.is_certified_payroll) return false;
                      if (auditFilterCertified === 'standard' && rec.is_certified_payroll) return false;
                      if (auditSearchQuery.trim()) {
                        const q = auditSearchQuery.toLowerCase();
                        const w = (rec.worker_name || '').toLowerCase();
                        const j = (rec.job_number || '').toLowerCase();
                        const jn = (rec.job_name || '').toLowerCase();
                        const t = (rec.trade_name || '').toLowerCase();
                        return w.includes(q) || j.includes(q) || jn.includes(q) || t.includes(q);
                      }
                      return true;
                    })
                    .map((r, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{r.work_date || '2026-09-25'}</td>
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-bold text-[#142543]">{r.worker_name}</div>
                          <div className="text-[10px] text-slate-500">
                            {r.worker_type === 'in_house' ? 'In-House W2' : `Subcontractor (${r.subcontractor_company || '1099'})`}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <span className="font-mono font-bold text-[#2563EB] bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded text-[11px]">
                            {r.job_number}
                          </span>
                          <div className="text-[11px] text-slate-600 line-clamp-1">{r.job_name}</div>
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-600">{r.trade_name}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#142543]">{Number(r.hours_worked).toFixed(2)}h</td>
                        <td className="py-2.5 px-3 text-right text-slate-600 text-[11px]">
                          ${Number(r.applied_base_rate || 0).toFixed(2)} + ${Number(r.applied_fringe_rate || 0).toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#142543]">${Number(r.gross_pay || 0).toFixed(2)}</td>
                        <td className="py-2.5 px-3 font-sans">
                          {r.is_certified_payroll ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                              ðŸ›ï¸ Certified
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F1F4FD] text-slate-600 border border-slate-200">
                              Standard
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <span className="font-mono font-bold text-[#142543] bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">
                            Box 179
                          </span>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Portal Confirmation Modal */}
        {confirmModalReport && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="text-base font-bold text-[#142543]">Confirm Electronic Submission</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Job {confirmModalReport.job_number} &bull; Payroll #{confirmModalReport.payroll_number || '1'}
                  </p>
                </div>
                <button
                  onClick={() => setConfirmModalReport(null)}
                  className="text-slate-400 hover:text-[#142543] text-lg font-bold"
                >
                  &times;
                </button>
              </div>

              <div className="bg-[#F1F4FD] p-3 rounded-xl border border-slate-200 text-xs text-[#142543] space-y-1">
                <div><strong>Project:</strong> {confirmModalReport.job_name || 'Prevailing Wage Job'}</div>
                <div><strong>Period Ending:</strong> {confirmModalReport.period_end || '2026-09-28'}</div>
                <div><strong>Total Certified Gross:</strong> ${Number(confirmModalReport.total_gross_pay).toFixed(2)}</div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#142543] mb-1">
                  Portal Confirmation / Transaction #
                </label>
                <input
                  type="text"
                  value={confirmNumberInput}
                  onChange={(e) => setConfirmNumberInput(e.target.value)}
                  placeholder="e.g. LCP-883921-MD or eComply-99201"
                  className="w-full bg-[#F1F4FD] border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-[#142543] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setConfirmModalReport(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 bg-white shadow-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmSubmission}
                  disabled={isSubmittingConfirm || !confirmNumberInput.trim()}
                  className="px-4 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm disabled:opacity-50"
                >
                  {isSubmittingConfirm ? 'Saving...' : 'Record Confirmation'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DOL Investigator Audit Package Export Modal (Milestone 10.5) */}
        {showPackageModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-6 space-y-5">
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-2.5">
                  <span className="p-2.5 rounded-xl bg-blue-50 text-[#2563EB] text-lg">
                    <i className="fa-solid fa-box-archive"></i>
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[#142543]">DOL / State Audit Package Generator</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Produce comprehensive, self-contained ZIP archive for regulatory inspection
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowPackageModal(false)}
                  className="text-slate-400 hover:text-[#142543] text-lg font-bold"
                >
                  &times;
                </button>
              </div>

              <div className="bg-blue-50/70 border border-blue-200 p-3.5 rounded-xl text-xs text-[#142543] space-y-1.5">
                <div className="font-bold flex items-center gap-1.5 text-[#142543]">
                  <i className="fa-solid fa-landmark text-[#2563EB]"></i>
                  <span>Regulatory Package Manifest:</span>
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-700">
                  <li>00_AUDIT_MANIFEST.json with SHA-256 and retention headers</li>
                  <li>01_AUDIT_LEDGER with immutable global action events</li>
                  <li>02_CERTIFIED_REPORTS with WH-347 &amp; portal payroll data</li>
                  <li>03_TIMESHEETS &amp; rate schedules (prevailing wage breakdowns)</li>
                  <li>04_SUBCONTRACTOR_INVOICES &amp; dual-settlement proof</li>
                </ul>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-[#142543] mb-1">Target Project # (Optional)</label>
                  <input
                    type="text"
                    value={packageJobNumber}
                    onChange={(e) => setPackageJobNumber(e.target.value)}
                    placeholder="Leave blank for All Projects"
                    className="w-full bg-[#F1F4FD] border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs text-[#142543] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#142543] mb-1">Physical Archive Box #</label>
                  <input
                    type="text"
                    value={packageStorageBox}
                    onChange={(e) => setPackageStorageBox(e.target.value)}
                    placeholder="e.g. Box 179"
                    className="w-full bg-[#F1F4FD] border border-slate-200 rounded-lg px-3 py-2 font-mono text-xs text-[#142543] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => setShowPackageModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 bg-white transition shadow-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDownloadAuditPackage}
                  disabled={isGeneratingPackage}
                  className="px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm flex items-center gap-2 disabled:opacity-50"
                >
                  {isGeneratingPackage ? (
                    <>
                      <i className="fa-solid fa-spinner animate-spin"></i>
                      <span>Compiling ZIP Archive...</span>
                    </>
                  ) : (
                    <>
                      <i className="fa-solid fa-download"></i>
                      <span>Download Audit ZIP Package</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
