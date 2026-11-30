'use client';

import React, { useEffect, useState } from 'react';

export default function EmployeePayrollDashboard() {
  const [employees, setEmployees] = useState<any[]>([]);
  const [crmUsers, setCrmUsers] = useState<any[]>([]);
  const [crmInstallers, setCrmInstallers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [selectedEmp, setSelectedEmp] = useState<any | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  const [newWorker, setNewWorker] = useState({
    first_name: '',
    last_name: '',
    email: '',
    worker_type: 'in_house',
    subcontractor_company: '',
    tsheets_user_id: '',
    base_hourly_rate: '',
    pto_rate: '',
    profit_sharing_rate: '',
    four_zero_one_k_rate: '',
    health_insurance_rate: '',
    has_401k: false,
    has_health_insurance: false,
  });

  const [editRates, setEditRates] = useState<any>({});

  async function loadEmployees() {
    setLoading(true);
    try {
      const res = await fetch('/api/hr/employees');
      const data = await res.json();
      setEmployees(data.employees || []);
      setCrmUsers(data.crm_user_profiles || []);
      setCrmInstallers(data.crm_installers || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadEmployees();
  }, []);

  async function handleSyncCrm() {
    setSyncing(true);
    try {
      await fetch('/api/hr/employees/sync-crm', { method: 'POST' });
      await loadEmployees();
    } finally {
      setSyncing(false);
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    await fetch('/api/hr/employees/upload-csv', { method: 'POST', body: fd });
    await loadEmployees();
  }

  async function handleCreateWorker(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/hr/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newWorker,
          tsheets_user_id: newWorker.tsheets_user_id ? Number(newWorker.tsheets_user_id) : null,
          base_hourly_rate: Number(newWorker.base_hourly_rate || 0),
          pto_rate: Number(newWorker.pto_rate || 0),
          profit_sharing_rate: Number(newWorker.profit_sharing_rate || 0),
          four_zero_one_k_rate: Number(newWorker.four_zero_one_k_rate || 0),
          health_insurance_rate: Number(newWorker.health_insurance_rate || 0),
        }),
      });
      if (res.ok) {
        setShowAdd(false);
        await loadEmployees();
      }
    } finally {
      setSaving(false);
    }
  }

  function openEdit(emp: any) {
    setSelectedEmp(emp);
    setEditRates({
      base_hourly_rate: emp.current_rate?.base_hourly_rate ?? 0,
      pto_rate: emp.current_rate?.pto_rate ?? 0,
      profit_sharing_rate: emp.current_rate?.profit_sharing_rate ?? 0,
      four_zero_one_k_rate: emp.current_rate?.four_zero_one_k_rate ?? 0,
      health_insurance_rate: emp.current_rate?.health_insurance_rate ?? 0,
      has_401k: Boolean(emp.fringe_benefits?.has_401k),
      has_health_insurance: Boolean(emp.fringe_benefits?.has_health_insurance),
      user_profile_id: emp.user_profile_id || '',
      installer_id: emp.installer_id || '',
      tsheets_user_id: emp.tsheets_user_id || '',
      audit_notes: '',
    });
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEmp) return;
    setSaving(true);
    try {
      await fetch(`/api/hr/employees/${selectedEmp.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editRates,
          user_profile_id: editRates.user_profile_id || null,
          installer_id: editRates.installer_id || null,
          tsheets_user_id: editRates.tsheets_user_id ? Number(editRates.tsheets_user_id) : null,
        }),
      });
      setSelectedEmp(null);
      await loadEmployees();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Employees, Rates &amp; CRM Link</h1>
          <p className="text-sm text-slate-600">
            Manage base hourly rates, Davis-Bacon fringe benefit credits, and links to CRM Employees &amp; Installers.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSyncCrm}
            disabled={syncing}
            className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <i className="fa-solid fa-arrows-rotate mr-1.5" />
            {syncing ? 'Syncing CRM...' : 'Sync from CRM Employees & Installers'}
          </button>
          <label className="cursor-pointer px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
            <i className="fa-solid fa-file-csv mr-1.5" />
            Import Rates CSV
            <input type="file" accept=".csv" className="hidden" onChange={handleCsvUpload} />
          </label>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            + Add Worker
          </button>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreateWorker}
          className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3"
        >
          <input
            required
            placeholder="First Name *"
            value={newWorker.first_name}
            onChange={(e) => setNewWorker({ ...newWorker, first_name: e.target.value })}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
          <input
            placeholder="Last Name"
            value={newWorker.last_name}
            onChange={(e) => setNewWorker({ ...newWorker, last_name: e.target.value })}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
          <select
            value={newWorker.worker_type}
            onChange={(e) => setNewWorker({ ...newWorker, worker_type: e.target.value })}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
          >
            <option value="in_house">In-House (W-2)</option>
            <option value="subcontractor">Subcontractor (1099)</option>
          </select>
          <input
            type="number"
            step="0.01"
            placeholder="Base Hourly Rate ($)"
            value={newWorker.base_hourly_rate}
            onChange={(e) => setNewWorker({ ...newWorker, base_hourly_rate: e.target.value })}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
          <div className="sm:col-span-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
            >
              Save Worker
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Worker</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">CRM Link</th>
                <th className="px-4 py-3 text-right">Base Rate</th>
                <th className="px-4 py-3 text-right">PTO / Profit</th>
                <th className="px-4 py-3 text-center">401k / Health</th>
                <th className="px-4 py-3 text-right">Total Fringe Credit</th>
                <th className="px-4 py-3 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Loading employees...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No HR workers found. Click &ldquo;Sync from CRM Employees &amp; Installers&rdquo; or import CSV.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{emp.full_name}</div>
                      {emp.tsheets_user_id && (
                        <div className="text-[11px] font-mono text-slate-400">
                          TSheets #{emp.tsheets_user_id}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs capitalize">
                      {String(emp.worker_type || 'in_house').replace('_', '-')}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {emp.crm_user_profile ? (
                        <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold">
                          CRM User ({emp.crm_user_profile.primary_role})
                        </span>
                      ) : emp.crm_installer ? (
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-semibold">
                          Installer ({emp.crm_installer.company_name})
                        </span>
                      ) : (
                        <span className="text-slate-400">Unlinked</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">
                      ${Number(emp.current_rate?.base_hourly_rate || 0).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-slate-600">
                      ${Number(emp.current_rate?.pto_rate || 0).toFixed(2)} / $
                      {Number(emp.current_rate?.profit_sharing_rate || 0).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-center text-xs">
                      <span
                        className={`px-1.5 py-0.5 rounded mr-1 ${
                          emp.fringe_benefits?.has_401k
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        401k
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded ${
                          emp.fringe_benefits?.has_health_insurance
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        Health
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700">
                      ${Number(emp.total_allowable_fringe_credit || 0).toFixed(2)}/hr
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(emp)}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Edit Rates
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedEmp && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={saveEdit}
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                Edit Rates &amp; CRM Link &mdash; {selectedEmp.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedEmp(null)}
                className="text-slate-400 hover:text-slate-700 font-bold"
              >
                &times;
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Base Rate ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editRates.base_hourly_rate}
                  onChange={(e) => setEditRates({ ...editRates, base_hourly_rate: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">PTO Rate ($)</label>
                <input
                  type="number"
                  step="0.0001"
                  value={editRates.pto_rate}
                  onChange={(e) => setEditRates({ ...editRates, pto_rate: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Profit Sharing ($)
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={editRates.profit_sharing_rate}
                  onChange={(e) =>
                    setEditRates({ ...editRates, profit_sharing_rate: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  401(k) Rate ($)
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={editRates.four_zero_one_k_rate}
                  onChange={(e) =>
                    setEditRates({ ...editRates, four_zero_one_k_rate: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Health Ins Rate ($)
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={editRates.health_insurance_rate}
                  onChange={(e) =>
                    setEditRates({ ...editRates, health_insurance_rate: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  TSheets User ID
                </label>
                <input
                  value={editRates.tsheets_user_id}
                  onChange={(e) => setEditRates({ ...editRates, tsheets_user_id: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5"
                />
              </div>
            </div>

            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editRates.has_401k}
                  onChange={(e) => setEditRates({ ...editRates, has_401k: e.target.checked })}
                />
                Enrolled in 401(k)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editRates.has_health_insurance}
                  onChange={(e) =>
                    setEditRates({ ...editRates, has_health_insurance: e.target.checked })
                  }
                />
                Enrolled in Health Ins
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Linked CRM User
                </label>
                <select
                  value={editRates.user_profile_id}
                  onChange={(e) => setEditRates({ ...editRates, user_profile_id: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                >
                  <option value="">None</option>
                  {crmUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.primary_role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Linked CRM Installer
                </label>
                <select
                  value={editRates.installer_id}
                  onChange={(e) => setEditRates({ ...editRates, installer_id: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                >
                  <option value="">None</option>
                  {crmInstallers.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.company_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedEmp(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                {saving ? 'Saving...' : 'Save Append-Only Rate'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
