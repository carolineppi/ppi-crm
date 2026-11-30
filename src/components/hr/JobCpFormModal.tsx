'use client';

import React, { useEffect, useState } from 'react';
import {
  CpFormPayload,
  CpFormType,
  CpWorkerRow,
  generatePaLlc25Pdf,
  generatePortalCsv,
  generateSummarySheetPdf,
  generateVaDoliPdf,
  generateWh347Pdf,
  getFormDisplayLabel,
  normalizeFormType,
} from '@/lib/hr/cpPdfGenerator';

interface JobCpFormModalProps {
  jobId: string;
  onClose: () => void;
  onSaved?: () => void;
}

export default function JobCpFormModal({ jobId, onClose, onSaved }: JobCpFormModalProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [formType, setFormType] = useState<CpFormType>('WH-347');
  const [weekEnding, setWeekEnding] = useState(new Date().toISOString().slice(0, 10));
  const [payrollNumber, setPayrollNumber] = useState(1);
  const [signatoryName, setSignatoryName] = useState('Jacqueline Logan');
  const [signatoryTitle, setSignatoryTitle] = useState('HR & Payroll Administrator');
  const [workers, setWorkers] = useState<CpWorkerRow[]>([]);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/hr/jobs/${jobId}/cp-form-data`);
        const json = await res.json();
        setData(json);
        setFormType(normalizeFormType(json.compliance?.required_form));
        setPayrollNumber(json.next_payroll_number || 1);
        setWorkers(json.workers || []);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [jobId]);

  async function fetchTemplateBytes(url: string): Promise<Uint8Array> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load PDF template: ${url}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async function handleGenerate(downloadKind: 'form' | 'summary' | 'csv') {
    if (!data?.job) return;
    setGenerating(true);
    try {
      const endDate = new Date(`${weekEnding}T12:00:00Z`);
      const startDate = new Date(endDate);
      startDate.setUTCDate(startDate.getUTCDate() - 6);
      const periodStart = startDate.toISOString().slice(0, 10);

      const payload: CpFormPayload = {
        form_type: formType,
        job_id: jobId,
        job_number: data.job.job_number || '',
        job_name: data.job.job_name || '',
        project_location: data.job.address || '',
        wage_determination_no: data.compliance?.wage_determination_number || '',
        payroll_number: payrollNumber,
        period_start: periodStart,
        week_ending_date: weekEnding,
        contractor_name: 'Partition Plus Inc.',
        contractor_address: '7180 Troy Hill Dr, Suite A, Elkridge, MD 21075',
        is_subcontractor: true,
        prime_contractor_name: data.job.general_contractor || '',
        awarding_entity: data.compliance?.awarding_entity || '',
        workers,
        signatory_name: signatoryName,
        signatory_title: signatoryTitle,
        signature_date: new Date().toISOString().slice(0, 10),
        additional_remarks: data.compliance?.notes || '',
      };

      const totalHours = workers.reduce((s, w) => s + w.total_straight_hours + w.total_ot_hours, 0);
      const totalGrossPay = workers.reduce((s, w) => s + w.gross_earnings_this_project, 0);

      if (downloadKind === 'csv') {
        const csv = generatePortalCsv(payload);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${data.job.job_number}_CP_Payroll_${payrollNumber}.csv`;
        a.click();
        URL.revokeObjectURL(url);

        await fetch(`/api/hr/jobs/${jobId}/cp-reports`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            job_number: data.job.job_number,
            job_name: data.job.job_name,
            period_end: weekEnding,
            payroll_number: payrollNumber,
            report_type: 'PORTAL_CSV',
            status: 'generated',
            total_workers: workers.length,
            total_hours: totalHours,
            total_gross_pay: totalGrossPay,
            csv_export_content: csv,
          }),
        });
      } else {
        let pdfBytes: Uint8Array;
        if (downloadKind === 'summary') {
          pdfBytes = await generateSummarySheetPdf(payload);
        } else if (formType === 'PA-LLC25') {
          const tpl = await fetchTemplateBytes('/forms/pa_llc25_template.pdf');
          pdfBytes = await generatePaLlc25Pdf(payload, tpl);
        } else if (formType === 'VA-DOLI') {
          const tpl = await fetchTemplateBytes('/forms/va_doli_template.pdf');
          pdfBytes = await generateVaDoliPdf(payload, tpl);
        } else {
          const tpl = await fetchTemplateBytes('/forms/wh347_template.pdf');
          pdfBytes = await generateWh347Pdf(payload, tpl);
        }

        const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${data.job.job_number}_${downloadKind === 'summary' ? 'Summary' : formType}_No${payrollNumber}.pdf`;
        a.click();
        URL.revokeObjectURL(url);

        await fetch(`/api/hr/jobs/${jobId}/cp-reports`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            job_number: data.job.job_number,
            job_name: data.job.job_name,
            period_end: weekEnding,
            payroll_number: payrollNumber,
            report_type: downloadKind === 'summary' ? 'SUMMARY' : formType,
            status: 'generated',
            total_workers: workers.length,
            total_hours: totalHours,
            total_gross_pay: totalGrossPay,
          }),
        });
      }

      if (onSaved) onSaved();
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Certified Payroll Form Generator
            </h2>
            {data?.job && (
              <p className="text-sm text-slate-600">
                {data.job.job_number} &mdash; {data.job.job_name}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 text-lg font-bold px-2"
          >
            &times;
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-slate-500">Loading job payroll form data...</div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Form Type</label>
                <select
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as CpFormType)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="WH-347">Federal WH-347</option>
                  <option value="PA_LLC_25">PA LLC-25</option>
                  <option value="VA_DOLI">VA DOLI</option>
                  <option value="PORTAL_CSV">Portal CSV</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Payroll #</label>
                <input
                  type="number"
                  value={payrollNumber}
                  onChange={(e) => setPayrollNumber(parseInt(e.target.value || '1', 10))}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Week Ending</label>
                <input
                  type="date"
                  value={weekEnding}
                  onChange={(e) => setWeekEnding(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Signatory</label>
                <input
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold text-slate-800">
                  Workers Included ({workers.length})
                </h3>
                <span className="text-xs text-slate-500">
                  Selected Form: {getFormDisplayLabel(formType)}
                </span>
              </div>
              {workers.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  No saved payroll round items found for this job yet. Save a payroll round in TSheets Sync &amp; Calculator first, or generate a blank/No-Work compliance sheet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2">Worker</th>
                        <th className="py-2">Trade</th>
                        <th className="py-2 text-right">ST Hrs</th>
                        <th className="py-2 text-right">OT Hrs</th>
                        <th className="py-2 text-right">Base Rate</th>
                        <th className="py-2 text-right">Gross</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {workers.map((w, i) => (
                        <tr key={i}>
                          <td className="py-2 font-medium text-slate-800">{w.name}</td>
                          <td className="py-2 text-slate-600">{w.work_classification}</td>
                          <td className="py-2 text-right">{w.total_straight_hours.toFixed(2)}</td>
                          <td className="py-2 text-right">{w.total_ot_hours.toFixed(2)}</td>
                          <td className="py-2 text-right">${w.base_hourly_rate.toFixed(2)}</td>
                          <td className="py-2 text-right font-semibold">${w.gross_earnings_this_project.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate('csv')}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Export Portal CSV
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate('summary')}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900"
              >
                Download Summary PDF
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate('form')}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
              >
                {generating ? 'Generating...' : `Generate ${getFormDisplayLabel(formType)} PDF`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
