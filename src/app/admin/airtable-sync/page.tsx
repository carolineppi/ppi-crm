'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  RefreshCw,
  Play,
  CheckCircle2,
  AlertTriangle,
  Database,
  Clock,
  Loader2,
} from 'lucide-react';

interface SyncStat {
  table: string;
  baseId: string;
  fetched: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export default function AirtableSyncAdminPage() {
  const [hasToken, setHasToken] = useState<boolean>(false);
  const [bases, setBases] = useState<Array<{ key: string; label: string; baseId: string }>>([]);
  const [availableTables, setAvailableTables] = useState<string[]>([]);
  const [selectedTables, setSelectedTables] = useState<string[]>([]);
  const [runs, setRuns] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [mode, setMode] = useState<'dry_run' | 'incremental' | 'full'>('dry_run');
  const [sinceHours, setSinceHours] = useState<number>(36);
  const [isRunning, setIsRunning] = useState(false);
  const [lastResult, setLastResult] = useState<{
    status: string;
    mode: string;
    tables: SyncStat[];
    totalInserted: number;
    totalUpdated: number;
    totalSkipped: number;
    error?: string;
  } | null>(null);

  const loadStatus = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/airtable-sync');
      const data = await res.json();
      if (res.ok) {
        setHasToken(Boolean(data.hasToken));
        setBases(Array.isArray(data.bases) ? data.bases : []);
        setAvailableTables(Array.isArray(data.availableTables) ? data.availableTables : []);
        setRuns(Array.isArray(data.runs) ? data.runs : []);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const toggleTable = (tbl: string) => {
    setSelectedTables((prev) =>
      prev.includes(tbl) ? prev.filter((t) => t !== tbl) : [...prev, tbl]
    );
  };

  const handleRunSync = async () => {
    setIsRunning(true);
    setLastResult(null);
    try {
      const res = await fetch('/api/admin/airtable-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          sinceHours,
          tables: selectedTables.length > 0 ? selectedTables : undefined,
        }),
      });
      const data = await res.json();
      setLastResult(data);
      await loadStatus();
    } catch (err: any) {
      setLastResult({
        status: 'failed',
        mode,
        tables: [],
        totalInserted: 0,
        totalUpdated: 0,
        totalSkipped: 0,
        error: err instanceof Error ? err.message : 'Sync request failed',
      });
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-800 p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 rounded-2xl px-5 py-4 text-white shadow-lg border border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              href="/resources"
              className="inline-flex items-center gap-1 text-xs font-bold text-blue-200 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Internal Resources
            </Link>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <Database className="w-6 h-6 text-blue-300" />
              <span>Airtable API Sync &amp; Daily Backup</span>
            </h1>
            <p className="text-xs text-slate-300">
              Run a dry-run preview, full historical backfill, or incremental sync (also scheduled daily via Vercel Cron).
            </p>
          </div>
          <button
            type="button"
            onClick={loadStatus}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Connection Banner */}
        {!isLoading && !hasToken && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-1.5 text-sm">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Airtable Personal Access Token Not Configured</span>
            </div>
            <p>
              Add <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">AIRTABLE_API_KEY</code> (with{' '}
              <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">data.records:read</code> and{' '}
              <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">schema.bases:read</code> scopes) to your{' '}
              <code className="px-1 py-0.5 rounded bg-amber-100 font-mono">.env.local</code> and Vercel Environment Variables, then redeploy or restart.
            </p>
          </div>
        )}

        {/* Controls Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                Sync Mode
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                <option value="dry_run">Dry Run (Preview Counts Only)</option>
                <option value="incremental">Incremental (Recently Modified)</option>
                <option value="full">Full Historical Backfill</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                Lookback Window (Incremental)
              </label>
              <input
                type="number"
                min={1}
                max={720}
                disabled={mode !== 'incremental'}
                value={sinceHours}
                onChange={(e) => setSinceHours(Number(e.target.value) || 36)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100"
              />
            </div>

            <div className="flex items-end">
              <button
                type="button"
                disabled={isRunning || !hasToken}
                onClick={handleRunSync}
                className="w-full px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isRunning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Running Sync...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    <span>Run Airtable Sync</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Table Filter Pills */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase text-slate-500">
                Tables ({selectedTables.length === 0 ? 'All in Dependency Order' : `${selectedTables.length} Selected`})
              </span>
              {selectedTables.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedTables([])}
                  className="text-blue-600 hover:underline font-semibold cursor-pointer"
                >
                  Reset to All
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {availableTables.map((tbl) => {
                const active = selectedTables.includes(tbl);
                return (
                  <button
                    key={tbl}
                    type="button"
                    onClick={() => toggleTable(tbl)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tbl}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Configured Bases */}
          <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
            {bases.map((b) => (
              <div key={b.key} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-bold text-slate-800">{b.label}</div>
                <div className="font-mono text-slate-500">{b.baseId}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Last Result */}
        {lastResult && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                {lastResult.status === 'completed' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                )}
                <span>
                  Sync {lastResult.status} ({lastResult.mode})
                </span>
              </div>
              <div className="font-mono text-slate-600">
                +{lastResult.totalInserted} inserted · {lastResult.totalUpdated} updated ·{' '}
                {lastResult.totalSkipped} skipped
              </div>
            </div>
            {lastResult.error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                {lastResult.error}
              </div>
            )}
            {lastResult.tables.length > 0 && (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Table</th>
                      <th className="py-2 px-3 text-right">Fetched</th>
                      <th className="py-2 px-3 text-right">Inserted</th>
                      <th className="py-2 px-3 text-right">Updated</th>
                      <th className="py-2 px-3 text-right">Skipped</th>
                      <th className="py-2 px-3">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lastResult.tables.map((t) => (
                      <tr key={t.table}>
                        <td className="py-2 px-3 font-semibold">{t.table}</td>
                        <td className="py-2 px-3 text-right font-mono">{t.fetched}</td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-700">{t.inserted}</td>
                        <td className="py-2 px-3 text-right font-mono text-blue-700">{t.updated}</td>
                        <td className="py-2 px-3 text-right font-mono text-slate-500">{t.skipped}</td>
                        <td className="py-2 px-3 text-rose-700 text-[11px]">
                          {t.errors.length > 0 ? t.errors.slice(0, 2).join('; ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Recent Runs */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3 text-xs">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            <span>Recent Sync Runs (Daily Cron: 06:00 UTC)</span>
          </h2>
          {runs.length === 0 ? (
            <div className="py-6 text-center text-slate-400">No sync runs recorded yet.</div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Started</th>
                    <th className="py-2 px-3">Mode</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Triggered By</th>
                    <th className="py-2 px-3 text-right">Inserted</th>
                    <th className="py-2 px-3 text-right">Updated</th>
                    <th className="py-2 px-3 text-right">Skipped</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {runs.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-mono text-[11px]">
                        {new Date(r.started_at).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 font-semibold">{r.mode}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            r.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : r.status === 'failed'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2 px-3">{r.triggered_by || '—'}</td>
                      <td className="py-2 px-3 text-right font-mono">{r.records_inserted}</td>
                      <td className="py-2 px-3 text-right font-mono">{r.records_updated}</td>
                      <td className="py-2 px-3 text-right font-mono">{r.records_skipped}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
