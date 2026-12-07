'use client';

import React from 'react';
import { AppUser, AppToolId } from '@/lib/hr/auth';
import { MasterJob } from '@/app/hr/page';

interface DashboardViewProps {
  currentUser: AppUser;
  canAccessTool: (toolId: AppToolId) => boolean;
  setActiveTool: (tool: any) => void;
  masterJobs: MasterJob[];
  auditRecords: any[];
  onOpenAuditVault: () => void;
  onOpenEmployeePayroll: () => void;
  onJobSelectedForPayment?: (job: MasterJob) => void;
}

export default function DashboardView({
  currentUser,
  canAccessTool,
  setActiveTool,
  masterJobs,
  auditRecords,
  onOpenAuditVault,
  onOpenEmployeePayroll,
  onJobSelectedForPayment,
}: DashboardViewProps) {
  const hour = new Date().getHours();
  const timeOfDayGreeting =
    hour < 12
      ? 'Good morning'
      : hour < 17
      ? 'Good afternoon'
      : 'Good evening';

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-slate-900 text-white p-6 sm:p-10 font-sans">
      <div className="max-w-6xl mx-auto w-full space-y-8 my-auto">
        {/* Hero / Welcome with Local Timezone Greeting */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-900/60 border border-blue-700/80 text-blue-200 text-xs font-bold">
            <span>âš¡ Commercial Flooring &amp; Acoustic Systems</span>
            <span>&bull;</span>
            <span>Operations &amp; Compliance Hub</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white flex items-center justify-center gap-3">
            <span>{timeOfDayGreeting}, {currentUser.name}!</span>
            <span className="text-2xl">{currentUser.avatarIcon}</span>
          </h2>
          <p className="text-sm text-slate-400 max-w-2xl mx-auto">
            Logged in as <strong className="text-white">{currentUser.roleTitle}</strong>. Select a tool below to process contractor invoices, run certified payroll prevailing wage calculations, or inspect archived payroll rounds.
          </p>
        </div>

        {/* Main Tool Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Card 1: Invoice Processing & Job Matching */}
          {canAccessTool('invoices') && (
            <div
              onClick={() => setActiveTool('invoices')}
              className="group bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-blue-500 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600/10 rounded-full blur-2xl group-hover:bg-blue-600/20 transition"></div>
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div className="w-12 h-12 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                    ðŸ“‘
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-blue-950 text-blue-300 border border-blue-800 text-xs font-bold">
                    Interactive OCR
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-blue-400 transition">
                  Invoice Processing &amp; Job Matcher
                </h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  Upload PDF or image invoices to auto-detect job numbers (YY-####AA), verify bounding boxes, resolve handwritten notes, and link to project records.
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-blue-400 group-hover:text-blue-300">
                <span>Launch Invoice Review &rarr;</span>
                <span className="text-slate-500 font-normal font-mono text-[11px]">Step 1 &amp; Step 2 Workflow</span>
              </div>
            </div>
          )}

          {/* Card 2: Contract & Project Intake Assistant */}
          {canAccessTool('contract_intake') && (
            <div
              onClick={() => setActiveTool('contract_intake')}
              className="group bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-emerald-500 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-600/10 rounded-full blur-2xl group-hover:bg-emerald-600/20 transition"></div>
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div className="w-12 h-12 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                    ðŸ“‹
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700/60 text-xs font-bold">
                    AI Prevailing Wage Scanner
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-emerald-400 transition">
                  Contract &amp; Project Intake Assistant
                </h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  Upload customer subcontracts, prime awards, or Notices to Proceed (NTP). Automatically scans for Davis-Bacon clauses, DOL Wage Determinations, and flags Certified Payroll before project start.
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-emerald-400 group-hover:text-emerald-300">
                <span>Open Contract Scanner &rarr;</span>
                <span className="text-slate-500 font-normal font-mono text-[11px]">Push Directly to Supabase</span>
              </div>
            </div>
          )}

          {/* Card 3: TSheets Timecard Sync & ConnectPay Batch */}
          {canAccessTool('tsheets_sync') && (
            <div
              onClick={() => setActiveTool('tsheets_sync')}
              className="group bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-emerald-500 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-600/10 rounded-full blur-2xl group-hover:bg-emerald-600/20 transition"></div>
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div className="w-12 h-12 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                    â±ï¸
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 text-xs font-mono font-bold">
                    ConnectPay Bridge
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-emerald-400 transition">
                  TSheets &bull; Timecard Sync &amp; ConnectPay Batch
                </h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  Upload TSheets PDF or text timecard exports. Automatically extracts employee rosters, maps shifts, identifies Certified Payroll jobs (CP -), splits regular vs overtime hours, and exports direct ConnectPay batch import CSVs.
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-emerald-400 group-hover:text-emerald-300">
                <span>Open TSheets Sync &rarr;</span>
                <span className="text-slate-500 font-normal font-mono text-[11px]">Instant CSV Batch</span>
              </div>
            </div>
          )}

          {/* Card 3B: Saved Payroll Rounds Archive */}
          {canAccessTool('saved_rounds') && (
            <div
              onClick={() => setActiveTool('saved_rounds')}
              className="group bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-amber-500 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-600/10 rounded-full blur-2xl group-hover:bg-amber-600/20 transition"></div>
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div className="w-12 h-12 rounded-xl bg-amber-600/20 border border-amber-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                    ðŸ“
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-amber-950 text-amber-300 border border-amber-800 text-xs font-mono font-bold">
                    Multi-Year Audit
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-amber-400 transition">
                  Saved Payroll Rounds &amp; Batches Archive
                </h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  Consult historical finalized payroll cycles. Inspect individual employee and subcontractor gross hours, drive time, net CP hours, piece-rate balances, and storage box indices (Box 179, Box 194).
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-amber-400 group-hover:text-amber-300">
                <span>Consult Historical Rounds &rarr;</span>
                <span className="text-slate-500 font-normal font-mono text-[11px]">Inspect &amp; Export</span>
              </div>
            </div>
          )}

          {/* Card 4: Compliance Audit Vault */}
          {canAccessTool('audit_vault') && (
            <div
              onClick={onOpenAuditVault}
              className="group bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-indigo-500 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-600/10 rounded-full blur-2xl group-hover:bg-indigo-600/20 transition"></div>
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div className="w-12 h-12 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                    ðŸ—„ï¸
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800 text-xs font-mono font-bold">
                    {auditRecords.length} Saved Records
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-indigo-400 transition">
                  Compliance Audit Vault &amp; WH-347 Archive
                </h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  Permanent audit history satisfying Federal 3-Year &amp; State Certified Payroll record retention laws. Cross-reference worker payment checks, rate schedules, and physical closeout boxes (Box 179, Box 194).
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-indigo-400 group-hover:text-indigo-300">
                <span>View Historical Audit Records &rarr;</span>
                <span className="text-slate-500 font-normal font-mono text-[11px]">Searchable Ledger</span>
              </div>
            </div>
          )}

          {/* Card 5: Master Job Directory */}
          {canAccessTool('master_directory') && (
            <div
              onClick={() => setActiveTool('master_directory')}
              className="group bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-amber-500 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-600/10 rounded-full blur-2xl group-hover:bg-amber-600/20 transition"></div>
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div className="w-12 h-12 rounded-xl bg-amber-600/20 border border-amber-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                    ðŸ¢
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-amber-950 text-amber-300 border border-amber-800 text-xs font-mono font-bold">
                    {masterJobs.length.toLocaleString()} Total Jobs
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-amber-400 transition">
                  Master Jobs &amp; Wage Schedules Directory
                </h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  Explore all company commercial jobs, filter by Certified vs Standard payroll status, verify project site addresses, and launch quick payment calculations directly from the job list.
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-amber-400 group-hover:text-amber-300">
                <span>Browse Jobs Directory &rarr;</span>
                <span className="text-slate-500 font-normal font-mono text-[11px]">Instant Search</span>
              </div>
            </div>
          )}

          {/* Card 6: Normalized Employee Payroll Dashboard */}
          {canAccessTool('employee_payroll') && (
            <div
              onClick={onOpenEmployeePayroll}
              className="group bg-slate-800/80 hover:bg-slate-800 border border-slate-700 hover:border-blue-500 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-blue-600/10 rounded-full blur-2xl group-hover:bg-blue-600/20 transition"></div>
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div className="w-12 h-12 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                    ðŸ‘¥
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-blue-950 text-blue-300 border border-blue-800 text-xs font-mono font-bold">
                    Normalized Schema
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-blue-400 transition">
                  Employee Payroll &amp; Benefits Ledger
                </h3>
                <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                  View joined relational records across employees, payroll_rates, and fringe_benefits. Monitor hourly base rates, 401(k) enrollments, and health insurance coverage.
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-700/60 flex items-center justify-between text-xs font-bold text-blue-400 group-hover:text-blue-300">
                <span>Open Payroll Dashboard &rarr;</span>
                <span className="text-slate-500 font-normal font-mono text-[11px]">Server + Client Join</span>
              </div>
            </div>
          )}

          {/* Card 7: HR Settings & Supabase Database Hub */}
          {canAccessTool('settings') && (
            <div
              onClick={() => setActiveTool('settings')}
              className="group bg-gradient-to-r from-purple-950/40 via-slate-800 to-indigo-950/40 hover:from-purple-950/60 hover:to-indigo-950/60 border border-purple-800/60 hover:border-purple-500 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-32 h-32 bg-purple-600/10 rounded-full blur-3xl group-hover:bg-purple-600/20 transition"></div>
              <div>
                <div className="flex justify-between items-start mb-4">
                  <div className="w-12 h-12 rounded-xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                    âš™ï¸
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-purple-950 text-purple-300 border border-purple-800 text-xs font-mono font-bold">
                    HR &amp; Database Admin
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition">
                  HR &amp; Database Settings Manager
                </h3>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  Full CRUD administrator hub for HR. Add, update, and manage employees and subcontractors (W2 vs 1099), master jobs, certified payroll designations, and labor trades.
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-purple-800/50 flex items-center justify-between text-xs font-bold text-purple-400 group-hover:text-purple-300">
                <span>Open Database &amp; HR Settings &rarr;</span>
                <span className="text-slate-400 font-normal font-mono text-[11px]">Database Overview</span>
              </div>
            </div>
          )}

          {/* Card 8: Quick Prevailing Wage & Certified Payroll Calculator */}
          <div
            onClick={() => {
              if (onJobSelectedForPayment && masterJobs.length > 0) {
                const defaultJob = masterJobs.find((j) => j.is_certified) || masterJobs[0];
                onJobSelectedForPayment(defaultJob);
              } else {
                setActiveTool('master_directory');
              }
            }}
            className="group bg-gradient-to-r from-emerald-950/40 via-slate-800 to-teal-950/40 hover:from-emerald-950/60 hover:to-teal-950/60 border border-emerald-700/60 hover:border-emerald-400 rounded-2xl p-7 transition shadow-lg hover:shadow-2xl cursor-pointer flex flex-col justify-between relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl group-hover:bg-emerald-500/20 transition"></div>
            <div>
              <div className="flex justify-between items-start mb-4">
                <div className="w-12 h-12 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-2xl group-hover:scale-110 transition">
                  ðŸ§®
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700 text-xs font-mono font-bold">
                  Authoritative Engine
                </span>
              </div>
              <h3 className="text-lg font-bold text-white group-hover:text-emerald-300 transition">
                Prevailing Wage &amp; Certified Payroll Calculator
              </h3>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                Launch interactive wage calculation for any job. Select workers, trades, input regular vs overtime hours, apply allowable fringe benefit credits, and record audit trail overrides directly to Supabase.
              </p>
            </div>
            <div className="pt-5 mt-5 border-t border-emerald-800/50 flex items-center justify-between text-xs font-bold text-emerald-400 group-hover:text-emerald-300">
              <span>Launch Calculation Workspace &rarr;</span>
              <span className="text-slate-400 font-normal font-mono text-[11px]">DBRA Calculations</span>
            </div>
          </div>
        </div>

        {/* Quick Stats Bar */}
        <div className="bg-slate-800/50 border border-slate-700/60 rounded-xl p-4 flex flex-wrap items-center justify-around gap-4 text-xs font-mono text-slate-400">
          <div>
            <span>Master Jobs: </span>
            <strong className="text-white font-bold">{masterJobs.length}</strong>
          </div>
          <div className="text-slate-600">&bull;</div>
          <div>
            <span>Certified Prevailing Wage: </span>
            <strong className="text-emerald-400 font-bold">
              {masterJobs.filter((j) => j.is_certified).length}
            </strong>
          </div>
          <div className="text-slate-600">&bull;</div>
          <div>
            <span>Standard Commercial: </span>
            <strong className="text-slate-200 font-bold">
              {masterJobs.filter((j) => !j.is_certified).length}
            </strong>
          </div>
          <div className="text-slate-600">&bull;</div>
          <div>
            <span>Audit Timesheet Records: </span>
            <strong className="text-indigo-400 font-bold">{auditRecords.length}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
