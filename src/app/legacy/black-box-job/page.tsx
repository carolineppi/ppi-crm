'use client';

import React, { useEffect, useState } from 'react';
import {
  LegacyFormShell,
  LegacyLinkedPicker,
  LegacyPickerOption,
  LegacySuccessCard,
} from '@/components/forms/LegacyFormPrimitives';

export default function LegacySubmitBlackBoxJobPage() {
  const [customers, setCustomers] = useState<LegacyPickerOption[]>([]);
  const [employees, setEmployees] = useState<LegacyPickerOption[]>([]);

  const [jobName, setJobName] = useState('');
  const [selectedEstimator, setSelectedEstimator] = useState<LegacyPickerOption | null>(null);
  const [selectedPm, setSelectedPm] = useState<LegacyPickerOption | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<LegacyPickerOption | null>(null);
  const [dollarAmount, setDollarAmount] = useState('');
  const [authorizedBy, setAuthorizedBy] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [notes, setNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdJob, setCreatedJob] = useState<any | null>(null);

  useEffect(() => {
    fetch('/api/customers?pageSize=500')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.customers)) {
          setCustomers(d.customers.map((c: any) => ({ id: c.id, label: c.name })));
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
    setDollarAmount('');
    setAuthorizedBy('');
    setContactInfo('');
    setNotes('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!jobName.trim()) return setErrorMsg('Job Name is required.');
    if (!selectedCustomer) return setErrorMsg('Customer is required.');

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/legacy/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'black_box_job',
          projectName: jobName,
          estimatorName: selectedEstimator?.label || null,
          projectManager: selectedPm?.label || null,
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

  if (createdJob) {
    return (
      <LegacySuccessCard
        title="Black Box Job Submitted"
        message={`Created Black Box job ${createdJob.job_number} — ${createdJob.project_name}.`}
        onReset={() => {
          setCreatedJob(null);
          resetForm();
        }}
      />
    );
  }

  return (
    <LegacyFormShell title="Submit Black Box Job">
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
          <input type="text" value={jobName} onChange={(e) => setJobName(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <LegacyLinkedPicker
          label="Customer"
          required
          buttonText="Add customer"
          modalTitle="Select Customer"
          options={customers}
          value={selectedCustomer}
          onChange={setSelectedCustomer}
        />

        <LegacyLinkedPicker
          label="Estimator"
          buttonText="Add estimator"
          modalTitle="Select Estimator"
          options={employees}
          value={selectedEstimator}
          onChange={setSelectedEstimator}
        />

        <LegacyLinkedPicker
          label="Project Manager"
          buttonText="Add PM"
          modalTitle="Select Project Manager"
          options={employees}
          value={selectedPm}
          onChange={setSelectedPm}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Dollar Amount ($)</label>
            <input type="number" step="0.01" value={dollarAmount} onChange={(e) => setDollarAmount(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Authorized By</label>
            <input type="text" value={authorizedBy} onChange={(e) => setAuthorizedBy(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">Contact Information</label>
          <input type="text" value={contactInfo} onChange={(e) => setContactInfo(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">Notes</label>
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <div className="pt-2 flex justify-end">
          <button type="submit" disabled={isSubmitting} className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer">
            {isSubmitting ? 'Submitting...' : 'Submit'}
          </button>
        </div>
      </form>
    </LegacyFormShell>
  );
}
