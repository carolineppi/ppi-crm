'use client';

import React, { useState } from 'react';
import { Truck, Loader2 } from 'lucide-react';
import { DELIVERY_STATUS_OPTIONS, FormAttachment } from '@/lib/forms/fieldForms';
import {
  FormErrorBanner,
  FormSuccessCard,
  PersonInputField,
  PhotoUploadField,
  PublicFormShell,
  usePublicFormOptions,
  YesNoToggle,
} from '@/components/forms/PublicFormShell';

export default function DeliveryReportFormPage() {
  const { options, loading } = usePublicFormOptions();
  const [driver, setDriver] = useState('');
  const [installTicketId, setInstallTicketId] = useState('');
  const [status, setStatus] = useState<string>('Complete');
  const [additionalDetail, setAdditionalDetail] = useState('');
  const [pmActionRequired, setPmActionRequired] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [deliveredPhotos, setDeliveredPhotos] = useState<FormAttachment[]>([]);
  const [signedTicketPhotos, setSignedTicketPhotos] = useState<FormAttachment[]>([]);
  const [notes, setNotes] = useState('');
  const [receiptEmail, setReceiptEmail] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const isIncomplete = status !== 'Complete';

  const resetForm = () => {
    setDriver('');
    setInstallTicketId('');
    setStatus('Complete');
    setAdditionalDetail('');
    setPmActionRequired(false);
    setRemarks('');
    setDeliveredPhotos([]);
    setSignedTicketPhotos([]);
    setNotes('');
    setReceiptEmail('');
    setErrorMsg(null);
    setSubmittedRef(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (isIncomplete && !additionalDetail.trim()) {
      setErrorMsg('Please provide additional detail for this delivery status.');
      return;
    }
    if (pmActionRequired && !remarks.trim()) {
      setErrorMsg('Remarks are required when PM Action is required.');
      return;
    }
    if (deliveredPhotos.length === 0) {
      setErrorMsg('Please upload a photo of the delivered material.');
      return;
    }
    if (signedTicketPhotos.length === 0) {
      setErrorMsg('Please upload a photo of the signed delivery ticket.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/public/forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formType: 'delivery_report',
          driver,
          installTicketId,
          status,
          additionalDetail,
          pmActionRequired,
          remarks,
          deliveredPhotos,
          signedTicketPhotos,
          notes,
          receiptEmail,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.submission) {
        setErrorMsg(data.error || 'Failed to submit delivery report.');
        return;
      }
      setSubmittedRef(data.submission.referenceCode);
    } catch {
      setErrorMsg('Network error submitting delivery report.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PublicFormShell
      title="Delivery Report"
      subtitle="Log delivered material and signed delivery ticket"
      accentClass="from-rose-700 to-rose-900"
      icon={<Truck className="w-5 h-5" />}
    >
      {submittedRef ? (
        <FormSuccessCard
          title="Delivery Report"
          referenceCode={submittedRef}
          receiptEmail={receiptEmail || undefined}
          onReset={resetForm}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormErrorBanner message={errorMsg} />

          <PersonInputField
            label="Driver"
            value={driver}
            onChange={setDriver}
            people={options.people}
            listId="delivery-report-driver"
            placeholder="Select or enter driver name"
          />

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Job Ticket <span className="text-rose-600">*</span>
            </label>
            <select
              required
              value={installTicketId}
              onChange={(e) => setInstallTicketId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-600"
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
              Status <span className="text-rose-600">*</span>
            </label>
            <select
              required
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-600"
            >
              {DELIVERY_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {isIncomplete && (
            <div className="space-y-1 p-3 rounded-xl bg-amber-50 border border-amber-200">
              <label className="block text-xs font-bold text-amber-950">
                Provide Additional Detail <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={additionalDetail}
                onChange={(e) => setAdditionalDetail(e.target.value)}
                placeholder="Explain what was missing, damaged, or refused..."
                className="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>
          )}

          <YesNoToggle
            label="PM Action Required?"
            value={pmActionRequired}
            onChange={setPmActionRequired}
          />

          {pmActionRequired && (
            <div className="space-y-1 p-3 rounded-xl bg-rose-50 border border-rose-200">
              <label className="block text-xs font-bold text-rose-950">
                Remarks (PM Action) <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={2}
                required
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="What does the PM need to follow up on?"
                className="w-full px-3 py-2 rounded-xl border border-rose-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>
          )}

          <PhotoUploadField
            label="Photo of Delivered Material"
            formType="delivery_report"
            files={deliveredPhotos}
            onChange={setDeliveredPhotos}
            required
          />

          <PhotoUploadField
            label="Photo of Signed Delivery Ticket"
            formType="delivery_report"
            files={signedTicketPhotos}
            onChange={setSignedTicketPhotos}
            required
          />

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional delivery notes..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-600"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-800">
              Email for Receipt (Optional)
            </label>
            <input
              type="email"
              value={receiptEmail}
              onChange={(e) => setReceiptEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-rose-600"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white text-sm font-black shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isSubmitting ? 'Submitting...' : 'Submit Delivery Report'}</span>
          </button>
        </form>
      )}
    </PublicFormShell>
  );
}
