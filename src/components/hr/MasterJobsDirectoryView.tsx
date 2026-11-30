'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

export default function MasterJobsDirectoryView() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'cp'>('active');
  const [uploadingCsv, setUploadingCsv] = useState(false);

  async function fetchJobs(q = search, mode = filterMode) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('search', q.trim());
      if (mode === 'active') params.set('activeOnly', 'true');
      if (mode === 'cp') params.set('certifiedOnly', 'true');
      params.set('limit', '300');

      const res = await fetch(`/api/hr/jobs?${params.toString()}`);
      const data = await res.json();
      setJobs(data.jobs || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchJobs();
  }, [filterMode]);

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCsv(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await fetch('/api/hr/jobs/import-wage-rates', { method: 'POST', body: fd });
      await fetchJobs();
    } finally {
      setUploadingCsv(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Master Jobs Directory</h1>
          <p className="text-sm text-slate-600">
            Unified view of active Estimator/PM CRM jobs and historical Partition Plus jobs (6,300+ archive).
          </p>
        </div>

        <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800">
          <i className="fa-solid fa-file-csv" />
          <span>{uploadingCsv ? 'Importing...' : 'Import Wage Rates CSV'}</span>
          <input type="file" accept=".csv" className="hidden" onChange={handleCsvUpload} />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
        <div className="flex items-center gap-2">
          {[
            { key: 'active', label: 'Active CRM Jobs' },
            { key: 'cp', label: 'Certified Payroll Only' },
            { key: 'all', label: 'All (Incl. Archive)' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterMode(tab.key as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                filterMode === tab.key
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchJobs();
          }}
          className="flex gap-2"
        >
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job #, name, county..."
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm w-64"
          />
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            Search
          </button>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Job #</th>
                <th className="px-4 py-3">Project Name</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Estimator / PM</th>
                <th className="px-4 py-3">CP Status</th>
                <th className="px-4 py-3 text-right">CRM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Loading jobs...
                  </td>
                </tr>
              ) : jobs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No matching jobs found.
                  </td>
                </tr>
              ) : (
                jobs.map((j) => (
                  <tr key={j.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">
                      {j.job_number}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{j.job_name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {[j.county, j.state, j.zip_code].filter(Boolean).join(', ') || j.address || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {j.estimator_name || j.project_manager ? (
                        <>
                          <div>Est: {j.estimator_name || '—'}</div>
                          <div>PM: {j.project_manager || '—'}</div>
                        </>
                      ) : (
                        <span className="text-slate-400">
                          {j.is_historical_import ? 'Historical Import' : 'Unassigned'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {j.is_certified ? (
                        <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                          Certified
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                          Standard
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/jobs/${j.id}`}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Open Job &rarr;
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
