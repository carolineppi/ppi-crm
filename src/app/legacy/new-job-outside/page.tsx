'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import AirtableBlueHeader from '@/components/forms/AirtableBlueHeader';
import {
  LegacyFileUploadField,
  LegacyLinkedPicker,
  LegacyPickerOption,
  LegacySuccessCard,
} from '@/components/forms/LegacyFormPrimitives';
import { FormAttachment } from '@/lib/forms/fieldForms';

const US_STATES = [
  'Maryland',
  'Virginia',
  'Delaware',
  'Pennsylvania',
  'District of Columbia',
  'West Virginia',
  'New Jersey',
  'North Carolina',
  'Other',
];

export default function LegacyNewJobOutsidePage() {
  const [customers, setCustomers] = useState<LegacyPickerOption[]>([]);
  const [employees, setEmployees] = useState<LegacyPickerOption[]>([]);

  // Upload Quote
  const [quoteUploads, setQuoteUploads] = useState<FormAttachment[]>([]);

  // Job Details
  const [selectedSalesperson, setSelectedSalesperson] = useState<LegacyPickerOption | null>(null);
  const [jobName, setJobName] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<LegacyPickerOption | null>(null);
  const [profitAmount, setProfitAmount] = useState('');
  const [costsAmount, setCostsAmount] = useState('');
  const [contractAmount, setContractAmount] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [zip, setZip] = useState('');

  // Billing Details
  const [isBond, setIsBond] = useState(false);
  const [isCertified, setIsCertified] = useState(false);
  const [isUnion, setIsUnion] = useState(false);
  const [ccipOcip, setCcipOcip] = useState('');
  const [taxStatus, setTaxStatus] = useState('');
  const [billingSystem, setBillingSystem] = useState('');
  const [carpenterHourlyRate, setCarpenterHourlyRate] = useState('');
  const [laborHourlyRate, setLaborHourlyRate] = useState('');
  const [customerJobNumber, setCustomerJobNumber] = useState('');
  const [billToName, setBillToName] = useState('');

  // Other Notes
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

  const clearForm = () => {
    setQuoteUploads([]);
    setSelectedSalesperson(null);
    setJobName('');
    setSelectedCustomer(null);
    setProfitAmount('');
    setCostsAmount('');
    setContractAmount('');
    setCity('');
    setStateVal('');
    setZip('');
    setIsBond(false);
    setIsCertified(false);
    setIsUnion(false);
    setCcipOcip('');
    setTaxStatus('');
    setBillingSystem('');
    setCarpenterHourlyRate('');
    setLaborHourlyRate('');
    setCustomerJobNumber('');
    setBillToName('');
    setNotes('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (quoteUploads.length === 0) return setErrorMsg('At minimum, please upload your quote.');
    if (!selectedSalesperson) return setErrorMsg('Outside Salesperson is required.');
    if (!jobName.trim()) return setErrorMsg('Job Name is required.');
    if (!selectedCustomer) return setErrorMsg('Customer is required.');
    if (profitAmount.trim() === '' || Number.isNaN(Number(profitAmount))) {
      return setErrorMsg('Profit ($) is required.');
    }
    if (costsAmount.trim() === '' || Number.isNaN(Number(costsAmount))) {
      return setErrorMsg('Costs is required.');
    }
    if (contractAmount.trim() === '' || Number.isNaN(Number(contractAmount))) {
      return setErrorMsg('Contract Amount/Sell Price is required.');
    }
    if (!city.trim()) return setErrorMsg('City is required.');
    if (!stateVal.trim()) return setErrorMsg('State is required.');
    if (!zip.trim()) return setErrorMsg('ZIP is required.');

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/legacy/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'won_job',
          estimatorName: selectedSalesperson.label,
          projectManager: selectedSalesperson.label,
          projectName: jobName,
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.label,
          contractAmount,
          costs: costsAmount,
          city,
          state: stateVal,
          zip,
          isBond,
          isCertified,
          isUnion,
          ccipOcip,
          taxStatus,
          billingSystem,
          carpenterHourlyRate,
          laborHourlyRate,
          customerJobNumber,
          billToName,
          notes,
          attachments: quoteUploads,
          contractUrl: quoteUploads[0]?.url || null,
          contractFilename: quoteUploads[0]?.filename || null,
          detailSheetUrl: quoteUploads[0]?.url || null,
          detailSheetFilename: quoteUploads[0]?.filename || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setErrorMsg(data.error || 'Failed to submit job.');
      setCreatedJob(data.job);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdJob) {
    return (
      <div className="min-h-screen bg-white flex">
        <AirtableBlueHeader title="Jobs" />
        <div className="flex-1">
          <LegacySuccessCard
            title="New Job Submitted"
            message={`Created job ${createdJob.job_number} — ${createdJob.project_name}.`}
            onReset={() => {
              setCreatedJob(null);
              clearForm();
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/60 text-slate-900 font-sans flex">
      <AirtableBlueHeader title="Jobs" />

      <div className="flex-1 min-w-0 py-8 px-4 sm:px-8 overflow-y-auto">
        <div className="max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 shadow-xs p-6 sm:p-8 space-y-6">
          {/* Header & Clear form / Submit */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold text-slate-900">
                New Job (Outside Salespeople)
              </h1>
              <p className="text-xs text-slate-600">
                Complete this form when you need a job number and want work of yours added to the
                job list.
              </p>
              <p className="text-xs text-slate-600">
                Your job number will be emailed to you immediately after you hit submit at the
                bottom of the page.
              </p>
              <p className="text-xs text-slate-600">
                An electronic job folder will be created within 15 minutes of your submission.
              </p>
            </div>
            <button
              type="button"
              onClick={clearForm}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear form</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6 text-xs">
            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                {errorMsg}
              </div>
            )}

            {/* Upload Quote */}
            <div className="space-y-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Upload Quote</h2>
                <p className="text-[11px] text-slate-500">
                  Use the area below to upload any documents you need Jaci and accounting to see.
                  The field accepts multiple attachments.
                </p>
              </div>
              <LegacyFileUploadField
                label="At minimum, upload your quote."
                required
                attachments={quoteUploads}
                onChange={setQuoteUploads}
                onError={setErrorMsg}
              />
            </div>

            {/* Job Details */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900">Job Details</h2>
                <p className="text-[11px] text-slate-500">
                  What you enter here will be sent to Jaci and accounting so that they can properly
                  set up your job. Please don&apos;t use all caps.
                </p>
                <p className="text-[11px] text-slate-500">
                  If the Customer doesn&apos;t already exist in the system, you can add a new
                  customer using{' '}
                  <Link
                    href="/legacy/add-customer"
                    className="text-blue-600 hover:underline font-semibold"
                  >
                    this form
                  </Link>
                  .
                </p>
              </div>

              <LegacyLinkedPicker
                label="Outside Salesperson"
                required
                buttonText="Add employee"
                modalTitle="Select Outside Salesperson"
                options={employees}
                value={selectedSalesperson}
                onChange={setSelectedSalesperson}
              />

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
                label="Customer"
                required
                buttonText="Add customer"
                modalTitle="Select Customer"
                options={customers}
                value={selectedCustomer}
                onChange={setSelectedCustomer}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Profit ($) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={profitAmount}
                    onChange={(e) => setProfitAmount(e.target.value)}
                    placeholder="Format: $"
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Costs <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={costsAmount}
                    onChange={(e) => setCostsAmount(e.target.value)}
                    placeholder="Format: $"
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Contract Amount/Sell Price <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={contractAmount}
                    onChange={(e) => setContractAmount(e.target.value)}
                    placeholder="Format: $"
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    City <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    State <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  >
                    <option value="">Select state</option>
                    {US_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    ZIP <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    placeholder="Format: Integer"
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Billing Details */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Billing Details</h2>
                <p className="text-[11px] text-slate-500">
                  None of these fields are required, but inputting this information (if known) greatly
                  assists Jaci and the accounting and install departments.
                </p>
              </div>

              <div className="flex flex-wrap gap-6">
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={isBond}
                    onChange={(e) => setIsBond(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>Bond</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={isCertified}
                    onChange={(e) => setIsCertified(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>Certified Payroll</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={isUnion}
                    onChange={(e) => setIsUnion(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>Union</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">CCIP/OCIP</label>
                  <select
                    value={ccipOcip}
                    onChange={(e) => setCcipOcip(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  >
                    <option value="">Select</option>
                    <option value="CCIP">CCIP</option>
                    <option value="OCIP">OCIP</option>
                    <option value="None">None</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Is the Job Taxed?
                  </label>
                  <select
                    value={taxStatus}
                    onChange={(e) => setTaxStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  >
                    <option value="">Select</option>
                    <option value="Taxable">Taxable</option>
                    <option value="Tax Exempt">Tax Exempt</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Billing System
                  </label>
                  <select
                    value={billingSystem}
                    onChange={(e) => setBillingSystem(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  >
                    <option value="">Select</option>
                    <option value="Textura">Textura</option>
                    <option value="Procore">Procore</option>
                    <option value="GC Pay">GC Pay</option>
                    <option value="Email">Email</option>
                    <option value="Portal">Portal</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Carpenter Hourly Rate
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={carpenterHourlyRate}
                    onChange={(e) => setCarpenterHourlyRate(e.target.value)}
                    placeholder="Format: $"
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Labor Hourly Rate
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={laborHourlyRate}
                    onChange={(e) => setLaborHourlyRate(e.target.value)}
                    placeholder="Format: $"
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Customer&apos;s Job Number (or PO)
                  </label>
                  <input
                    type="text"
                    value={customerJobNumber}
                    onChange={(e) => setCustomerJobNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Bill to Name
                  </label>
                  <input
                    type="text"
                    value={billToName}
                    onChange={(e) => setBillToName(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Other Notes */}
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">Other Notes</h2>
                <p className="text-[11px] text-slate-500">
                  Space for any additional notes you wish to share with Jaci and accounting.
                </p>
              </div>
              <textarea
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
              />
            </div>

            <div className="pt-3 flex items-center justify-between border-t border-slate-100">
              <button
                type="button"
                onClick={clearForm}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear form</span>
              </button>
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
      </div>
    </div>
  );
}
