'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CreditCard,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Briefcase,
} from 'lucide-react';
import {
  FormAttachment,
  JOB_EXPENSE_SUBCATEGORIES,
  PM_CC_CATEGORIES,
} from '@/lib/forms/fieldForms';
import { PhotoUploadField } from '@/components/forms/PublicFormShell';

function PmCcPurchaseFormInner() {
  const searchParams = useSearchParams();
  const urlJobId = (searchParams.get('jobId') || '').trim();

  const [purchaser, setPurchaser] = useState('');
  const [employees, setEmployees] = useState<Array<{ id: string; fullName: string }>>([]);
  const [jobs, setJobs] = useState<
    Array<{ id: string; job_number: string | null; project_name: string }>
  >([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);

  const [merchant, setMerchant] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [receiptTotal, setReceiptTotal] = useState('');
  // When opened from a job page (?jobId=...), auto-select Job Expense & pre-fill that job.
  // When opened from the top bar, leave Category & Job blank so non-job purchases are effortless.
  const [category, setCategory] = useState<string>(urlJobId ? 'Job Expense' : '');
  const [jobExpenseSubcategory, setJobExpenseSubcategory] = useState<string>(
    JOB_EXPENSE_SUBCATEGORIES[0]
  );
  const [jobId, setJobId] = useState(urlJobId);
  const [receiptFiles, setReceiptFiles] = useState<FormAttachment[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const isJobExpense = category === 'Job Expense';

  useEffect(() => {
    if (urlJobId) {
      setJobId(urlJobId);
      setCategory('Job Expense');
    }
  }, [urlJobId]);

  useEffect(() => {
    Promise.all([
      fetch('/api/me').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/employees').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/jobs?scope=live&pageSize=200').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([meData, empData, jobsData]) => {
        if (meData?.profile?.full_name) {
          setPurchaser(meData.profile.full_name);
        }
        if (Array.isArray(empData?.employees)) {
          setEmployees(
            empData.employees.map((e: any) => ({
              id: e.id || e.email || e.fullName,
              fullName: e.fullName || e.full_name || '',
            }))
          );
        }
        if (Array.isArray(jobsData?.jobs)) {
          const list = jobsData.jobs.map((j: any) => ({
            id: j.id,
            job_number: j.job_number || null,
            project_name: j.project_name || 'Untitled Job',
          }));
          setJobs(list);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoadingOptions(false));
  }, []);

  const linkedJobObj = jobs.find((j) => j.id === jobId) || null;

  const resetForm = () => {
    setMerchant('');
    setDate(new Date().toISOString().slice(0, 10));
    setReceiptTotal('');
    setCategory(urlJobId ? 'Job Expense' : '');
    setJobExpenseSubcategory(JOB_EXPENSE_SUBCATEGORIES[0]);
    setJobId(urlJobId);
    setReceiptFiles([]);
    setErrorMsg(null);
    setSubmittedRef(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!category) {
      setErrorMsg('Please select a Category.');
      return;
    }
    const totalNum = Number(receiptTotal);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setErrorMsg('Please enter a valid Receipt Total greater than $0.');
      return;
    }
    if (isJobExpense && (!jobExpenseSubcategory || !jobId)) {
      setErrorMsg('Please select both a Job Expense Subcategory and a Job.');
      return;
    }
    if (receiptFiles.length === 0) {
      setErrorMsg('Please upload a receipt photo or PDF.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/field-forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purchaser,
          merchant,
          date,
          receiptTotal: totalNum,
          category,
          jobExpenseSubcategory: isJobExpense ? jobExpenseSubcategory : undefined,
          jobId: isJobExpense ? jobId : jobId || undefined,
          receiptFiles,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.submission) {
        setErrorMsg(data.error || 'Failed to submit CC purchase.');
        return;
      }
      setSubmittedRef(data.submission.referenceCode);
    } catch {
      setErrorMsg('Network error submitting CC purchase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        {urlJobId ? (
          <Link
            href={`/jobs/${urlJobId}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Job
          </Link>
        ) : (
          <Link
            href="/pm"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to PM Portal
          </Link>
        )}
        <Link
          href="/install/submissions"
          className="text-xs font-bold text-blue-700 hover:underline"
        >
          View All Submissions →
        </Link>
      </div>

      <div className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 rounded-2xl p-5 text-white shadow-lg flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center shrink-0">
          <CreditCard className="w-5 h-5 text-teal-300" />
        </div>
        <div>
          <h1 className="text-xl font-black tracking-tight">Credit Card Purchase</h1>
          <p className="text-xs text-slate-300">
            {urlJobId && linkedJobObj
              ? `Attached to ${linkedJobObj.job_number ? `[${linkedJobObj.job_number}] ` : ''}${linkedJobObj.project_name}`
              : 'Submit job purchases or non-job expenses (office supplies, snacks, outreach, etc.).'}
          </p>
        </div>
      </div>

      {urlJobId && linkedJobObj && (
        <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-950 text-xs font-bold flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <Briefcase className="w-4 h-4 text-teal-700" />
            <span>
              Auto-linked to Job:{' '}
              {linkedJobObj.job_number ? `[${linkedJobObj.job_number}] ` : ''}
              {linkedJobObj.project_name}
            </span>
          </span>
          <Link
            href={`/jobs/${urlJobId}`}
            className="text-teal-700 hover:underline text-[11px]"
          >
            View Job
          </Link>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
        {submittedRef ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">CC Purchase Submitted!</h2>
              <p className="text-xs text-slate-500 mt-1">
                Reference #: <strong className="font-mono text-slate-900">{submittedRef}</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2 justify-center pt-2">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                Submit Another
              </button>
              {urlJobId && (
                <Link
                  href={`/jobs/${urlJobId}`}
                  className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-bold hover:bg-teal-800"
                >
                  Back to Job
                </Link>
              )}
              <Link
                href="/install/submissions"
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50"
              >
                View Submissions
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-800">
                  Purchaser <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  list="pm-cc-purchasers"
                  required
                  value={purchaser}
                  onChange={(e) => setPurchaser(e.target.value)}
                  placeholder="Enter purchaser name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <datalist id="pm-cc-purchasers">
                  {employees
                    .filter((e) => e.fullName)
                    .map((e) => (
                      <option key={e.id} value={e.fullName} />
                    ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-800">
                  Merchant <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="e.g. Home Depot, Costco, Amazon"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-800">
                  Date <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-800">
                  Receipt Total ($) <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={receiptTotal}
                  onChange={(e) => setReceiptTotal(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-800">
                Category <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">Select category...</option>
                {PM_CC_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {isJobExpense && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-teal-50 border border-teal-200">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-teal-950">
                    Job Expense Subcategory <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={jobExpenseSubcategory}
                    onChange={(e) => setJobExpenseSubcategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-teal-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {JOB_EXPENSE_SUBCATEGORIES.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-teal-950">
                    Job <span className="text-rose-600">*</span>
                  </label>
                  <select
                    required
                    value={jobId}
                    onChange={(e) => setJobId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-teal-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="">
                      {isLoadingOptions ? 'Loading jobs...' : 'Select job...'}
                    </option>
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.job_number ? `[${j.job_number}] ` : ''}
                        {j.project_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {!isJobExpense && (
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-800">
                  Link to Job (Optional)
                </label>
                <select
                  value={jobId}
                  onChange={(e) => setJobId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="">
                    {isLoadingOptions ? 'Loading jobs...' : 'None (non-job expense)'}
                  </option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.job_number ? `[${j.job_number}] ` : ''}
                      {j.project_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <PhotoUploadField
              label="Receipt"
              formType="pm_cc_purchase"
              files={receiptFiles}
              onChange={setReceiptFiles}
              allowPdf
              required
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-black shadow-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isSubmitting ? 'Submitting...' : 'Submit Credit Card Purchase'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function PmCcPurchasePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-2xl mx-auto p-10 text-center text-xs text-slate-500">
          Loading credit card purchase form...
        </div>
      }
    >
      <PmCcPurchaseFormInner />
    </Suspense>
  );
}
