'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import AirtableBlueHeader from '@/components/forms/AirtableBlueHeader';
import {
  LegacyLinkedPicker,
  LegacyPickerOption,
} from '@/components/forms/LegacyFormPrimitives';
import { CheckCircle2, ExternalLink } from 'lucide-react';

export default function LegacySubmitBlackBoxJobPage() {
  const [customers, setCustomers] = useState<LegacyPickerOption[]>([]);
  const [employees, setEmployees] = useState<LegacyPickerOption[]>([]);

  const [jobName, setJobName] = useState('');
  const [selectedEstimator, setSelectedEstimator] = useState<LegacyPickerOption | null>(null);
  const [selectedPm, setSelectedPm] = useState<LegacyPickerOption | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<LegacyPickerOption | null>(null);
  const [authorizedBy, setAuthorizedBy] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [dollarAmount, setDollarAmount] = useState('');
  const [notes, setNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdJob, setCreatedJob] = useState<any | null>(null);

  useEffect(() => {
    fetch('/api/customers?pageSize=500')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.customers)) {
          setCustomers(
            d.customers.map((c: any) => ({
              id: c.id,
              label: c.name,
              sub: [c.customer_type, c.standing].filter(Boolean).join(' · '),
            }))
          );
        }
      })
      .catch(() => {});

    fetch('/api/public/forms/options')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.purchasers)) {
          setEmployees(d.purchasers.map((p: any) => ({ id: p.id, label: p.name })));
        }
      })
      .catch(() => {});
  }, []);

  const resetForm = () => {
    setJobName('');
    setSelectedEstimator(null);
    setSelectedPm(null);
    setSelectedCustomer(null);
    setAuthorizedBy('');
    setContactInfo('');
    setDollarAmount('');
    setNotes('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!jobName.trim()) return setErrorMsg('Job Name is required.');
    if (!selectedEstimator) return setErrorMsg('Estimator is required.');
    if (!selectedPm) return setErrorMsg('Project Manager is required.');
    if (!selectedCustomer) return setErrorMsg('Customer is required.');
    if (!authorizedBy.trim()) return setErrorMsg('Authorized By is required.');
    if (!contactInfo.trim()) return setErrorMsg('Contact Information is required.');
    if (dollarAmount.trim() === '' || Number.isNaN(Number(dollarAmount))) {
      return setErrorMsg('Dollar Amount is required.');
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/legacy/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'black_box_job',
          projectName: jobName,
          estimatorName: selectedEstimator.label,
          projectManager: selectedPm.label,
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.label,
          contractAmount: dollarAmount,
          authorizedBy,
          contactInfo,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setErrorMsg(data.error || 'Failed to submit Black Box job.');
      setCreatedJob(data.job);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/60 text-slate-900 font-sans flex">
      <AirtableBlueHeader title="Jobs" />

      <div className="flex-1 min-w-0 py-8 px-4 sm:px-8 overflow-y-auto">
        {createdJob ? (
          <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4 shadow-xs mt-10">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900">Black Box Job Submitted</h2>
            <p className="text-xs text-slate-600">
              Assigned Job Number:{' '}
              <span className="font-mono font-bold text-slate-900">{createdJob.job_number}</span> —{' '}
              {createdJob.project_name}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Link
                href="/jobs"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#166ee1] text-white text-xs font-semibold rounded-lg hover:bg-blue-700 transition"
              >
                <span>View Black Box Jobs</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  setCreatedJob(null);
                  resetForm();
                }}
                className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition cursor-pointer"
              >
                Submit Another
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto bg-white rounded-xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
            <div className="space-y-2 pb-4 border-b border-slate-200">
              <h1 className="text-2xl font-bold text-slate-900">Submit Black Box</h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                Use this form to create a Black Box job. These are furnish-only jobs that are
                typically drop-shipped and sold for less than $5000.
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                After you submit the form, you&apos;ll be directed to a list of Black Box jobs where
                you&apos;ll see the number that&apos;s been assigned to your submission.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 text-xs">
              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Job Name <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={jobName}
                  onChange={(e) => setJobName(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <LegacyLinkedPicker
                label="Estimator"
                required
                helper={'Who at PPI "won" the job?'}
                buttonText="Add"
                modalTitle="Select Estimator"
                options={employees}
                value={selectedEstimator}
                onChange={setSelectedEstimator}
              />

              <LegacyLinkedPicker
                label="Project Manager"
                required
                helper={'Who at PPI will "run" the job?'}
                buttonText="Add"
                modalTitle="Select Project Manager"
                options={employees}
                value={selectedPm}
                onChange={setSelectedPm}
              />

              <LegacyLinkedPicker
                label="Customer"
                required
                helper="Who will be billed for the work?"
                buttonText="Add"
                modalTitle="Select Customer"
                options={customers}
                value={selectedCustomer}
                onChange={setSelectedCustomer}
              />

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Authorized By <span className="text-rose-600">*</span>
                </label>
                <p className="text-[11px] text-slate-500">
                  Name of the individual who, on the customer&apos;s side, authorized this job
                </p>
                <input
                  type="text"
                  value={authorizedBy}
                  onChange={(e) => setAuthorizedBy(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Contact Information <span className="text-rose-600">*</span>
                </label>
                <p className="text-[11px] text-slate-500">
                  Contact info. for authorizing party. If well known, put &ldquo;on file.&rdquo;
                </p>
                <input
                  type="text"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Dollar Amount <span className="text-rose-600">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={dollarAmount}
                  onChange={(e) => setDollarAmount(e.target.value)}
                  placeholder="Format: $"
                  className="w-64 max-w-full px-3 py-2 rounded-md border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">Notes</label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-md bg-[#166ee1] hover:bg-blue-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
