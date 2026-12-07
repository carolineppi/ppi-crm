'use client';

import React, { useState } from 'react';
import { API_BASE_URL } from '@/lib/hr/api';

interface Wh347ModalProps {
  wh347ReportData: any;
  onClose: () => void;
}

export default function Wh347Modal({ wh347ReportData, onClose }: Wh347ModalProps) {
  const [wh347ModalTab, setWh347ModalTab] = useState<'official_pdf' | 'summary'>('official_pdf');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  const [submissionSuccess, setSubmissionSuccess] = useState<string | null>(null);
  const [portalConfirmationInput, setPortalConfirmationInput] = useState('');
  const [showConfirmInput, setShowConfirmInput] = useState(false);

  const handleRecordSubmission = async () => {
    if (!portalConfirmationInput.trim()) {
      alert('Please enter a portal confirmation / transaction number.');
      return;
    }
    setIsSubmittingReport(true);
    try {
      if (wh347ReportData?.cp_report_id) {
        await fetch(`${API_BASE_URL}/api/v1/payroll/reports/${wh347ReportData.cp_report_id}/confirm-submission`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            portal_confirmation_number: portalConfirmationInput.trim(),
            submitted_by: 'Jacki (HR)',
            reporting_portal: 'LCPtracker / eComply',
          }),
        });
      }
      setSubmissionSuccess(`âœ“ Successfully recorded portal confirmation '${portalConfirmationInput}'! Status marked as Submitted.`);
      setShowConfirmInput(false);
    } catch (err: any) {
      alert('Failed to record submission confirmation');
    } finally {
      setIsSubmittingReport(false);
    }
  };


  const handleOpenOrDownloadOfficialPdf = (action: 'print' | 'download' = 'print') => {
    if (!wh347ReportData?.pdf_base64) {
      alert('Official government PDF is not available.');
      return;
    }
    const byteCharacters = atob(wh347ReportData.pdf_base64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    if (action === 'download') {
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Official_DOL_WH347_${wh347ReportData.job_number}_${wh347ReportData.week_ending_date}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const pdfWindow = window.open(url, '_blank');
      if (!pdfWindow) {
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `Official_DOL_WH347_${wh347ReportData.job_number}_${wh347ReportData.week_ending_date}.pdf`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-fadeIn font-sans">
      <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full flex flex-col border border-slate-200 overflow-hidden my-auto max-h-[94vh]">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 bg-[#142543] text-white flex justify-between items-start shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#2563EB] text-white">
                OFFICIAL DOL FORM WH-347
              </span>
              <span className="text-[11px] text-slate-300 font-medium">
                OMB Control No. 1235-0008 &bull; Rev. January 2025
              </span>
            </div>
            <h3 className="text-base font-bold text-white mt-1">
              Certified Payroll Compliance Report &amp; Official Form WH-347
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Federal Davis-Bacon and Related Acts (DBRA) / State Prevailing Wage Statement of Compliance
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white font-bold flex items-center justify-center transition"
          >
            &times;
          </button>
        </div>

        {/* Submission Confirmation Banner */}
        {submissionSuccess && (
          <div className="bg-purple-50 border-b border-purple-200 px-6 py-2.5 text-xs text-purple-900 font-bold flex items-center justify-between animate-fadeIn">
            <span>{submissionSuccess}</span>
            <button onClick={() => setSubmissionSuccess(null)} className="text-purple-600 hover:text-purple-900">
              &times;
            </button>
          </div>
        )}

        {/* View Switcher Tabs */}
        <div className="bg-[#F1F4FD] border-b border-slate-200 px-6 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold shadow-xs">
            <button
              onClick={() => setWh347ModalTab('official_pdf')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1.5 ${
                wh347ModalTab === 'official_pdf'
                  ? 'bg-[#2563EB] text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-[#142543]'
              }`}
            >
              <i className="fa-solid fa-file-pdf"></i>
              <span>Official Government Form (DOL WH-347 PDF)</span>
            </button>
            <button
              onClick={() => setWh347ModalTab('summary')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1.5 ${
                wh347ModalTab === 'summary'
                  ? 'bg-[#2563EB] text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-[#142543]'
              }`}
            >
              <i className="fa-solid fa-chart-pie"></i>
              <span>Summary &amp; Statement of Compliance</span>
            </button>
          </div>

          <div className="text-[11px] font-mono text-slate-600">
            Job {wh347ReportData.job_number} &bull; Payroll #{wh347ReportData.payroll_number} &bull; {wh347ReportData.storage_box || 'Box 179'}
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-slate-900 flex-1">
          {wh347ModalTab === 'official_pdf' ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-blue-50/80 border border-blue-200 p-3 rounded-xl text-xs text-blue-900">
                <div className="flex items-center gap-2">
                  <span className="text-base shrink-0">ðŸ›ï¸</span>
                  <span>
                    <strong>Official U.S. DOL WH-347 Document:</strong> Generated on the official federal government template with complete Page 1 (Payroll Schedule) and Page 2 (Statement of Compliance).
                  </span>
                </div>
                <button
                  onClick={() => handleOpenOrDownloadOfficialPdf('print')}
                  className="px-3 py-1 bg-blue-700 hover:bg-blue-600 text-white rounded-lg font-bold text-xs shrink-0 flex items-center gap-1 self-start sm:self-auto shadow-xs"
                >
                  <span>â†— Open Fullscreen / Print</span>
                </button>
              </div>

              {wh347ReportData.pdf_base64 ? (
                <div className="rounded-xl overflow-hidden border border-slate-300 shadow-inner bg-slate-200">
                  <iframe
                    src={`data:application/pdf;base64,${wh347ReportData.pdf_base64}#toolbar=1`}
                    className="w-full h-[580px] bg-slate-100"
                    title="Official US DOL Form WH-347 PDF"
                  />
                </div>
              ) : (
                <div className="text-center py-20 text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-300">
                  Loading official government PDF...
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Project & Contractor Info Card */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Contractor / Employer</div>
                  <div className="font-bold text-slate-900 mt-0.5">{wh347ReportData.contractor_name}</div>
                  <div className="text-[10px] text-slate-500">Subcontractor / Prime</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Project &amp; Job #</div>
                  <div className="font-bold text-slate-900 mt-0.5">{wh347ReportData.job_name}</div>
                  <div className="font-mono text-blue-700 font-bold text-[11px]">#{wh347ReportData.job_number}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Payroll # &amp; Week Ending</div>
                  <div className="font-bold text-slate-900 mt-0.5">Payroll #{wh347ReportData.payroll_number}</div>
                  <div className="font-mono text-slate-700 font-medium text-[11px]">Week Ending: {wh347ReportData.week_ending_date}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Paper Storage Box</div>
                  <div className="font-mono font-black text-slate-900 mt-0.5 bg-white border border-slate-300 px-2 py-0.5 rounded inline-block">
                    {wh347ReportData.storage_box || 'Box 179'}
                  </div>
                  <div className="text-[10px] text-slate-400">Closeout folder archive</div>
                </div>
              </div>

              {/* Certified Employee Table */}
              <div>
                <h4 className="text-xs font-bold text-slate-800 mb-2 flex items-center justify-between">
                  <span>Certified Payroll Workers &amp; Hours Summary</span>
                  <span className="text-[11px] font-mono text-slate-500">
                    Total Hours: {wh347ReportData.total_project_hours.toFixed(2)}h &bull; Total Gross: ${wh347ReportData.total_project_gross.toFixed(2)}
                  </span>
                </h4>
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                      <tr>
                        <th className="py-2.5 px-3">Employee Name</th>
                        <th className="py-2.5 px-3">SSN (Last 4)</th>
                        <th className="py-2.5 px-3">Classification</th>
                        <th className="py-2.5 px-3 text-right">Straight Hrs</th>
                        <th className="py-2.5 px-3 text-right">OT Hrs</th>
                        <th className="py-2.5 px-3 text-right">Base Rate</th>
                        <th className="py-2.5 px-3 text-right">Fringe Rate</th>
                        <th className="py-2.5 px-3 text-right">Project Gross</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {wh347ReportData.employees?.map((emp: any, eIdx: number) => (
                        <tr key={eIdx} className="hover:bg-slate-50/80">
                          <td className="py-2 px-3 font-sans font-bold text-slate-900">{emp.name}</td>
                          <td className="py-2 px-3 text-slate-500">***-**-{emp.ssn_last_4}</td>
                          <td className="py-2 px-3 font-sans text-slate-700 font-medium">{emp.work_classification}</td>
                          <td className="py-2 px-3 text-right text-slate-800">{emp.total_straight_hours.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right text-slate-800">{emp.total_ot_hours.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right text-emerald-700 font-bold">${emp.base_hourly_rate.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right text-indigo-700 font-bold">${emp.fringe_hourly_rate.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right font-black text-slate-900">${emp.gross_earnings_this_project.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 border-t border-slate-200 font-mono font-bold text-xs">
                      <tr>
                        <td colSpan={3} className="py-2.5 px-3 text-slate-800 font-sans">Project Totals</td>
                        <td className="py-2.5 px-3 text-right text-slate-900">
                          {wh347ReportData.employees?.reduce((s: number, e: any) => s + e.total_straight_hours, 0).toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-900">
                          {wh347ReportData.employees?.reduce((s: number, e: any) => s + e.total_ot_hours, 0).toFixed(2)}
                        </td>
                        <td colSpan={2}></td>
                        <td className="py-2.5 px-3 text-right text-emerald-800 text-sm font-black">
                          ${wh347ReportData.total_project_gross.toFixed(2)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Official Statement of Compliance */}
              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-2 text-xs text-amber-950">
                <div className="font-bold flex items-center gap-1.5 text-amber-900">
                  <span>âš–ï¸</span>
                  <span>Statement of Compliance (Davis-Bacon Act Certification)</span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-700 italic border-l-2 border-amber-500 pl-3 py-1">
                  &ldquo;{wh347ReportData.statement_of_compliance?.compliance_clause}&rdquo;
                </p>
                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-amber-200/80 text-[11px]">
                  <div>
                    <span className="font-bold text-amber-950">Fringe Benefit Status: </span>
                    <span className="text-slate-800">{wh347ReportData.statement_of_compliance?.fringe_clause}</span>
                  </div>
                  <div className="font-medium text-slate-600">
                    Signatory: <strong className="text-slate-900">Payroll Director</strong> (Authorized Representative)
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-slate-500">
            Official DOL Form WH-347 &bull; Ready for LCPtracker / eComply portals
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!showConfirmInput ? (
              <button
                onClick={() => setShowConfirmInput(true)}
                className="px-3.5 py-2 bg-purple-700 hover:bg-purple-600 text-white rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-1.5"
                title="Record official electronic submission to agency portal (LCPtracker, eMars, B2Gnow)"
              >
                <span>ðŸš€</span>
                <span>Confirm Portal Submission</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 bg-purple-50 p-1 rounded-lg border border-purple-300">
                <input
                  type="text"
                  placeholder="Portal Confirmation # (e.g. LCP-9021)"
                  value={portalConfirmationInput}
                  onChange={(e) => setPortalConfirmationInput(e.target.value)}
                  className="bg-white border border-purple-400 rounded px-2 py-1 text-xs font-mono text-purple-900 focus:outline-none w-48"
                />
                <button
                  onClick={handleRecordSubmission}
                  disabled={isSubmittingReport}
                  className="px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded"
                >
                  Save
                </button>
                <button
                  onClick={() => setShowConfirmInput(false)}
                  className="px-2 py-1 bg-slate-200 text-slate-700 text-xs rounded"
                >
                  Cancel
                </button>
              </div>
            )}

            <button
              onClick={() => {
                if (wh347ReportData.portal_csv) {
                  const blob = new Blob([wh347ReportData.portal_csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.setAttribute('download', `WH347_Portal_${wh347ReportData.job_number}_${wh347ReportData.week_ending_date}.csv`);
                  document.body.appendChild(link);
                  link.click();
                  document.body.removeChild(link);
                }
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-1.5"
              title="Download standard 12-column CSV formatted for LCPtracker and eComply"
            >
              <span>ðŸ“¥</span>
              <span>Download Portal CSV</span>
            </button>

            <button
              onClick={() => handleOpenOrDownloadOfficialPdf('download')}
              className="px-3.5 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-2"
              title="Download the official 2-page filled U.S. DOL Form WH-347 PDF"
            >
              <i className="fa-solid fa-download"></i>
              <span>Download Official WH-347 (PDF)</span>
            </button>

            <button
              onClick={() => handleOpenOrDownloadOfficialPdf('print')}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-[#142543] border border-slate-200 rounded-lg text-xs font-bold transition shadow-xs flex items-center gap-2"
              title="Open official government Form WH-347 in print-ready native PDF format"
            >
              <i className="fa-solid fa-print"></i>
              <span>Print Official WH-347 PDF</span>
            </button>

            <button
              onClick={onClose}
              className="px-3.5 py-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50 bg-white transition shadow-xs"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
