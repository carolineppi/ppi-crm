'use client';

import React, { useState } from 'react';
import { ClipboardCheck, Loader2 } from 'lucide-react';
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

export default function FieldReportFormPage() {
  const { options, loading } = usePublicFormOptions();
  const [crew, setCrew] = useState('');
  const [installTicketId, setInstallTicketId] = useState('');
  const [dateOnSite, setDateOnSite] = useState(new Date().toISOString().slice(0, 10));
  const [returnVisitRequired, setReturnVisitRequired] = useState(false);
  const [pmActionRequired, setPmActionRequired] = useState(false);
  const [notesOnJob, setNotesOnJob] = useState('');
  const [photos, setPhotos] = useState<FormAttachment[]>([]);
  const [receiptEmail, setReceiptEmail] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const resetForm = () => {
    setCrew('');
    setInstallTicketId('');
    setDateOnSite(new Date().toISOString().slice(0, 10));
    setReturnVisitRequired(false);
    setPmActionRequired(false);
    setNotesOnJob('');
    setPhotos([]);
    setReceiptEmail('');
    setErrorMsg(null);
    setSubmittedRef(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (photos.length === 0) {
      setErrorMsg('Please upload at least one photo of completed work.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/public/forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formType: 'field_report',
          crew,
          installTicketId,
          dateOnSite,
          returnVisitRequired,
          pmActionRequired,
          notesOnJob,
          photos,
          receiptEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.submission) {
        setErrorMsg(data.error || 'Failed to submit field report.');
        return;
      }
      setSubmittedRef(data.submission.referenceCode);
    } catch {
      setErrorMsg('Network error submitting field report.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PublicFormShell
      title="Field Report"
      subtitle="Submit completed site work report and photos"
      accentClass="from-emerald-700 to-emerald-900"
      icon={<ClipboardCheck className="w-5 h-5" />}
    >
      {submittedRef ? (
        <FormSuccessCard
          title="Field Report"
          referenceCode={submittedRef}
          receiptEmail={receiptEmail || undefined}
          onReset={resetForm}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormErrorBanner message={errorMsg} />

          <PersonInputField
            label="Crew"
            value={crew}
            onChange={setCrew}
            people={options.people}
            listId="field-report-crew"
            placeholder="Select or enter crew / installer name"
          />

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Job Ticket <span className="text-rose-600">*</span>
            </label>
            <select
              required
              value={installTicketId}
              onChange={(e) => setInstallTicketId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              <option value="">
                {loading ? 'Loading tickets...' : 'Select job ticket...'}
              </option>
              {options.tickets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.job_number ? `[${t.job_number}] ` : ''}
                  {t.project_name} ({t.ticket_type}
                  {t.date ? ` • ${t.date}` : ''})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Date on Site <span className="text-rose-600">*</span>
            </label>
            <input
              type="date"
              required
              value={dateOnSite}
              onChange={(e) => setDateOnSite(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <YesNoToggle
            label="Return Visit Required?"
            value={returnVisitRequired}
            onChange={setReturnVisitRequired}
          />

          <YesNoToggle
            label="PM Action Required?"
            value={pmActionRequired}
            onChange={setPmActionRequired}
          />

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Notes on Job
            </label>
            <textarea
              rows={3}
              value={notesOnJob}
              onChange={(e) => setNotesOnJob(e.target.value)}
              placeholder="Summarize work completed, punch items, or site conditions..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <PhotoUploadField
            label="Photos of Completed Work"
            formType="field_report"
            files={photos}
            onChange={setPhotos}
            required
          />

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Email for Receipt (Optional)
            </label>
            <input
              type="email"
              value={receiptEmail}
              onChange={(e) => setReceiptEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-black shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isSubmitting ? 'Submitting...' : 'Submit Field Report'}</span>
          </button>
        </form>
      )}
    </PublicFormShell>
  );
}
