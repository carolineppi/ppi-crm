'use client';

import React, { useEffect, useState } from 'react';
import { scanContractOcr } from '@/lib/hr/ocrClient';

export default function ContractIntakeView() {
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<any | null>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/hr/jobs?activeOnly=true&limit=300')
      .then((r) => r.json())
      .then((d) => setJobs(d.jobs || []))
      .catch(() => {});
  }, []);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSavedMsg(null);
    setScanning(true);
    try {
      const res = await scanContractOcr(file);
      setScanResult(res);
      if (res.matched_job?.id) {
        setSelectedJobId(res.matched_job.id);
      }
    } catch (err: any) {
      setError(
        err?.message ||
          'Local RapidOCR contract scanner failed. Ensure Jaci’s RapidOCR Python app is running on http://127.0.0.1:8000.'
      );
    } finally {
      setScanning(false);
    }
  }

  async function applyToJob() {
    if (!selectedJobId || !scanResult) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/hr/jobs/${selectedJobId}/rates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          compliance_profile: {
            wage_determination_number: scanResult.wage_determination_number || null,
            jurisdiction: scanResult.jurisdiction || 'Federal',
            required_form: scanResult.required_form || 'WH-347',
            reporting_portal: scanResult.reporting_portal || null,
            notes: scanResult.notes || null,
          },
          schedules: (scanResult.wage_rates || []).map((wr: any) => ({
            trade_name: wr.trade || 'Carpenter',
            base_hourly_rate: Number(wr.base_rate || 0),
            fringe_rate: Number(wr.fringe_rate || 0),
          })),
        }),
      });
      if (!res.ok) throw new Error('Failed to save contract compliance profile');
      setSavedMsg('Applied scanned compliance profile & wage rates to the selected CRM job.');
    } catch (err: any) {
      setError(err?.message || 'Error saving scanned contract');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Contract &amp; Prevailing Wage Scanner</h1>
        <p className="text-sm text-slate-600">
          Scan GC contracts locally using RapidOCR (http://127.0.0.1:8000) to extract wage determination numbers, reporting portals, and trade base/fringe rates.
        </p>
      </div>

      <div className="bg-white border-2 border-dashed border-slate-300 rounded-2xl p-8 text-center">
        <i className="fa-solid fa-file-contract text-4xl text-indigo-500 mb-3" />
        <h2 className="text-base font-bold text-slate-900">Upload Contract PDF or Image</h2>
        <p className="text-xs text-slate-500 mt-1 mb-4">
          Requires Jaci&apos;s Local RapidOCR Python Companion running on port 8000 (no cloud Gemini fallback).
        </p>
        <label className="cursor-pointer inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">
          <i className="fa-solid fa-magnifying-glass-chart" />
          <span>{scanning ? 'Scanning Contract via RapidOCR...' : 'Select Contract File'}</span>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            className="hidden"
            onChange={handleFileSelect}
            disabled={scanning}
          />
        </label>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
          {error}
        </div>
      )}
      {savedMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-4 text-sm font-semibold">
          {savedMsg}
        </div>
      )}

      {scanResult && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
          <h3 className="font-bold text-slate-900">Extracted Contract Compliance Data</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="bg-slate-50 p-3 rounded-lg">
              <div className="text-xs text-slate-500">Wage Determination #</div>
              <div className="font-semibold text-slate-900">
                {scanResult.wage_determination_number || 'Not detected'}
              </div>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg">
              <div className="text-xs text-slate-500">Required Form</div>
              <div className="font-semibold text-slate-900">
                {scanResult.required_form || 'WH-347'}
              </div>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg">
              <div className="text-xs text-slate-500">Reporting Portal</div>
              <div className="font-semibold text-slate-900">
                {scanResult.reporting_portal || 'Not detected'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-200">
            <div className="flex-1 min-w-[240px]">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Target CRM Job
              </label>
              <select
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              >
                <option value="">Select a CRM job...</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.job_number} &mdash; {j.job_name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!selectedJobId || saving}
              onClick={applyToJob}
              className="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {saving ? 'Applying...' : 'Apply Rates & Compliance to Job'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
