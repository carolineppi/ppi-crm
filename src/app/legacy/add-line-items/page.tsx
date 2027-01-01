'use client';

import React, { useEffect, useState } from 'react';
import {
  LegacyFormShell,
  LegacyLinkedPicker,
  LegacyPickerOption,
  LegacySuccessCard,
} from '@/components/forms/LegacyFormPrimitives';

const SCOPE_OPTIONS = ['Furnish and Install', 'Furnish Only', 'Install Only', 'Shipping', 'Other'];
const SECTION_OPTIONS = [
  'Toilet Partitions',
  'Washroom Accessories',
  'Fire Protection',
  'Lockers',
  'Visual Display',
  'Wall Protection',
  'Other',
];

export default function LegacyAddLineItemsPage() {
  const [jobs, setJobs] = useState<LegacyPickerOption[]>([]);
  const [suppliers, setSuppliers] = useState<LegacyPickerOption[]>([]);

  const [selectedJob, setSelectedJob] = useState<LegacyPickerOption | null>(null);
  const [scopeItem, setScopeItem] = useState('Furnish and Install');
  const [section, setSection] = useState('Toilet Partitions');
  const [selectedSupplier, setSelectedSupplier] = useState<LegacyPickerOption | null>(null);
  const [materialCost, setMaterialCost] = useState('');
  const [freightCost, setFreightCost] = useState('');
  const [taxCost, setTaxCost] = useState('');
  const [laborCost, setLaborCost] = useState('');
  const [sellPrice, setSellPrice] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch('/api/public/forms/options')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.jobs)) {
          setJobs(
            d.jobs.map((j: any) => ({
              id: j.id,
              label: `${j.job_number ? `${j.job_number} - ` : ''}${j.project_name}`,
              sub: j.client_company || undefined,
            }))
          );
        }
        if (Array.isArray(d.suppliers)) {
          setSuppliers(d.suppliers.map((s: any) => ({ id: s.id, label: s.name })));
        }
      })
      .catch(() => {});
  }, []);

  const resetForm = () => {
    setScopeItem('Furnish and Install');
    setSection('Toilet Partitions');
    setSelectedSupplier(null);
    setMaterialCost('');
    setFreightCost('');
    setTaxCost('');
    setLaborCost('');
    setSellPrice('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedJob) return setErrorMsg('Job is required.');
    if (!scopeItem.trim()) return setErrorMsg('Scope Item is required.');

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/legacy/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'add_line_item',
          jobId: selectedJob.id,
          scopeItem,
          section,
          supplier: selectedSupplier?.label || '',
          materialCost,
          freightCost,
          taxCost,
          laborCost,
          sellPrice,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setErrorMsg(data.error || 'Failed to add line item.');
      setSaved(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (saved) {
    return (
      <LegacySuccessCard
        title="Line Item Added"
        message={`Added "${scopeItem} - ${section}" to ${selectedJob?.label}.`}
        onReset={() => {
          setSaved(false);
          resetForm();
        }}
      />
    );
  }

  return (
    <LegacyFormShell title="Add Line Item">
      <form onSubmit={handleSubmit} className="space-y-5 text-xs">
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
            {errorMsg}
          </div>
        )}

        <LegacyLinkedPicker
          label="Job"
          required
          buttonText="Add job"
          modalTitle="Select Job"
          options={jobs}
          value={selectedJob}
          onChange={setSelectedJob}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Scope Item <span className="text-rose-600">*</span>
            </label>
            <select value={scopeItem} onChange={(e) => setScopeItem(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white">
              {SCOPE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Section</label>
            <select value={section} onChange={(e) => setSection(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white">
              {SECTION_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        </div>

        <LegacyLinkedPicker
          label="Supplier"
          buttonText="Add supplier"
          modalTitle="Select Supplier"
          options={suppliers}
          value={selectedSupplier}
          onChange={setSelectedSupplier}
        />

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Material $ Estimate</label>
            <input type="number" step="0.01" value={materialCost} onChange={(e) => setMaterialCost(e.target.value)} placeholder="0.00" className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Freight $ Estimate</label>
            <input type="number" step="0.01" value={freightCost} onChange={(e) => setFreightCost(e.target.value)} placeholder="0.00" className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Tax $ Estimate</label>
            <input type="number" step="0.01" value={taxCost} onChange={(e) => setTaxCost(e.target.value)} placeholder="0.00" className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Labor $ Estimate</label>
            <input type="number" step="0.01" value={laborCost} onChange={(e) => setLaborCost(e.target.value)} placeholder="0.00" className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Sell Price $ Estimate</label>
            <input type="number" step="0.01" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} placeholder="0.00" className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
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
