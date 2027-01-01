'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X, Plus, Paperclip, CheckCircle2, Loader2 } from 'lucide-react';
import AirtableBlueHeader from '@/components/forms/AirtableBlueHeader';

function fmtMoney(val: number | null | undefined): string {
  return `$${(Number(val) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime(raw: string | null | undefined): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).toLowerCase().replace(' ', '')}`;
}

function splitName(full: string | null | undefined): { first: string; last: string } {
  const s = String(full || '').trim();
  if (!s) return { first: '—', last: '—' };
  const parts = s.split(/\s+/);
  return {
    first: parts[0] || '—',
    last: parts.slice(1).join(' ') || '—',
  };
}

export default function AssignPmDashboardPage() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; name: string }>>([]);
  const [search, setSearch] = useState('');
  const [isLoadingList, setIsLoadingList] = useState(true);

  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedJobDetail, setSelectedJobDetail] = useState<any | null>(null);
  const [customerContacts, setCustomerContacts] = useState<any[]>([]);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [isAssigning, setIsAssigning] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadUnassignedJobs = useCallback(async (q: string) => {
    setIsLoadingList(true);
    try {
      const params = new URLSearchParams({
        pm: 'unassigned',
        pageSize: '100',
        lite: '1',
      });
      if (q.trim()) params.set('search', q.trim());
      const res = await fetch(`/api/jobs?${params.toString()}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.jobs)) {
        setJobs(data.jobs);
        setSelectedJobId((prev) => {
          if (prev && data.jobs.some((j: any) => j.id === prev)) return prev;
          return data.jobs[0]?.id || null;
        });
      }
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadUnassignedJobs(search);
    }, 200);
    return () => clearTimeout(t);
  }, [search, loadUnassignedJobs]);

  useEffect(() => {
    fetch('/api/public/forms/options')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.purchasers)) {
          setEmployees(d.purchasers);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedJobId) {
      setSelectedJobDetail(null);
      setCustomerContacts([]);
      return;
    }
    // Render immediately from the list row so switching jobs is instant
    const listRow = jobs.find((j) => j.id === selectedJobId) || null;
    if (listRow) {
      setSelectedJobDetail(listRow);
      setIsLoadingDetail(false);
    } else {
      setIsLoadingDetail(true);
    }

    let cancelled = false;
    fetch(`/api/jobs/${selectedJobId}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d?.job) {
          setSelectedJobDetail(d.job);
          setCustomerContacts(Array.isArray(d.customerContacts) ? d.customerContacts : []);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedJobId, jobs]);

  const handleAssignPm = async (employeeName: string) => {
    if (!selectedJobId) return;
    setIsAssigning(true);
    try {
      const res = await fetch(`/api/jobs/${selectedJobId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectManager: employeeName }),
      });
      if (res.ok) {
        setToastMsg(`Assigned ${employeeName} to ${selectedJobDetail?.job_number || selectedJobDetail?.project_name || 'job'}.`);
        setIsEmployeeModalOpen(false);
        setEmployeeSearch('');
        await loadUnassignedJobs(search);
        setTimeout(() => setToastMsg(null), 4000);
      }
    } finally {
      setIsAssigning(false);
    }
  };

  const filteredEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter((e) => e.name.toLowerCase().includes(q));
  }, [employees, employeeSearch]);

  const job = selectedJobDetail;
  const lineItems: any[] = Array.isArray(job?.line_items) ? job.line_items : [];

  const totalMaterial = lineItems.reduce(
    (s, it) => s + (Number(it.material_cost ?? it.material ?? 0) || 0),
    0
  );
  const totalLabor = lineItems.reduce(
    (s, it) => s + (Number(it.labor_cost ?? it.labor ?? 0) || 0),
    0
  );
  const totalFreight = lineItems.reduce(
    (s, it) => s + (Number(it.freight_cost ?? it.freight ?? 0) || 0),
    0
  );
  const totalTax = lineItems.reduce(
    (s, it) => s + (Number(it.tax_cost ?? it.tax ?? 0) || 0),
    0
  );
  const totalCosts = totalMaterial + totalLabor + totalFreight + totalTax;
  const contractAmount = Number(job?.contract_amount ?? job?.quote_amount ?? 0) || 0;
  const profitPct =
    contractAmount > 0 ? `${(((contractAmount - totalCosts) / contractAmount) * 100).toFixed(1)}%` : '—';

  const sectionsList = useMemo(() => {
    const set = new Set<string>();
    lineItems.forEach((it) => {
      const sec = String(it.section ?? it.category ?? '').trim();
      if (sec) set.add(sec);
    });
    if (set.size === 0 && job?.scope_of_work) {
      return [String(job.scope_of_work)];
    }
    return Array.from(set);
  }, [lineItems, job]);

  const primaryPoc = customerContacts.find((c) => c.is_primary) || customerContacts[0] || null;
  const pocName = splitName(primaryPoc?.full_name || job?.client_name);
  const pocEmail = primaryPoc?.email || job?.client_email || '—';
  const pocPhone = primaryPoc?.phone || job?.client_phone || '—';

  const detailSheetUrl = job?.job_detail_sheet_url || job?.scope_pdf_url || null;
  const detailSheetName = job?.job_detail_sheet_filename || job?.scope_pdf_filename || 'Attachment';

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col lg:flex-row">
      <AirtableBlueHeader title="Jobs" />

      {/* Left Sidebar: Unassigned Jobs */}
      <aside className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white lg:h-screen lg:sticky lg:top-0">
        <div className="p-2.5 border-b border-slate-200">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search unassigned jobs..."
              className="w-full pl-8 pr-7 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="mt-1.5 px-1 flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-semibold">Unassigned Jobs</span>
            <span>{jobs.length}</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 max-h-64 lg:max-h-none">
          {isLoadingList ? (
            <div className="p-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading jobs...</span>
            </div>
          ) : jobs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">No jobs matched</div>
          ) : (
            jobs.map((j) => {
              const active = j.id === selectedJobId;
              return (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => setSelectedJobId(j.id)}
                  className={`w-full text-left px-3.5 py-2.5 transition cursor-pointer ${
                    active ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 leading-snug">
                    {[j.job_number, j.project_name, j.client_company].filter(Boolean).join(' - ')}
                  </div>
                  {(j.contract_status || j.status) && (
                    <span className="inline-block mt-1 px-2 py-0.5 rounded bg-slate-200/80 text-[10px] font-medium text-slate-700">
                      {j.contract_status || j.status}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Pane: Job Details & PM Assignment */}
      <main className="flex-1 min-w-0 bg-white">
        {toastMsg && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Top Bar: Job Name & Customer */}
        <div className="px-6 py-4 border-b border-slate-200 space-y-1.5">
          <div className="flex items-baseline gap-4 text-sm">
            <span className="font-bold text-slate-900 w-24 shrink-0">Job Name:</span>
            <span className="font-semibold text-slate-800">
              {job ? `${job.job_number ? `${job.job_number} - ` : ''}${job.project_name || '—'}` : '—'}
            </span>
          </div>
          <div className="flex items-baseline gap-4 text-sm">
            <span className="font-bold text-slate-900 w-24 shrink-0">Customer:</span>
            <span className="font-semibold text-slate-800">{job?.client_company || '—'}</span>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {isLoadingDetail ? (
            <div className="p-10 text-center text-xs text-slate-400">Loading job details...</div>
          ) : (
            <>
              {/* Two-column Info Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* Left Column */}
                <div className="space-y-5">
                  {/* Job Details */}
                  <div className="space-y-2.5">
                    <h2 className="text-sm font-bold text-slate-900">Job Details</h2>
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-3 gap-4 text-xs">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Contract Amount
                        </div>
                        <div className="text-slate-900 font-medium">{fmtMoney(contractAmount)}</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Total Costs
                        </div>
                        <div className="text-slate-900 font-medium">
                          {lineItems.length > 0 ? fmtMoney(totalCosts) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">Profit %</div>
                        <div className="text-slate-900 font-medium">{profitPct}</div>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 gap-4 text-xs">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">Sections</div>
                        <div className="flex flex-wrap gap-1">
                          {sectionsList.length === 0 ? (
                            <span className="text-slate-500">—</span>
                          ) : (
                            sectionsList.map((sec) => (
                              <span
                                key={sec}
                                className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 text-[11px] font-medium"
                              >
                                {sec}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">Customer</div>
                        <div className="text-slate-900">{job?.client_company || '—'}</div>
                      </div>
                    </div>
                  </div>

                  {/* Point of Contact */}
                  <div className="space-y-2.5">
                    <h2 className="text-sm font-bold text-slate-900">Point of Contact</h2>
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-2 gap-4 text-xs">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Job POC First Name
                        </div>
                        <div className="text-slate-900">{pocName.first}</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Job POC Last Name
                        </div>
                        <div className="text-slate-900">{pocName.last}</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Job POC Email
                        </div>
                        <div className="text-slate-900 break-all">{pocEmail}</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Job POC Phone
                        </div>
                        <div className="text-slate-900">{pocPhone}</div>
                      </div>
                    </div>
                  </div>

                  {/* Job Location */}
                  <div className="space-y-2.5">
                    <h2 className="text-sm font-bold text-slate-900">Job Location</h2>
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 grid grid-cols-3 gap-4 text-xs">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Job Address - Street
                        </div>
                        <div className="text-slate-900">{job?.address_street || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Job Address - City
                        </div>
                        <div className="text-slate-900">{job?.address_city || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Job Address - State
                        </div>
                        <div className="text-slate-900">{job?.address_state || '—'}</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column */}
                <div className="space-y-5">
                  {/* Estimating */}
                  <div className="space-y-2.5">
                    <h2 className="text-sm font-bold text-slate-900">Estimating</h2>
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-4 text-xs">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">
                            Estimator
                          </div>
                          <div className="text-slate-900">{job?.estimator_name || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">
                            Job Detail Sheet
                          </div>
                          {detailSheetUrl ? (
                            <a
                              href={detailSheetUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>{detailSheetName}</span>
                            </a>
                          ) : (
                            <div className="text-slate-400">No attachments</div>
                          )}
                        </div>
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Date Created
                        </div>
                        <div className="text-slate-900">{formatDateTime(job?.created_at)}</div>
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold text-slate-700 mb-1">
                          Estimator Notes
                        </div>
                        <div className="text-slate-800 whitespace-pre-wrap">
                          {job?.notes || '—'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Billing Notes */}
                  <div className="space-y-2.5">
                    <h2 className="text-sm font-bold text-slate-900">Billing Notes</h2>
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 space-y-4 text-xs">
                      <div className="grid grid-cols-3 gap-4">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">
                            Certified Payroll
                          </div>
                          <div className="text-slate-900">
                            {job?.is_certified ? 'Yes' : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">Bond</div>
                          <div className="text-slate-900">{job?.has_bond ? 'Yes' : '—'}</div>
                        </div>
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">Union</div>
                          <div className="text-slate-900">{job?.is_union ? 'Yes' : '—'}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">Tax</div>
                          <div className="text-slate-900">{job?.tax_status || '—'}</div>
                        </div>
                        <div>
                          <div className="text-[11px] font-semibold text-slate-700 mb-1">
                            Billing System
                          </div>
                          <div className="text-slate-900">{job?.billing_system || '—'}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="rounded-lg border border-slate-200 overflow-hidden bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-white border-b border-slate-200 text-[11px] text-slate-700">
                      <tr>
                        <th className="py-2 px-3 font-semibold border-r border-slate-200">Name</th>
                        <th className="py-2 px-3 font-semibold border-r border-slate-200">
                          Scope Item
                        </th>
                        <th className="py-2 px-3 font-semibold border-r border-slate-200">Section</th>
                        <th className="py-2 px-3 font-semibold border-r border-slate-200">
                          Supplier
                        </th>
                        <th className="py-2 px-3 font-semibold border-r border-slate-200 text-right">
                          Material $ Estimate
                        </th>
                        <th className="py-2 px-3 font-semibold border-r border-slate-200 text-right">
                          Labor $ Estimate
                        </th>
                        <th className="py-2 px-3 font-semibold text-right">Freight $ Estimate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {lineItems.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-slate-400">
                            No visible records
                          </td>
                        </tr>
                      ) : (
                        lineItems.map((it, idx) => {
                          const scopeItem = String(
                            it.scope_item ?? it.description ?? it.name ?? ''
                          );
                          const section = String(it.section ?? it.category ?? '');
                          const supplier = String(it.supplier ?? it.vendor ?? '');
                          const mat = Number(it.material_cost ?? it.material ?? 0) || 0;
                          const lab = Number(it.labor_cost ?? it.labor ?? 0) || 0;
                          const fr = Number(it.freight_cost ?? it.freight ?? 0) || 0;
                          return (
                            <tr key={it.id || idx} className="hover:bg-slate-50/60">
                              <td className="py-2 px-3 border-r border-slate-200 font-mono text-[11px] text-slate-600">
                                {job?.job_number ? `${job.job_number} - ` : ''}
                                {scopeItem || `Item ${idx + 1}`}
                              </td>
                              <td className="py-2 px-3 border-r border-slate-200">{scopeItem || '—'}</td>
                              <td className="py-2 px-3 border-r border-slate-200">{section || '—'}</td>
                              <td className="py-2 px-3 border-r border-slate-200">{supplier || '—'}</td>
                              <td className="py-2 px-3 border-r border-slate-200 text-right">
                                {fmtMoney(mat)}
                              </td>
                              <td className="py-2 px-3 border-r border-slate-200 text-right">
                                {fmtMoney(lab)}
                              </td>
                              <td className="py-2 px-3 text-right">{fmtMoney(fr)}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot className="border-t border-slate-200 bg-slate-50/60 text-[11px] text-slate-600">
                      <tr>
                        <td className="py-1.5 px-3 font-medium" colSpan={4}>
                          {lineItems.length} {lineItems.length === 1 ? 'item' : 'items'}
                        </td>
                        <td className="py-1.5 px-3 text-right">Sum {fmtMoney(totalMaterial)}</td>
                        <td className="py-1.5 px-3 text-right">Sum {fmtMoney(totalLabor)}</td>
                        <td className="py-1.5 px-3 text-right">Sum {fmtMoney(totalFreight)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Project Manager Assignment */}
              <div className="space-y-2.5">
                <h2 className="text-sm font-bold text-slate-900">Project Manager</h2>
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div className="text-slate-700">
                    Use the &ldquo;+ Add Employee&rdquo; field to the right to assign a Project
                    Manager to this job.
                  </div>
                  <button
                    type="button"
                    disabled={!job || isAssigning}
                    onClick={() => setIsEmployeeModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-800 shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-slate-500" />
                    <span>Add employee</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Employee / PM Picker Modal */}
      {isEmployeeModalOpen && (
        <div
          onClick={() => setIsEmployeeModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Assign Project Manager</h3>
              <button
                type="button"
                onClick={() => setIsEmployeeModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-slate-100">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={employeeSearch}
                  onChange={(e) => setEmployeeSearch(e.target.value)}
                  placeholder="Search employees..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {filteredEmployees.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No matching employees found.
                </div>
              ) : (
                filteredEmployees.map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    disabled={isAssigning}
                    onClick={() => handleAssignPm(emp.name)}
                    className="w-full text-left px-4 py-2.5 hover:bg-slate-50 transition cursor-pointer text-xs font-semibold text-slate-900 disabled:opacity-50"
                  >
                    {emp.name}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
