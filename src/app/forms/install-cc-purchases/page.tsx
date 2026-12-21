'use client';

import React, { useState } from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { CC_PURCHASE_CATEGORIES, FormAttachment } from '@/lib/forms/fieldForms';
import {
  FormErrorBanner,
  FormSuccessCard,
  PersonInputField,
  PhotoUploadField,
  PublicFormShell,
  usePublicFormOptions,
} from '@/components/forms/PublicFormShell';

export default function InstallCcPurchasesFormPage() {
  const { options, loading } = usePublicFormOptions();
  const [employee, setEmployee] = useState('');
  const [dateOfPurchase, setDateOfPurchase] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [receiptTotal, setReceiptTotal] = useState('');
  const [category, setCategory] = useState<string>('Material / Hardware');
  const [vehicle, setVehicle] = useState('');
  const [odometer, setOdometer] = useState('');
  const [receiptPhotos, setReceiptPhotos] = useState<FormAttachment[]>([]);
  const [description, setDescription] = useState('');
  const [jobId, setJobId] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const isVehicleRelated = category === 'Vehicle Related';

  const resetForm = () => {
    setEmployee('');
    setDateOfPurchase(new Date().toISOString().slice(0, 10));
    setReceiptTotal('');
    setCategory('Material / Hardware');
    setVehicle('');
    setOdometer('');
    setReceiptPhotos([]);
    setDescription('');
    setJobId('');
    setErrorMsg(null);
    setSubmittedRef(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const totalNum = Number(receiptTotal);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setErrorMsg('Please enter a valid Receipt Total greater than $0.');
      return;
    }
    if (isVehicleRelated && (!vehicle.trim() || !odometer.trim())) {
      setErrorMsg('Vehicle and Odometer are required for Vehicle Related purchases.');
      return;
    }
    if (receiptPhotos.length === 0) {
      setErrorMsg('Please upload a photo or PDF of the receipt.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/public/forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formType: 'cc_purchase',
          employee,
          dateOfPurchase,
          receiptTotal: totalNum,
          category,
          vehicle: isVehicleRelated ? vehicle : undefined,
          odometer: isVehicleRelated ? odometer : undefined,
          receiptPhotos,
          description,
          jobId: jobId || undefined,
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
    <PublicFormShell
      title="Install CC Purchases"
      subtitle="Submit company credit card receipt and purchase details"
      accentClass="from-teal-700 to-teal-900"
      icon={<CreditCard className="w-5 h-5" />}
    >
      {submittedRef ? (
        <FormSuccessCard
          title="Install CC Purchase"
          referenceCode={submittedRef}
          onReset={resetForm}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormErrorBanner message={errorMsg} />

          <PersonInputField
            label="Employee"
            value={employee}
            onChange={setEmployee}
            people={options.people}
            listId="install-cc-purchase-employee"
            placeholder="Select or enter employee name"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-800">
                Date of Purchase <span className="text-rose-600">*</span>
              </label>
              <input
                type="date"
                required
                value={dateOfPurchase}
                onChange={(e) => setDateOfPurchase(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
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
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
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
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {CC_PURCHASE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {isVehicleRelated && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-teal-50 border border-teal-200">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-teal-950">
                  Vehicle <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                  placeholder="e.g. Van #4 / Ford Transit"
                  className="w-full px-3 py-2 rounded-xl border border-teal-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-teal-950">
                  Odometer <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={odometer}
                  onChange={(e) => setOdometer(e.target.value)}
                  placeholder="e.g. 84,210"
                  className="w-full px-3 py-2 rounded-xl border border-teal-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
          )}

          <PhotoUploadField
            label="Photo of Receipt"
            formType="cc_purchase"
            files={receiptPhotos}
            onChange={setReceiptPhotos}
            allowPdf
            required
          />

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Describe Purchase <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What was purchased and where?"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Link Purchase to Related Job (Optional)
            </label>
            <select
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="">
                {loading ? 'Loading jobs...' : 'None / Not job-specific'}
              </option>
              {options.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.job_number ? `[${j.job_number}] ` : ''}
                  {j.project_name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-black shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isSubmitting ? 'Submitting...' : 'Submit CC Purchase'}</span>
          </button>
        </form>
      )}
    </PublicFormShell>
  );
}
