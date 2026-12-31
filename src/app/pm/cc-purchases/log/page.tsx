'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  X,
  Plus,
  ChevronDown,
  ChevronRight,
  FileText,
  RefreshCw,
  ExternalLink,
  Layers,
  List,
  Pencil,
  Save,
} from 'lucide-react';

function fmtMoney(n: number | null | undefined) {
  return `$${(Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface NormalizedCcRow {
  id: string;
  date: string;
  purchaser: string;
  merchant: string;
  receiptTotal: number;
  category: string;
  jobSubcategory: string;
  shippingToWarehouse: string;
  jobLabel: string;
  jobId: string | null;
  associatedWithCo: string;
  changeOrderLabel: string;
  comments: string;
  receipts: Array<{ filename: string; url: string; contentType?: string }>;
  status: string;
  createdAt: string;
  rawData: Record<string, any>;
}

export default function CcTransactionsLogPage() {
  const [rows, setRows] = useState<NormalizedCcRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grouped' | 'recent'>('grouped');
  const [searchQuery, setSearchQuery] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [previewReceipt, setPreviewReceipt] = useState<{
    filename: string;
    url: string;
    contentType?: string;
  } | null>(null);
  const [editingRow, setEditingRow] = useState<NormalizedCcRow | null>(null);
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [purchasers, setPurchasers] = useState<string[]>([]);
  const [jobOptions, setJobOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [coOptions, setCoOptions] = useState<Array<{ id: string; label: string }>>([]);

  const fetchTransactions = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/field-forms?type=all');
      const data = await res.json();
      if (res.ok && Array.isArray(data.submissions)) {
        const ccRows: NormalizedCcRow[] = data.submissions
          .filter((s: any) => s.form_type === 'cc_purchase' || s.form_type === 'pm_cc_purchase')
          .map((s: any) => {
            const d = s.data || {};
            const jobObj = Array.isArray(s.job) ? s.job[0] : s.job;
            const jobLabel = jobObj
              ? [jobObj.job_number, jobObj.project_name].filter(Boolean).join(' - ')
              : '';
            return {
              id: s.id,
              date: String(d.dateOfPurchase || d.date || s.submission_date || s.created_at?.slice(0, 10) || ''),
              purchaser: String(d.purchaser || d.employee || s.submitter_name || 'Unassigned').trim(),
              merchant: String(d.merchant || '—'),
              receiptTotal: Number(d.receiptTotal ?? 0) || 0,
              category: String(d.category || '—'),
              jobSubcategory: String(d.jobSubcategory || d.jobExpenseSubcategory || ''),
              shippingToWarehouse: String(d.shippingToWarehouse || ''),
              jobLabel,
              jobId: s.job_id || null,
              associatedWithCo: String(d.associatedWithCo || ''),
              changeOrderLabel: String(d.changeOrderLabel || ''),
              comments: String(d.comments || d.description || ''),
              receipts: Array.isArray(d.receiptPhotos) ? d.receiptPhotos : [],
              status: String(s.status || 'new'),
              createdAt: String(s.created_at || ''),
              rawData: d,
            };
          });
        setRows(ccRows);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTransactions();
    fetch('/api/public/forms/options')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setPurchasers(
          (d.purchasers || [])
            .map((p: any) => String(p?.name || '').trim())
            .filter(Boolean)
            .sort((a: string, b: string) => a.localeCompare(b))
        );
        setJobOptions(
          (d.jobs || []).map((j: any) => ({
            id: j.id,
            label: [j.job_number, j.project_name, j.client_company].filter(Boolean).join(' - '),
          }))
        );
        setCoOptions(
          (d.changeOrders || []).map((co: any) => ({
            id: co.id,
            label: [co.job_number, co.co_number].filter(Boolean).join('-') || co.id,
          }))
        );
      })
      .catch(() => {});
  }, [fetchTransactions]);

  const openEditModal = (row: NormalizedCcRow) => {
    setEditingRow(row);
    setEditForm({
      date: row.date,
      purchaser: row.purchaser,
      merchant: row.merchant === '—' ? '' : row.merchant,
      receiptTotal: row.receiptTotal,
      category: row.category === '—' ? 'Job' : row.category,
      jobSubcategory: row.jobSubcategory || '',
      shippingToWarehouse: row.shippingToWarehouse || '',
      jobId: row.jobId || '',
      associatedWithCo: row.associatedWithCo || '',
      changeOrderId: row.rawData?.changeOrderId || '',
      changeOrderLabel: row.changeOrderLabel || '',
      comments: row.comments || '',
      status: row.status || 'new',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    setIsSavingEdit(true);
    try {
      const nextCo = coOptions.find((c) => c.id === editForm.changeOrderId);
      const nextData = {
        ...editingRow.rawData,
        purchaser: editForm.purchaser,
        employee: editForm.purchaser,
        merchant: editForm.merchant,
        dateOfPurchase: editForm.date,
        date: editForm.date,
        receiptTotal: Math.round((Number(editForm.receiptTotal) || 0) * 100) / 100,
        category: editForm.category,
        jobSubcategory: editForm.category === 'Job' ? editForm.jobSubcategory : null,
        shippingToWarehouse:
          editForm.category === 'Job' && editForm.jobSubcategory === 'Item(s) to Resell'
            ? editForm.shippingToWarehouse
            : null,
        associatedWithCo:
          editForm.category === 'Job' && editForm.jobSubcategory === 'Item(s) to Resell'
            ? editForm.associatedWithCo
            : null,
        changeOrderId:
          editForm.category === 'Job' &&
          editForm.jobSubcategory === 'Item(s) to Resell' &&
          editForm.associatedWithCo === 'Yes'
            ? editForm.changeOrderId || null
            : null,
        changeOrderLabel:
          editForm.category === 'Job' &&
          editForm.jobSubcategory === 'Item(s) to Resell' &&
          editForm.associatedWithCo === 'Yes'
            ? nextCo?.label || editForm.changeOrderLabel || null
            : null,
        comments: editForm.comments || null,
        description: editForm.comments || editingRow.rawData?.description || null,
      };

      const res = await fetch('/api/field-forms', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingRow.id,
          status: editForm.status,
          jobId: editForm.category === 'Job' ? editForm.jobId || null : null,
          submitterName: editForm.purchaser,
          submissionDate: editForm.date || null,
          data: nextData,
        }),
      });
      if (res.ok) {
        setEditingRow(null);
        await fetchTransactions();
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const employeeList = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.purchaser) set.add(r.purchaser);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (employeeFilter !== 'ALL' && r.purchaser !== employeeFilter) return false;
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (q) {
        const hay = `${r.purchaser} ${r.merchant} ${r.jobLabel} ${r.changeOrderLabel} ${r.comments} ${r.category} ${r.jobSubcategory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, employeeFilter, categoryFilter, searchQuery]);

  const groupedByEmployee = useMemo(() => {
    const map = new Map<string, NormalizedCcRow[]>();
    for (const r of filteredRows) {
      const key = r.purchaser || 'Unassigned';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([employee, items]) => ({
        employee,
        items,
        total: items.reduce((s, it) => s + it.receiptTotal, 0),
      }));
  }, [filteredRows]);

  const totalSpend = useMemo(
    () => filteredRows.reduce((s, r) => s + r.receiptTotal, 0),
    [filteredRows]
  );

  const handleStatusChange = async (id: string, nextStatus: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status: nextStatus } : r)));
    await fetch('/api/field-forms', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: nextStatus }),
    }).catch(() => {});
  };

  const toggleGroup = (emp: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [emp]: !prev[emp] }));
  };

  const renderRows = (list: NormalizedCcRow[]) =>
    list.map((r, idx) => (
      <tr key={r.id} className="hover:bg-slate-50/80 border-b border-slate-200 text-[11px]">
        <td className="px-2.5 py-2 text-slate-400 border-r border-slate-100">{idx + 1}</td>
        <td className="px-2.5 py-2 font-mono text-slate-700 whitespace-nowrap border-r border-slate-100">
          {r.date || '—'}
        </td>
        <td className="px-2.5 py-2 font-semibold text-slate-900 whitespace-nowrap border-r border-slate-100">
          {r.purchaser}
        </td>
        <td className="px-2.5 py-2 text-slate-800 border-r border-slate-100">{r.merchant}</td>
        <td className="px-2.5 py-2 text-right font-mono font-semibold text-slate-900 whitespace-nowrap border-r border-slate-100">
          {fmtMoney(r.receiptTotal)}
        </td>
        <td className="px-2.5 py-2 border-r border-slate-100">
          <span className="inline-block px-2 py-0.5 rounded-full bg-[#e8eef7] text-slate-800 text-[10px] font-medium">
            {r.category}
          </span>
        </td>
        <td className="px-2.5 py-2 text-slate-700 border-r border-slate-100">
          {r.jobSubcategory || '—'}
        </td>
        <td className="px-2.5 py-2 border-r border-slate-100">
          {r.shippingToWarehouse ? (
            <span
              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold text-white ${
                r.shippingToWarehouse === 'Yes' ? 'bg-[#166534]' : 'bg-[#991b1b]'
              }`}
            >
              {r.shippingToWarehouse}
            </span>
          ) : (
            <span className="text-slate-300">—</span>
          )}
        </td>
        <td className="px-2.5 py-2 border-r border-slate-100 max-w-[220px] truncate">
          {r.jobId && r.jobLabel ? (
            <Link href={`/jobs/${r.jobId}`} className="text-blue-600 hover:underline font-medium">
              {r.jobLabel}
            </Link>
          ) : (
            <span className="text-slate-400">{r.jobLabel || '—'}</span>
          )}
        </td>
        <td className="px-2.5 py-2 border-r border-slate-100 whitespace-nowrap">
          {r.associatedWithCo === 'Yes' ? (
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
              {r.changeOrderLabel || 'Yes'}
            </span>
          ) : r.associatedWithCo ? (
            <span className="text-slate-500">{r.associatedWithCo}</span>
          ) : (
            <span className="text-slate-300">—</span>
          )}
        </td>
        <td className="px-2.5 py-2 text-slate-600 max-w-[220px] truncate border-r border-slate-100">
          {r.comments || '—'}
        </td>
        <td className="px-2.5 py-2 border-r border-slate-100 whitespace-nowrap">
          {r.receipts.length > 0 ? (
            <div className="flex items-center gap-1">
              {r.receipts.map((att, aIdx) => (
                <button
                  key={`${r.id}-att-${aIdx}`}
                  type="button"
                  onClick={() => setPreviewReceipt(att)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-medium cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span>View</span>
                </button>
              ))}
            </div>
          ) : (
            <span className="text-slate-300">—</span>
          )}
        </td>
        <td className="px-2 py-1.5 border-r border-slate-100">
          <select
            value={r.status}
            onChange={(e) => handleStatusChange(r.id, e.target.value)}
            className="px-2 py-0.5 rounded border border-slate-200 bg-white text-[10px] font-semibold text-slate-700 cursor-pointer"
          >
            <option value="new">New</option>
            <option value="reviewed">Reviewed</option>
            <option value="resolved">Resolved</option>
          </select>
        </td>
        <td className="px-2 py-1.5 text-center">
          <button
            type="button"
            onClick={() => openEditModal(r)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[10px] font-semibold text-slate-700 cursor-pointer"
            title="Edit transaction"
          >
            <Pencil className="w-3 h-3" />
            <span>Edit</span>
          </button>
        </td>
      </tr>
    ));

  const tableHead = (
    <thead>
      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
        <th className="px-2.5 py-2 w-8 border-r border-slate-200">#</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Date</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Purchaser</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Merchant</th>
        <th className="px-2.5 py-2 text-right border-r border-slate-200">Receipt Total</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Category</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Subcategory</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Warehouse</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Job</th>
        <th className="px-2.5 py-2 border-r border-slate-200">CO</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Comments</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Receipt</th>
        <th className="px-2.5 py-2 border-r border-slate-200">Status</th>
        <th className="px-2.5 py-2 text-center">Edit</th>
      </tr>
    </thead>
  );

  return (
    <div className="-mx-4 -my-8 sm:-mx-6 lg:-mx-8 bg-white min-h-[calc(100vh-56px)] text-slate-900 flex flex-col">
      {/* Top Toolbar */}
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Credit Card Transactions Log</h1>
          <p className="text-xs text-slate-500">
            {filteredRows.length} transactions &bull; {employeeList.length} employees &bull; Total{' '}
            <span className="font-mono font-bold text-slate-800">{fmtMoney(totalSpend)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                viewMode === 'grouped'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>By Employee</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('recent')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                viewMode === 'recent'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Recent</span>
            </button>
          </div>

          <button
            type="button"
            onClick={fetchTransactions}
            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <Link
            href="/pm/cc-purchases"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2d3239] hover:bg-black text-white font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log CC Purchase</span>
          </Link>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search employee, merchant, job, CO, comments..."
            className="w-full pl-8 pr-7 py-1.5 rounded-md border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select
          value={employeeFilter}
          onChange={(e) => setEmployeeFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium"
        >
          <option value="ALL">All Employees</option>
          {employeeList.map((emp) => (
            <option key={emp} value={emp}>
              {emp}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-medium"
        >
          <option value="ALL">All Categories</option>
          <option value="Job">Job</option>
          <option value="Vehicle">Vehicle</option>
          <option value="Office">Office</option>
        </select>
      </div>

      {/* Spreadsheet Body */}
      <div className="flex-1 overflow-auto p-6">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-400">
            Loading credit card transactions...
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
            No credit card transactions match your filters.
          </div>
        ) : viewMode === 'grouped' ? (
          <div className="space-y-6">
            {groupedByEmployee.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.employee]);
              return (
                <div
                  key={group.employee}
                  className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.employee)}
                    className="w-full px-4 py-2.5 bg-[#f3f5f8] hover:bg-slate-200/70 border-b border-slate-200 flex items-center justify-between text-xs cursor-pointer"
                  >
                    <div className="flex items-center gap-2 font-bold text-slate-900">
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                      <span>{group.employee}</span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-semibold text-slate-600">
                        {group.items.length} transaction{group.items.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="font-mono font-bold text-slate-900">
                      Sum {fmtMoney(group.total)}
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        {tableHead}
                        <tbody>{renderRows(group.items)}</tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 overflow-x-auto bg-white">
            <table className="w-full text-left border-collapse">
              {tableHead}
              <tbody>{renderRows(filteredRows)}</tbody>
            </table>
          </div>
        )}
      </div>

      {/* Receipt Preview Modal */}
      {previewReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 truncate">
                {previewReceipt.filename}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={previewReceipt.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewReceipt(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-50 flex items-center justify-center">
              {previewReceipt.contentType?.includes('pdf') ||
              previewReceipt.filename.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={previewReceipt.url}
                  className="w-full h-[65vh] rounded border border-slate-200 bg-white"
                  title={previewReceipt.filename}
                />
              ) : (
                <img
                  src={previewReceipt.url}
                  alt={previewReceipt.filename}
                  className="max-w-full max-h-[65vh] object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Transaction Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-xs"
          >
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <h2 className="font-bold text-sm">Edit Credit Card Transaction</h2>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Purchaser
                  </label>
                  <select
                    value={editForm.purchaser || ''}
                    onChange={(e) => setEditForm({ ...editForm, purchaser: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="">Select Purchaser...</option>
                    {purchasers.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={editForm.date || ''}
                    onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Merchant
                  </label>
                  <input
                    type="text"
                    value={editForm.merchant || ''}
                    onChange={(e) => setEditForm({ ...editForm, merchant: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Receipt Total ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editForm.receiptTotal ?? ''}
                    onChange={(e) => setEditForm({ ...editForm, receiptTotal: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Category
                  </label>
                  <select
                    value={editForm.category || 'Job'}
                    onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="Job">Job</option>
                    <option value="Vehicle">Vehicle</option>
                    <option value="Office">Office</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Status
                  </label>
                  <select
                    value={editForm.status || 'new'}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="new">New</option>
                    <option value="reviewed">Reviewed</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>

              {editForm.category === 'Job' && (
                <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Job Expense Subcategory
                      </label>
                      <select
                        value={editForm.jobSubcategory || ''}
                        onChange={(e) =>
                          setEditForm({ ...editForm, jobSubcategory: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      >
                        <option value="">Select...</option>
                        <option value="Item(s) to Resell">Item(s) to Resell</option>
                        <option value="Supplies">Supplies</option>
                        <option value="Tools">Tools</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Job
                      </label>
                      <select
                        value={editForm.jobId || ''}
                        onChange={(e) => setEditForm({ ...editForm, jobId: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                      >
                        <option value="">Select Job...</option>
                        {jobOptions.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {editForm.jobSubcategory === 'Item(s) to Resell' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Shipping to Warehouse?
                        </label>
                        <select
                          value={editForm.shippingToWarehouse || ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, shippingToWarehouse: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                        >
                          <option value="">Select...</option>
                          <option value="Yes">Yes</option>
                          <option value="No">No</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Associated with CO?
                        </label>
                        <select
                          value={editForm.associatedWithCo || ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, associatedWithCo: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                        >
                          <option value="">Select...</option>
                          <option value="Yes">Yes</option>
                          <option value="No">No</option>
                        </select>
                      </div>
                      {editForm.associatedWithCo === 'Yes' && (
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Change Order
                          </label>
                          <select
                            value={editForm.changeOrderId || ''}
                            onChange={(e) =>
                              setEditForm({ ...editForm, changeOrderId: e.target.value })
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                          >
                            <option value="">Select CO...</option>
                            {coOptions.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Comments / Notes
                </label>
                <textarea
                  rows={2}
                  value={editForm.comments || ''}
                  onChange={(e) => setEditForm({ ...editForm, comments: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white"
                />
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingEdit ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
