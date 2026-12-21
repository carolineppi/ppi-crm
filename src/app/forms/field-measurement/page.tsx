'use client';

import React, { useState } from 'react';
import { Ruler, Loader2 } from 'lucide-react';
import { FormAttachment } from '@/lib/forms/fieldForms';
import {
  FormErrorBanner,
  FormSuccessCard,
  PersonInputField,
  PhotoUploadField,
  PublicFormShell,
  usePublicFormOptions,
  YesNoToggle,
} from '@/components/forms/PublicFormShell';

export default function FieldMeasurementFormPage() {
  const { options, loading } = usePublicFormOptions();
  const [measurer, setMeasurer] = useState('');
  const [jobId, setJobId] = useState('');
  const [fieldMeasureComplete, setFieldMeasureComplete] = useState(true);
  const [pmActionRequired, setPmActionRequired] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [photos, setPhotos] = useState<FormAttachment[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const resetForm = () => {
    setMeasurer('');
    setJobId('');
    setFieldMeasureComplete(true);
    setPmActionRequired(false);
    setRemarks('');
    setPhotos([]);
    setErrorMsg(null);
    setSubmittedRef(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (pmActionRequired && !remarks.trim()) {
      setErrorMsg('Remarks are required when PM Action is required.');
      return;
    }
    if (photos.length === 0) {
      setErrorMsg('Please upload at least one photo of the field measurement.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/public/forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formType: 'field_measurement',
          measurer,
          jobId,
          fieldMeasureComplete,
          pmActionRequired,
          remarks,
          photos,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.submission) {
        setErrorMsg(data.error || 'Failed to submit field measurement.');
        return;
      }
      setSubmittedRef(data.submission.referenceCode);
    } catch {
      setErrorMsg('Network error submitting field measurement.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PublicFormShell
      title="Field Measurement"
      subtitle="Submit site dimensions and measurement photos"
      accentClass="from-slate-700 to-slate-900"
      icon={<Ruler className="w-5 h-5" />}
    >
      {submittedRef ? (
        <FormSuccessCard
          title="Field Measurement"
          referenceCode={submittedRef}
          onReset={resetForm}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormErrorBanner message={errorMsg} />

          <PersonInputField
            label="Measurer"
            value={measurer}
            onChange={setMeasurer}
            people={options.people}
            listId="field-measurement-measurer"
            placeholder="Select or enter measurer name"
          />

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Job <span className="text-rose-600">*</span>
            </label>
            <select
              required
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-800"
            >
              <option value="">
                {loading ? 'Loading jobs...' : 'Select job...'}
              </option>
              {options.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.job_number ? `[${j.job_number}] ` : ''}
                  {j.project_name}
                </option>
              ))}
            </select>
          </div>

          <YesNoToggle
            label="Field Measure Complete?"
            value={fieldMeasureComplete}
            onChange={setFieldMeasureComplete}
          />

          <YesNoToggle
            label="PM Action Required?"
            value={pmActionRequired}
            onChange={setPmActionRequired}
          />

          {pmActionRequired && (
            <div className="space-y-1 p-3 rounded-xl bg-amber-50 border border-amber-200">
              <label className="block text-xs font-bold text-amber-950">
                Remarks (PM Action) <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Describe any field conditions or issues requiring PM review..."
                className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>
          )}

          <PhotoUploadField
            label="Photo of Field Measurement"
            formType="field_measurement"
            files={photos}
            onChange={setPhotos}
            required
          />

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-black shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isSubmitting ? 'Submitting...' : 'Submit Field Measurement'}</span>
          </button>
        </form>
      )}
    </PublicFormShell>
  );
}
