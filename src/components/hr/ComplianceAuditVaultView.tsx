'use client';

import React, { useEffect, useState } from 'react';

export default function ComplianceAuditVaultView() {
  const [events, setEvents] = useState<any[]>([]);
  const [cpReports, setCpReports] = useState<any[]>([]);
  const [empLogs, setEmpLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    fetch('/api/hr/audit')
      .then((r) => r.json())
      .then((d) => {
        setEvents(d.events || []);
        setCpReports(d.cp_reports || []);
        setEmpLogs(d.employee_audit_logs || []);
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleExportZip() {
    setExporting(true);
    try {
      const res = await fetch('/api/hr/audit/export-package', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PartitionPlus_Compliance_Audit_${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Compliance Audit Vault</h1>
          <p className="text-sm text-slate-600">
            Immutable audit trail of payroll rounds, employee rate changes, and generated CP reports.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportZip}
          disabled={exporting}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
        >
          <i className="fa-solid fa-file-zipper mr-1.5" />
          {exporting ? 'Building ZIP...' : 'Export Audit Package (.zip)'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-600">
            Generated Certified Payroll Reports ({cpReports.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-slate-500 text-sm">Loading...</div>
            ) : cpReports.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm">No CP reports logged yet.</div>
            ) : (
              cpReports.map((r) => (
                <div key={r.id} className="px-4 py-3 text-sm">
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>
                      {r.job_number} &bull; {r.report_type} #{r.payroll_number}
                    </span>
                    <span className="text-emerald-700">
                      ${Number(r.total_gross_pay || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Period End: {r.period_end} &bull; {r.total_workers} workers &bull; By {r.generated_by}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-600">
            Immutable Events &amp; Rate Changes ({events.length + empLogs.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-slate-500 text-sm">Loading...</div>
            ) : events.length === 0 && empLogs.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm">No audit events recorded yet.</div>
            ) : (
              <>
                {events.map((ev) => (
                  <div key={ev.id} className="px-4 py-3 text-xs">
                    <div className="font-semibold text-slate-900">
                      [{ev.event_category}] {ev.action_type}
                    </div>
                    <div className="text-slate-500">
                      Actor: {ev.actor_email} &bull; {new Date(ev.created_at).toLocaleString()}
                    </div>
                  </div>
                ))}
                {empLogs.map((l) => (
                  <div key={l.id} className="px-4 py-3 text-xs">
                    <div className="font-semibold text-slate-900">
                      [employee_{l.change_category}] {l.field_name}
                    </div>
                    <div className="text-slate-500">
                      By {l.changed_by} &bull; {new Date(l.changed_at).toLocaleString()}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
