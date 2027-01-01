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

const CONTRACT_STATUS_OPTIONS = [
  'Contract Received',
  'Verbal',
  'Signed',
  'Letter of Intent',
  'Pending',
  'PO Received',
];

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

export default function LegacySubmitWonJobPage() {
  const [customers, setCustomers] = useState<LegacyPickerOption[]>([]);
  const [employees, setEmployees] = useState<LegacyPickerOption[]>([]);

  const [selectedEstimator, setSelectedEstimator] = useState<LegacyPickerOption | null>(null);
  const [projectName, setProjectName] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<LegacyPickerOption | null>(null);
  const [contractStatus, setContractStatus] = useState('Contract Received');
  const [contractUploads, setContractUploads] = useState<FormAttachment[]>([]);

  // Job Location
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [zip, setZip] = useState('');

  // Contact Information
  const [pocFirstName, setPocFirstName] = useState('');
  const [pocLastName, setPocLastName] = useState('');
  const [pocTitle, setPocTitle] = useState('');
  const [pocEmail, setPocEmail] = useState('');
  const [pocPhone, setPocPhone] = useState('');
  const [pocMailingAddress, setPocMailingAddress] = useState('');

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

  // Estimator Notes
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
    setSelectedEstimator(null);
    setProjectName('');
    setSelectedCustomer(null);
    setContractStatus('Contract Received');
    setContractUploads([]);
    setStreet('');
    setCity('');
    setStateVal('');
    setZip('');
    setPocFirstName('');
    setPocLastName('');
    setPocTitle('');
    setPocEmail('');
    setPocPhone('');
    setPocMailingAddress('');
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

    if (!selectedEstimator) return setErrorMsg('Estimator is required.');
    if (!projectName.trim()) return setErrorMsg('Job Name is required.');
    if (!selectedCustomer) return setErrorMsg('Customer is required.');
    if (!contractStatus) return setErrorMsg('Contract Status is required.');
    if (!city.trim()) return setErrorMsg('Job Location City is required.');
    if (!stateVal.trim()) return setErrorMsg('Job Location State is required.');
    if (!pocFirstName.trim()) return setErrorMsg('Job POC First Name is required.');
    if (!pocLastName.trim()) return setErrorMsg('Job POC Last Name is required.');
    if (!pocEmail.trim()) return setErrorMsg('Job POC Email is required.');

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/legacy/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'won_job',
          estimatorName: selectedEstimator.label,
          projectName,
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.label,
          contractStatus,
          contractUrl: contractUploads[0]?.url || null,
          contractFilename: contractUploads[0]?.filename || null,
          detailSheetUrl: contractUploads[0]?.url || null,
          detailSheetFilename: contractUploads[0]?.filename || null,
          street,
          city,
          state: stateVal,
          zip,
          pocFirstName,
          pocLastName,
          pocTitle,
          pocEmail,
          pocPhone,
          pocMailingAddress,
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
      <div className="min-h-screen bg-white flex">
        <AirtableBlueHeader title="Jobs" />
        <div className="flex-1">
          <LegacySuccessCard
            title="Won Job Submitted"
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
          {/* Header & Clear form */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold text-slate-900">Submit Won Job</h1>
              <p className="text-xs text-slate-600">
                If the Customer doesn&apos;t already exist in the system, you can add a new customer
                using{' '}
                <Link
                  href="/legacy/add-customer"
                  className="text-blue-600 hover:underline font-semibold"
                >
                  this form
                </Link>
                .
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

            {/* Core Fields */}
            <div className="space-y-5">
              <LegacyLinkedPicker
                label="Estimator"
                required
                buttonText="Add employee"
                modalTitle="Select Estimator"
                options={employees}
                value={selectedEstimator}
                onChange={setSelectedEstimator}
              />

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Job Name <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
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

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-slate-900">
                  Contract Status <span className="text-rose-600">*</span>
                </label>
                <select
                  value={contractStatus}
                  onChange={(e) => setContractStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {CONTRACT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <LegacyFileUploadField
                label="Contract Upload"
                attachments={contractUploads}
                onChange={setContractUploads}
                onError={setErrorMsg}
              />
            </div>

            {/* Job Location */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Job Location</h2>
                <p className="text-[11px] text-slate-500">
                  The physical location - &ldquo;the jobsite.&rdquo;
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">Street</label>
                  <input
                    type="text"
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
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
                    <label className="block text-[13px] font-semibold text-slate-900">ZIP</label>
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
            </div>

            {/* Contact Information */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Contact Information</h2>
                <p className="text-[11px] text-slate-500">
                  The job&apos;s project manager if you know who they are - if not, the person you
                  sent the bid to.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Job POC First Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={pocFirstName}
                    onChange={(e) => setPocFirstName(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Job POC Last Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={pocLastName}
                    onChange={(e) => setPocLastName(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Job POC Title
                  </label>
                  <input
                    type="text"
                    value={pocTitle}
                    onChange={(e) => setPocTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Job POC Email <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="email"
                    value={pocEmail}
                    onChange={(e) => setPocEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Job POC Phone
                  </label>
                  <input
                    type="text"
                    value={pocPhone}
                    onChange={(e) => setPocPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-semibold text-slate-900">
                    Job POC Mailing Address
                  </label>
                  <input
                    type="text"
                    value={pocMailingAddress}
                    onChange={(e) => setPocMailingAddress(e.target.value)}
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
                  None of these fields are required, but they greatly assist the admin, accounting,
                  and install depts. if the information is known.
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

            {/* Estimator Notes */}
            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">Estimator Notes</h2>
                <p className="text-[11px] text-slate-500">
                  Space for any additional notes you wish to share with admin, the project
                  assigners, or the PM.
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
