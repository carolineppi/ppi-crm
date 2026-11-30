'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

interface DashboardStats {
  schedule: any;
  pendingInvoices: number;
  cpJobsCount: number;
  activeJobsCount: number;
  workersCount: number;
  rounds: any[];
}

export default function JaciDashboardView() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({
    schedule: null,
    pendingInvoices: 0,
    cpJobsCount: 0,
    activeJobsCount: 0,
    workersCount: 0,
    rounds: [],
  });

  useEffect(() => {
    async function load() {
      try {
        const [schedRes, invRes, jobsRes, empRes, roundsRes] = await Promise.all([
          fetch('/api/hr/schedule'),
          fetch('/api/hr/invoices?status=pending'),
          fetch('/api/hr/jobs?certifiedOnly=true'),
          fetch('/api/hr/employees'),
          fetch('/api/hr/rounds'),
        ]);
        const [schedData, invData, jobsData, empData, roundsData] = await Promise.all([
          schedRes.json(),
          invRes.json(),
          jobsRes.json(),
          empRes.json(),
          roundsRes.json(),
        ]);

        setStats({
          schedule: schedData.schedule || null,
          pendingInvoices: (invData.invoices || []).length,
          cpJobsCount: (jobsData.jobs || []).length,
          activeJobsCount: (jobsData.jobs || []).filter((j: any) => !j.is_historical_import).length,
          workersCount: (empData.employees || []).length,
          rounds: roundsData.rounds || [],
        });
      } catch (err) {
        console.error('Failed to load HR overview:', err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const latestRound = stats.rounds[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl p-6 shadow-md">
        <div>
          <p className="text-xs uppercase tracking-wider text-emerald-300 font-semibold">
            Partition Plus CRM &bull; HR &amp; Certified Payroll Command Center
          </p>
          <h1 className="text-2xl font-bold mt-1">Welcome back, HR &amp; Payroll</h1>
          <p className="text-sm text-slate-300 mt-1">
            Connected to live CRM Jobs (Estimator &rarr; PM &rarr; HR), Employees, and Installers.
          </p>
        </div>
        {stats.schedule && (
          <div className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-xl px-4 py-3 text-right shrink-0">
            <div className="text-xs text-slate-300">Next Payroll Due</div>
            <div className="text-lg font-bold text-white">
              {stats.schedule.dueDateDisplay}
            </div>
            <div className="text-xs text-emerald-300 font-medium">
              {stats.schedule.daysRemaining} days remaining &bull; {stats.schedule.periodStartDisplay} &ndash;{' '}
              {stats.schedule.periodEndDisplay}
            </div>
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/hr/invoices"
          className="bg-white border border-slate-200 rounded-xl p-5 hover:border-amber-400 transition-colors shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Pending Sub Invoices
            </span>
            <i className="fa-solid fa-file-invoice-dollar text-amber-500 text-lg" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-2">
            {loading ? '...' : stats.pendingInvoices}
          </div>
          <p className="text-xs text-slate-500 mt-1">Awaiting review &amp; approval</p>
        </Link>

        <Link
          href="/hr/certified-payroll"
          className="bg-white border border-slate-200 rounded-xl p-5 hover:border-emerald-400 transition-colors shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Certified Payroll Jobs
            </span>
            <i className="fa-solid fa-file-contract text-emerald-600 text-lg" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-2">
            {loading ? '...' : stats.cpJobsCount}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {stats.activeJobsCount} active CRM &bull; WH-347 / PA / VA
          </p>
        </Link>

        <Link
          href="/hr/employees"
          className="bg-white border border-slate-200 rounded-xl p-5 hover:border-blue-400 transition-colors shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Payroll Workers
            </span>
            <i className="fa-solid fa-users text-blue-600 text-lg" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-2">
            {loading ? '...' : stats.workersCount}
          </div>
          <p className="text-xs text-slate-500 mt-1">Linked to CRM profiles &amp; installers</p>
        </Link>

        <Link
          href="/hr/rounds"
          className="bg-white border border-slate-200 rounded-xl p-5 hover:border-indigo-400 transition-colors shadow-sm"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Saved Payroll Rounds
            </span>
            <i className="fa-solid fa-layer-group text-indigo-600 text-lg" />
          </div>
          <div className="text-3xl font-bold text-slate-900 mt-2">
            {loading ? '...' : stats.rounds.length}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {latestRound ? `Latest: ${latestRound.round_name}` : 'No rounds saved yet'}
          </p>
        </Link>
      </div>

      {/* Quick Workflows */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-clock text-blue-600" />
              1. TSheets &amp; Payroll Run
            </h2>
            <p className="text-sm text-slate-600 mt-1.5">
              Upload TSheets PDF/text or sync live hours, match prevailing wage schedules, deduct allowable fringe credits, and export ConnectPay CSV.
            </p>
          </div>
          <Link
            href="/hr/tsheets"
            className="mt-4 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
          >
            Open TSheets Sync &amp; Calculator
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-file-invoice-dollar text-amber-600" />
              2. Subcontractor Invoices &amp; OCR
            </h2>
            <p className="text-sm text-slate-600 mt-1.5">
              Scan delivery notes and subcontractor invoices using Jaci&apos;s local RapidOCR companion, review piece-rate vs CP splits, and approve.
            </p>
          </div>
          <Link
            href="/hr/invoices"
            className="mt-4 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700"
          >
            Review Invoices
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-file-contract text-emerald-600" />
              3. Certified Payroll &amp; Contracts
            </h2>
            <p className="text-sm text-slate-600 mt-1.5">
              Scan GC contracts locally with RapidOCR to extract prevailing wage rates, and generate WH-347, PA LLC-25, VA DOLI, or Portal CSVs.
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <Link
              href="/hr/certified-payroll"
              className="flex-1 inline-flex items-center justify-center px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              CP Hub
            </Link>
            <Link
              href="/hr/contracts"
              className="flex-1 inline-flex items-center justify-center px-3 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900"
            >
              Scan Contract
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
