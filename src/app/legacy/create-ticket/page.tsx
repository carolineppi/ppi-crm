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

export default function LegacyCreateTicketPage() {
  const [jobs, setJobs] = useState<LegacyPickerOption[]>([]);

  const [selectedJob, setSelectedJob] = useState<LegacyPickerOption | null>(null);
  const [ticketType, setTicketType] = useState('Install');
  const [requestedDate, setRequestedDate] = useState(new Date().toISOString().slice(0, 10));
  const [workShift, setWorkShift] = useState('Day Work');
  const [phasedJob, setPhasedJob] = useState<'Yes' | 'No'>('No');
  const [phaseDetails, setPhaseDetails] = useState('');
  const [instructions, setInstructions] = useState('');
  const [attachments, setAttachments] = useState<FormAttachment[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedTicket, setSavedTicket] = useState(false);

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
      })
      .catch(() => {});
  }, []);

  const resetForm = () => {
    setSelectedJob(null);
    setTicketType('Install');
    setRequestedDate(new Date().toISOString().slice(0, 10));
    setWorkShift('Day Work');
    setPhasedJob('No');
    setPhaseDetails('');
    setInstructions('');
    setAttachments([]);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!selectedJob) return setErrorMsg('Job is required.');
    if (!requestedDate) return setErrorMsg('Requested Date is required.');

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/install-tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: selectedJob.id,
          ticketType,
          requestedInstallDate: requestedDate,
          workShift: workShift === 'Night Work' ? 'night' : 'day',
          siteAccessNotes: [
            phasedJob === 'Yes' ? `Phased Job: ${phaseDetails}` : null,
            instructions.trim() || null,
          ]
            .filter(Boolean)
            .join('\n'),
          attachments,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setErrorMsg(data.error || 'Failed to create ticket.');
      setSavedTicket(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (savedTicket) {
    return (
      <LegacySuccessCard
        title="Ticket Created"
        message={`Created ${ticketType} ticket for ${selectedJob?.label}.`}
        onReset={() => {
          setSavedTicket(false);
          resetForm();
        }}
      />
    );
  }

  return (
    <LegacyFormShell title="Create Ticket">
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
              Ticket Type <span className="text-rose-600">*</span>
            </label>
            <select value={ticketType} onChange={(e) => setTicketType(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white">
              <option value="Install">Install</option>
              <option value="Delivery">Delivery</option>
              <option value="Measurement">Measurement</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">
              Requested Date <span className="text-rose-600">*</span>
            </label>
            <input type="date" value={requestedDate} onChange={(e) => setRequestedDate(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Day or Night Work</label>
            <select value={workShift} onChange={(e) => setWorkShift(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white">
              <option value="Day Work">Day Work</option>
              <option value="Night Work">Night Work</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Phased Job</label>
            <select value={phasedJob} onChange={(e) => setPhasedJob(e.target.value as 'Yes' | 'No')} className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white">
              <option value="No">No</option>
              <option value="Yes">Yes</option>
            </select>
          </div>
        </div>

        {phasedJob === 'Yes' && (
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Phase Details</label>
            <input type="text" value={phaseDetails} onChange={(e) => setPhaseDetails(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
        )}

        <LegacyFileUploadField
          label="WO / Reference Material"
          attachments={attachments}
          onChange={setAttachments}
          onError={setErrorMsg}
        />

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">Instructions</label>
          <textarea rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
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
