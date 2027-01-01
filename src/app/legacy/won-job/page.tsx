'use client';

import React, { useEffect, useState } from 'react';
import {
  LegacyFileUploadField,
  LegacyFormShell,
  LegacyLinkedPicker,
  LegacyPickerOption,
  LegacySuccessCard,
} from '@/components/forms/LegacyFormPrimitives';
import { FormAttachment } from '@/lib/forms/fieldForms';

export default function LegacySubmitWonJobPage() {
  const [customers, setCustomers] = useState<LegacyPickerOption[]>([]);
  const [employees, setEmployees] = useState<LegacyPickerOption[]>([]);

  const [projectName, setProjectName] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<LegacyPickerOption | null>(null);
  const [selectedEstimator, setSelectedEstimator] = useState<LegacyPickerOption | null>(null);
  const [contractAmount, setContractAmount] = useState('');
  const [sections, setSections] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [zip, setZip] = useState('');
  const [pocFirstName, setPocFirstName] = useState('');
  const [pocLastName, setPocLastName] = useState('');
  const [pocEmail, setPocEmail] = useState('');
  const [pocPhone, setPocPhone] = useState('');
  const [isCertified, setIsCertified] = useState(false);
  const [isBond, setIsBond] = useState(false);
  const [isUnion, setIsUnion] = useState(false);
  const [notes, setNotes] = useState('');
  const [detailSheets, setDetailSheets] = useState<FormAttachment[]>([]);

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
    setProjectName('');
    setSelectedCustomer(null);
    setSelectedEstimator(null);
    setContractAmount('');
    setSections('');
    setStreet('');
    setCity('');
    setStateVal('');
    setZip('');
    setPocFirstName('');
    setPocLastName('');
    setPocEmail('');
    setPocPhone('');
    setIsCertified(false);
    setIsBond(false);
    setIsUnion(false);
    setNotes('');
    setDetailSheets([]);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!projectName.trim()) return setErrorMsg('Job Name is required.');
    if (!selectedCustomer) return setErrorMsg('Customer is required.');
    if (!selectedEstimator) return setErrorMsg('Estimator is required.');

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/legacy/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'won_job',
          projectName,
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.label,
          estimatorName: selectedEstimator.label,
          contractAmount,
          sections,
          street,
          city,
          state: stateVal,
          zip,
          pocFirstName,
          pocLastName,
          pocEmail,
          pocPhone,
          isCertified,
          isBond,
          isUnion,
          notes,
          detailSheetUrl: detailSheets[0]?.url || null,
          detailSheetFilename: detailSheets[0]?.filename || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setErrorMsg(data.error || 'Failed to submit won job.');
      setCreatedJob(data.job);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdJob) {
    return (
      <LegacySuccessCard
        title="Won Job Submitted"
        message={`Created job ${createdJob.job_number} — ${createdJob.project_name}.`}
        onReset={() => {
          setCreatedJob(null);
          resetForm();
        }}
      />
    );
  }

  return (
    <LegacyFormShell title="Submit Won Job">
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
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            className="w-full px-3 py-2 rounded-md border border-slate-200"
          />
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
          required
          buttonText="Add estimator"
          modalTitle="Select Estimator"
          options={employees}
          value={selectedEstimator}
          onChange={setSelectedEstimator}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Contract Amount ($)
            </label>
            <input
              type="number"
              step="0.01"
              value={contractAmount}
              onChange={(e) => setContractAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3 py-2 rounded-md border border-slate-200"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Sections</label>
            <input
              type="text"
              value={sections}
              onChange={(e) => setSections(e.target.value)}
              placeholder="e.g. Toilet Partitions, Accessories"
              className="w-full px-3 py-2 rounded-md border border-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="col-span-2 sm:col-span-4 space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Job Address - Street</label>
            <input type="text" value={street} onChange={(e) => setStreet(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">City</label>
            <input type="text" value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">State</label>
            <input type="text" value={stateVal} onChange={(e) => setStateVal(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="col-span-2 space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">ZIP</label>
            <input type="text" value={zip} onChange={(e) => setZip(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Job POC First Name</label>
            <input type="text" value={pocFirstName} onChange={(e) => setPocFirstName(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Job POC Last Name</label>
            <input type="text" value={pocLastName} onChange={(e) => setPocLastName(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Job POC Email</label>
            <input type="email" value={pocEmail} onChange={(e) => setPocEmail(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Job POC Phone</label>
            <input type="text" value={pocPhone} onChange={(e) => setPocPhone(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
        </div>

        <div className="flex flex-wrap gap-5 pt-1">
          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
            <input type="checkbox" checked={isCertified} onChange={(e) => setIsCertified(e.target.checked)} />
            <span>Certified Payroll</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
            <input type="checkbox" checked={isBond} onChange={(e) => setIsBond(e.target.checked)} />
            <span>Bond</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
            <input type="checkbox" checked={isUnion} onChange={(e) => setIsUnion(e.target.checked)} />
            <span>Union</span>
          </label>
        </div>

        <LegacyFileUploadField
          label="Job Detail Sheet"
          attachments={detailSheets}
          onChange={setDetailSheets}
          onError={setErrorMsg}
        />

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">Estimator Notes</label>
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
          >
            {isSubmitting ? 'Submitting...' : 'Submit'}
          </button>
        </div>
      </form>
    </LegacyFormShell>
  );
}
