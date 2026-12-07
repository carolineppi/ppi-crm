'use client';

import React, { useState } from 'react';
import { MasterJob, SessionJobSummary, DocQueueItem } from '@/app/hr/page';

interface InvoiceSessionJobsViewProps {
  queue: DocQueueItem[];
  sessionJobs: SessionJobSummary[];
  certifiedCount: number;
  standardCount: number;
  allDocsApproved: boolean;
  onOpenAuditVault: () => void;
  onBackToMatching: () => void;
  onJobSelectedForPayment: (job: MasterJob) => void;
}

export default function InvoiceSessionJobsView({
  queue,
  sessionJobs,
  certifiedCount,
  standardCount,
  allDocsApproved,
  onOpenAuditVault,
  onBackToMatching,
  onJobSelectedForPayment,
}: InvoiceSessionJobsViewProps) {
  const [jobFilter, setJobFilter] = useState<'all' | 'certified' | 'standard'>('all');
  const [jobSearchQuery, setJobSearchQuery] = useState<string>('');

  const filteredSessionJobs = sessionJobs.filter((item) => {
    if (jobFilter === 'certified' && !item.job.is_certified) return false;
    if (jobFilter === 'standard' && item.job.is_certified) return false;
    if (jobSearchQuery.trim()) {
      const q = jobSearchQuery.toLowerCase().trim();
      const num = (item.job.job_number || '').toLowerCase();
      const name = (item.job.job_name || '').toLowerCase();
      const addr = (item.job.address || '').toLowerCase();
      return num.includes(q) || name.includes(q) || addr.includes(q);
    }
    return true;
  });

  return (
    <div className="flex-1 flex flex-col overflow-y-auto bg-slate-100 font-sans">
      {/* Top Banner / Actions */}
      <div className="bg-white border-b border-slate-200 px-8 py-5 shadow-sm shrink-0">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                Step 2: Session Jobs &amp; Certified Review
              </span>
              {allDocsApproved ? (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                  <span>âœ“</span> All Invoices Approved
                </span>
              ) : (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                  <span>âš </span> {queue.length - queue.filter((d) => d.status === 'approved').length} Invoices Pending
                </span>
              )}
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 mt-1">
              Session Jobs &amp; Certified Payroll Status
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
              Aggregated list of all unique jobs verified across this session&apos;s invoice documents. Review Certified Payroll (Davis-Bacon prevailing wage) requirements before launching payment calculations.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onOpenAuditVault}
              className="px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 bg-white hover:bg-slate-50 transition shadow-sm flex items-center gap-1.5"
              title="View permanent compliance audit records and storage box archive"
            >
              <span>ðŸ—„ï¸</span>
              <span>Compliance Audit Vault</span>
            </button>
            <button
              onClick={onBackToMatching}
              className="px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 transition shadow-sm flex items-center gap-1.5"
            >
              <span>&larr;</span>
              <span>Back to Invoice Review</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl w-full mx-auto p-6 md:p-8 space-y-6">
        {/* Metrics Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Unique Jobs */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-2xl font-bold">
              ðŸ“‹
            </div>
            <div>
              <div className="text-2xl font-black text-slate-900">{sessionJobs.length}</div>
              <div className="text-xs font-semibold text-slate-700">Total Unique Jobs</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Found across {queue.length} invoice(s)</div>
            </div>
          </div>

          {/* Card 2: Certified Payroll */}
          <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-2xl font-bold border border-emerald-100">
              ðŸ›ï¸
            </div>
            <div>
              <div className="text-2xl font-black text-emerald-700">{certifiedCount}</div>
              <div className="text-xs font-semibold text-emerald-900">Certified Payroll Jobs</div>
              <div className="text-[11px] text-emerald-600 mt-0.5">Davis-Bacon / Prevailing Wage</div>
            </div>
          </div>

          {/* Card 3: Standard Payroll */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center text-2xl font-bold">
              ðŸ¢
            </div>
            <div>
              <div className="text-2xl font-black text-slate-800">{standardCount}</div>
              <div className="text-xs font-semibold text-slate-700">Standard Payroll Jobs</div>
              <div className="text-[11px] text-slate-500 mt-0.5">Standard Company Pay Rates</div>
            </div>
          </div>

          {/* Card 4: Approved Invoices */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-2xl font-bold">
              ðŸ“„
            </div>
            <div>
              <div className="text-2xl font-black text-indigo-900">
                {queue.filter((d) => d.status === 'approved').length} / {queue.length}
              </div>
              <div className="text-xs font-semibold text-slate-700">Invoices Approved</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {allDocsApproved ? 'All batch items verified' : 'Review pending items in Step 1'}
              </div>
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setJobFilter('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                jobFilter === 'all'
                  ? 'bg-slate-900 text-white shadow'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Jobs ({sessionJobs.length})
            </button>
            <button
              onClick={() => setJobFilter('certified')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                jobFilter === 'certified'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <span>ðŸ›ï¸</span>
              <span>Certified Payroll ({certifiedCount})</span>
            </button>
            <button
              onClick={() => setJobFilter('standard')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                jobFilter === 'standard'
                  ? 'bg-slate-700 text-white shadow'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <span>ðŸ¢</span>
              <span>Standard Payroll ({standardCount})</span>
            </button>
          </div>

          <div className="relative min-w-[280px]">
            <input
              type="text"
              placeholder="Filter by job #, name, or address..."
              value={jobSearchQuery}
              onChange={(e) => setJobSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition"
            />
            {jobSearchQuery && (
              <button
                onClick={() => setJobSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold"
              >
                &times;
              </button>
            )}
          </div>
        </div>

        {/* Jobs List */}
        {sessionJobs.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-sm">
            <div className="w-14 h-14 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center text-2xl mx-auto mb-3">
              ðŸ”
            </div>
            <h3 className="text-base font-bold text-slate-800">No Jobs Linked Yet</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Run auto-extraction or manually link jobs on your uploaded invoices in Step 1 to populate this session list.
            </p>
            <button
              onClick={onBackToMatching}
              className="mt-4 bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg text-xs font-bold transition shadow"
            >
              Go to Invoice Verification &rarr;
            </button>
          </div>
        ) : filteredSessionJobs.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-10 text-center shadow-sm">
            <h3 className="text-sm font-bold text-slate-700">No jobs match your filter</h3>
            <p className="text-xs text-slate-400 mt-1">Try resetting the search query or category filter.</p>
            <button
              onClick={() => {
                setJobFilter('all');
                setJobSearchQuery('');
              }}
              className="mt-3 text-xs text-blue-600 font-bold hover:underline"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredSessionJobs.map((sj) => {
              const isCert = Boolean(sj.job.is_certified);
              return (
                <div
                  key={sj.job.job_number || sj.job.id}
                  className={`bg-white rounded-xl p-5 border transition shadow-sm hover:shadow-md ${
                    isCert ? 'border-emerald-200 hover:border-emerald-400' : 'border-slate-200 hover:border-blue-300'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Left: Job Meta */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-sm font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded border border-slate-300">
                          {sj.job.job_number || 'NO-CODE'}
                        </span>
                        <h3 className="text-base font-bold text-slate-900">{sj.job.job_name}</h3>
                        {isCert ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-xs">
                            <span>ðŸ›ï¸</span>
                            <span>Certified Payroll (Davis-Bacon)</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300">
                            <span>ðŸ¢</span>
                            <span>Standard Project</span>
                          </span>
                        )}
                      </div>

                      {sj.job.address && (
                        <p className="text-xs text-slate-600 flex items-center gap-1.5">
                          <span className="text-slate-400">ðŸ“</span>
                          <span>{sj.job.address}</span>
                        </p>
                      )}

                      {/* Source Documents Pill List */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-slate-500">
                          Linked Invoices ({sj.sourceDocs.length}):
                        </span>
                        {sj.sourceDocs.map((doc, dIdx) => (
                          <span
                            key={dIdx}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-50 border border-slate-200 text-slate-700"
                          >
                            <span className="text-slate-400">ðŸ“„</span>
                            <span className="font-bold text-slate-800">{doc.docName}</span>
                            {doc.extractedTexts.length > 0 && (
                              <span className="text-slate-500 font-mono text-[10px]">
                                (&ldquo;{doc.extractedTexts.join(', ')}&rdquo;)
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Right: Payment Calculation Action */}
                    <div className="flex flex-col sm:flex-row lg:flex-col items-start lg:items-end justify-between gap-3 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="text-left lg:text-right">
                        {isCert ? (
                          <div className="text-[11px] text-emerald-700 font-semibold flex items-center lg:justify-end gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            <span>Prevailing wage schedules required</span>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">Standard pay rates apply</div>
                        )}
                      </div>

                      <button
                        onClick={() => onJobSelectedForPayment(sj.job)}
                        className={`w-full sm:w-auto px-5 py-2.5 rounded-lg text-xs font-bold transition shadow-sm flex items-center justify-center gap-2 ${
                          isCert
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-700/20'
                            : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-700/20'
                        }`}
                      >
                        <span>Begin Payment Calculation</span>
                        <span className="text-sm font-bold">&rarr;</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
