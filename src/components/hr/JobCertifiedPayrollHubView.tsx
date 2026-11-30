'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import JobCpFormModal from './JobCpFormModal';

export default function JobCertifiedPayrollHubView() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [trades, setTrades] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [wageSchedules, setWageSchedules] = useState<any[]>([]);
  const [compliance, setCompliance] = useState<any>({});
  const [cpModalJobId, setCpModalJobId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');

  async function loadJobs() {
    setLoading(true);
    try {
      const [jobsRes, tradesRes] = await Promise.all([
        fetch('/api/hr/jobs?certifiedOnly=true'),
        fetch('/api/hr/trades'),
      ]);
      const [jobsData, tradesData] = await Promise.all([jobsRes.json(), tradesRes.json()]);
      setJobs(jobsData.jobs || []);
      setTrades(tradesData.trades || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadJobs();
  }, []);

  async function selectJob(job: any) {
    setSelectedJob(job);
    const res = await fetch(`/api/hr/jobs/${job.id}/rates`);
    const data = await res.json();
    setWageSchedules(data.wage_schedules || []);
    setCompliance(
      data.compliance_profile || {
        jurisdiction: 'Federal',
        required_form: 'WH-347',
        reporting_method: 'portal',
        wage_determination_number: '',
      }
    );
  }

  async function saveRatesAndCompliance(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJob) return;
    setSaving(true);
    try {
      await fetch(`/api/hr/jobs/${selectedJob.id}/rates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          compliance_profile: compliance,
          schedules: wageSchedules.map((s) => ({
            trade_id: s.trade_id,
            base_hourly_rate: Number(s.base_hourly_rate || 0),
            fringe_rate: Number(s.fringe_rate || 0),
          })),
        }),
      });
      await selectJob(selectedJob);
    } finally {
      setSaving(false);
    }
  }

  function addTradeRow(tradeId: string) {
    if (!tradeId || wageSchedules.some((s) => s.trade_id === tradeId)) return;
    const tr = trades.find((t) => t.id === tradeId);
    setWageSchedules((prev) => [
      ...prev,
      {
        trade_id: tradeId,
        hr_trades: tr,
        base_hourly_rate: 0,
        fringe_rate: 0,
      },
    ]);
  }

  const filtered = jobs.filter((j) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(j.job_number || '').toLowerCase().includes(q) ||
      String(j.job_name || '').toLowerCase().includes(q) ||
      String(j.county || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Certified Payroll Hub</h1>
          <p className="text-sm text-slate-600">
            Manage prevailing wage schedules, compliance profiles, and generate WH-347 / PA LLC-25 / VA DOLI forms.
          </p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search CP jobs by # or name..."
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-64 bg-white"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Job List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-600">
            Certified Payroll Jobs ({filtered.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[650px] overflow-y-auto">
            {loading ? (
              <div className="p-6 text-center text-slate-500 text-sm">Loading CP jobs...</div>
            ) : filtered.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm">No certified jobs found.</div>
            ) : (
              filtered.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => selectJob(j)}
                  className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                    selectedJob?.id === j.id ? 'bg-emerald-50 border-l-4 border-emerald-600' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-sm text-slate-900">
                      {j.job_number}
                    </span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                        j.is_historical_import
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {j.is_historical_import ? 'Archive' : 'Active CRM'}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-800 truncate mt-0.5">
                    {j.job_name}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-2">
                    {j.county && <span>{j.county}, {j.state}</span>}
                    {j.project_manager && <span>&bull; PM: {j.project_manager}</span>}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-sm p-6">
          {!selectedJob ? (
            <div className="py-20 text-center text-slate-400 text-sm">
              Select a Certified Payroll job on the left to inspect or edit wage schedules and generate CP forms.
            </div>
          ) : (
            <form onSubmit={saveRatesAndCompliance} className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-lg text-slate-900">
                      {selectedJob.job_number}
                    </span>
                    <Link
                      href={`/jobs/${selectedJob.id}`}
                      className="text-xs text-blue-600 hover:underline font-semibold"
                    >
                      Open CRM Job &rarr;
                    </Link>
                  </div>
                  <h2 className="text-base font-semibold text-slate-800">{selectedJob.job_name}</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedJob.address || 'No address'} &bull; Estimator:{' '}
                    {selectedJob.estimator_name || 'N/A'} &bull; PM:{' '}
                    {selectedJob.project_manager || 'N/A'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setCpModalJobId(selectedJob.id)}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 shadow-sm"
                >
                  <i className="fa-solid fa-file-pdf mr-1.5" />
                  Generate WH-347 / CP Form
                </button>
              </div>

              {/* Compliance Profile */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Wage Determination #
                  </label>
                  <input
                    value={compliance.wage_determination_number || ''}
                    onChange={(e) =>
                      setCompliance({ ...compliance, wage_determination_number: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    placeholder="e.g. MD20260001"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Required Form
                  </label>
                  <select
                    value={compliance.required_form || 'WH-347'}
                    onChange={(e) =>
                      setCompliance({ ...compliance, required_form: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="WH-347">Federal WH-347</option>
                    <option value="PA_LLC_25">PA LLC-25</option>
                    <option value="VA_DOLI">VA DOLI</option>
                    <option value="PORTAL_CSV">LCPtracker / eMars Portal CSV</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Jurisdiction
                  </label>
                  <input
                    value={compliance.jurisdiction || ''}
                    onChange={(e) =>
                      setCompliance({ ...compliance, jurisdiction: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Reporting Portal
                  </label>
                  <input
                    value={compliance.reporting_portal || ''}
                    onChange={(e) =>
                      setCompliance({ ...compliance, reporting_portal: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    placeholder="e.g. LCPtracker, eMars, Email"
                  />
                </div>
              </div>

              {/* Wage Schedules */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-800">Prevailing Wage Schedules</h3>
                  <select
                    onChange={(e) => {
                      addTradeRow(e.target.value);
                      e.target.value = '';
                    }}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                    defaultValue=""
                  >
                    <option value="" disabled>
                      + Add Trade Rate
                    </option>
                    {trades.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                {wageSchedules.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No trade wage rates configured for this job yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {wageSchedules.map((ws, idx) => (
                      <div
                        key={ws.trade_id || idx}
                        className="grid grid-cols-12 gap-3 items-center bg-slate-50 p-3 rounded-lg border border-slate-200"
                      >
                        <div className="col-span-4 text-sm font-semibold text-slate-800">
                          {ws.hr_trades?.name || 'Trade'}
                        </div>
                        <div className="col-span-4">
                          <label className="block text-[10px] uppercase text-slate-500">
                            Base Rate ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={ws.base_hourly_rate}
                            onChange={(e) => {
                              const next = [...wageSchedules];
                              next[idx] = { ...next[idx], base_hourly_rate: e.target.value };
                              setWageSchedules(next);
                            }}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-sm bg-white"
                          />
                        </div>
                        <div className="col-span-4">
                          <label className="block text-[10px] uppercase text-slate-500">
                            Fringe Rate ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={ws.fringe_rate}
                            onChange={(e) => {
                              const next = [...wageSchedules];
                              next[idx] = { ...next[idx], fringe_rate: e.target.value };
                              setWageSchedules(next);
                            }}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-sm bg-white"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                >
                  {saving ? 'Saving...' : 'Save Compliance & Wage Rates'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {cpModalJobId && (
        <JobCpFormModal
          jobId={cpModalJobId}
          onClose={() => setCpModalJobId(null)}
          onSaved={loadJobs}
        />
      )}
    </div>
  );
}
