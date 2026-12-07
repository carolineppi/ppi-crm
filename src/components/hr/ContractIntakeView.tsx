'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { scanContractOcr } from '@/lib/hr/ocrClient';

interface MasterJobOption {
  id: string;
  job_number: string;
  job_name: string;
  address?: string;
  is_certified?: boolean | null;
  is_active?: boolean | null;
}

export default function ContractIntakeView() {
  const [jobs, setJobs] = useState<MasterJobOption[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [contractFile, setContractFile] = useState<File | null>(null);
  const [isScanningContract, setIsScanningContract] = useState(false);
  const [contractScanResult, setContractScanResult] = useState<any | null>(null);
  const [contractScanError, setContractScanError] = useState<string | null>(null);
  const [contractCurrentPageIndex, setContractCurrentPageIndex] = useState<number>(0);
  const [contractZoomLevel, setContractZoomLevel] = useState<number>(1);
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  const [hoveredHighlightId, setHoveredHighlightId] = useState<string | null>(null);
  const [showRawTextModal, setShowRawTextModal] = useState(false);

  const [intakeJobNumber, setIntakeJobNumber] = useState('');
  const [intakeJobName, setIntakeJobName] = useState('');
  const [intakeAddress, setIntakeAddress] = useState('');
  const [intakeIsCertified, setIntakeIsCertified] = useState(false);
  const [isSavingNewJob, setIsSavingNewJob] = useState(false);
  const [jobSavedSuccess, setJobSavedSuccess] = useState(false);

  const loadJobs = () => {
    fetch('/api/hr/jobs?limit=8000')
      .then((r) => r.json())
      .then((d) => setJobs(d.jobs || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const handleContractUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    setContractFile(file);
    setIsScanningContract(true);
    setContractScanError(null);
    setJobSavedSuccess(false);

    try {
      const data = await scanContractOcr(file);
      setContractScanResult(data);
      setContractCurrentPageIndex(0);
      setContractZoomLevel(1);
      setActiveHighlightId(null);
      setHoveredHighlightId(null);

      const clientMatched = data.detected_job_number
        ? jobs.find(
            (j) =>
              j.job_number &&
              j.job_number.toLowerCase() === String(data.detected_job_number).toLowerCase()
          )
        : undefined;
      const resolvedMatch = data.matched_job || clientMatched || null;

      if (resolvedMatch?.id) {
        setSelectedJobId(resolvedMatch.id);
      }
      setIntakeJobNumber(resolvedMatch?.job_number || data.detected_job_number || '');
      if (resolvedMatch?.job_name) {
        setIntakeJobName(resolvedMatch.job_name);
      } else if (data.detected_general_contractor) {
        setIntakeJobName(
          `${data.detected_general_contractor} - ${data.detected_job_number || 'Project'}`
        );
      }
      if (resolvedMatch?.address || data.detected_address) {
        setIntakeAddress(resolvedMatch?.address || data.detected_address || '');
      }
      setIntakeIsCertified(
        resolvedMatch?.is_certified !== undefined && resolvedMatch?.is_certified !== null
          ? Boolean(resolvedMatch.is_certified)
          : Boolean(data.is_certified_recommended)
      );
    } catch (err: any) {
      console.error('Contract scan failed:', err);
      setContractScanError(
        err?.message ||
          'Local RapidOCR contract scanner failed. Ensure "Partition Plus Payroll OCR" is running on http://127.0.0.1:8000.'
      );
    } finally {
      setIsScanningContract(false);
      e.target.value = '';
    }
  };

  const handleSaveIntakeJob = async () => {
    if (!intakeJobNumber.trim()) return;
    setIsSavingNewJob(true);
    setContractScanError(null);
    setJobSavedSuccess(false);
    try {
      const res = await fetch('/api/hr/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_number: intakeJobNumber.trim().toUpperCase(),
          job_name: intakeJobName.trim() || 'New Commercial Project',
          address: intakeAddress.trim(),
          is_certified: intakeIsCertified,
          is_active: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save job to CRM');
      }

      const targetId = data.job?.id || selectedJobId;
      if (targetId && contractScanResult) {
        await fetch(`/api/hr/jobs/${targetId}/rates`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            compliance_profile: {
              wage_determination_number:
                contractScanResult.wage_determination_number || null,
              jurisdiction: contractScanResult.jurisdiction || 'Federal',
              required_form: contractScanResult.required_form || 'WH-347',
              reporting_portal: contractScanResult.reporting_portal || null,
              notes: contractScanResult.notes || null,
            },
            schedules: (contractScanResult.wage_rates || []).map((wr: any) => ({
              trade_name: wr.trade || 'Carpenter',
              base_hourly_rate: Number(wr.base_rate || 0),
              fringe_rate: Number(wr.fringe_rate || 0),
            })),
          }),
        }).catch(() => {});
      }

      setJobSavedSuccess(true);
      loadJobs();
    } catch (err: any) {
      console.error('Failed to save contract job:', err);
      setContractScanError(err?.message || 'Error saving scanned contract');
    } finally {
      setIsSavingNewJob(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-[calc(100vh-120px)] rounded-2xl overflow-hidden bg-slate-900 text-white font-sans border border-slate-800 shadow-lg">
      {/* Top Bar for Contract Intake */}
      <div className="bg-slate-950/80 border-b border-slate-800 px-6 py-3 shrink-0 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/hr"
            className="text-xs font-bold text-slate-400 hover:text-white transition mr-1"
          >
            &larr; HR Overview
          </Link>
          <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-base">
            📋
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black text-white">
                Contract &amp; NTP Risk Inspector (RapidOCR)
              </h2>
              {contractScanResult && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                  {contractScanResult.filename || contractFile?.name} (
                  {contractScanResult.pages?.length ||
                    contractScanResult.page_count ||
                    1}{' '}
                  pages)
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              Side-by-side verification: Click any clause, insurance overage, or wage rate to jump directly to its highlight on the document.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition shadow flex items-center gap-1.5">
            <span>+ Upload New Contract</span>
            <input
              type="file"
              accept="application/pdf,image/*"
              onChange={handleContractUpload}
              className="hidden"
            />
          </label>

          {contractScanResult && (
            <button
              type="button"
              onClick={() => {
                setContractScanResult(null);
                setContractFile(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {contractScanError && (
        <div className="bg-rose-950/80 border-b border-rose-800 text-rose-200 px-6 py-2.5 text-xs flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <span>⚠️</span>
            <span>{contractScanError}</span>
          </div>
          <button
            type="button"
            onClick={() => setContractScanError(null)}
            className="text-rose-400 hover:text-white font-bold text-sm"
          >
            &times;
          </button>
        </div>
      )}

      {isScanningContract && (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center bg-slate-900">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
          <h3 className="text-base font-bold text-white">
            Analyzing Contract Clauses &amp; Wage Schedules...
          </h3>
          <p className="text-xs text-slate-400 mt-1 max-w-md">
            Rendering visual pages, inspecting insurance limits against company baselines, and pinpointing clause coordinates via local RapidOCR.
          </p>
        </div>
      )}

      {!contractScanResult && !isScanningContract && (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center bg-slate-900">
          <div className="max-w-md w-full border-2 border-dashed border-slate-700 rounded-3xl p-10 bg-slate-800/40 hover:border-blue-500 transition">
            <div className="w-16 h-16 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center text-3xl mx-auto mb-4">
              📋
            </div>
            <h3 className="text-base font-bold text-white">
              Upload Subcontract or Notice to Proceed (NTP)
            </h3>
            <p className="text-xs text-slate-400 mt-2 mb-6 leading-relaxed">
              Requires Jaci&apos;s Local RapidOCR Python Companion running on http://127.0.0.1:8000. The engine renders original PDF pages and highlights critical legal clauses, safety mandates, prevailing wage clauses, and insurance overages alongside your analysis.
            </p>
            <label className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition shadow-lg inline-flex items-center gap-2">
              <span>Select Contract Document (PDF / Image)</span>
              <input
                type="file"
                accept="application/pdf,image/*"
                onChange={handleContractUpload}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}

      {contractScanResult && !isScanningContract && (
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden max-h-[82vh]">
          {/* LEFT PANE: HIGH RESOLUTION PDF VIEWER WITH VISUAL HIGHLIGHTS */}
          <div className="w-full lg:w-1/2 flex flex-col bg-slate-950 border-r border-slate-800 relative select-none">
            {/* PDF Viewer Header Toolbar */}
            <div className="bg-slate-900/90 border-b border-slate-800 px-4 py-2 flex items-center justify-between text-xs shrink-0 z-10">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                  Page
                </span>
                <div className="flex items-center gap-1 bg-slate-800 rounded px-2 py-0.5 border border-slate-700 font-mono">
                  <button
                    type="button"
                    onClick={() => setContractCurrentPageIndex((p) => Math.max(0, p - 1))}
                    disabled={contractCurrentPageIndex === 0}
                    className="text-slate-400 hover:text-white disabled:opacity-30 font-bold px-1"
                  >
                    &larr;
                  </button>
                  <span className="text-white font-bold text-xs px-1">
                    {contractCurrentPageIndex + 1} /{' '}
                    {contractScanResult.pages?.length ||
                      contractScanResult.page_count ||
                      1}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setContractCurrentPageIndex((p) =>
                        Math.min((contractScanResult.pages?.length || 1) - 1, p + 1)
                      )
                    }
                    disabled={
                      contractCurrentPageIndex >=
                      (contractScanResult.pages?.length || 1) - 1
                    }
                    className="text-slate-400 hover:text-white disabled:opacity-30 font-bold px-1"
                  >
                    &rarr;
                  </button>
                </div>
              </div>

              {/* Highlights Indicator & Zoom Controls */}
              <div className="flex items-center gap-2">
                {(contractScanResult.raw_text || contractScanResult.preview_text) && (
                  <button
                    type="button"
                    onClick={() => setShowRawTextModal(true)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded text-[11px] font-medium border border-slate-700 transition"
                  >
                    View OCR Text
                  </button>
                )}
                <span className="text-[10px] bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 rounded-full hidden sm:flex items-center gap-1 font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
                  <span>Interactive Highlights Active</span>
                </span>

                <div className="flex items-center gap-1 bg-slate-800 rounded px-2 py-0.5 border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setContractZoomLevel((z) => Math.max(0.6, z - 0.15))}
                    className="hover:text-white px-1.5 font-bold text-slate-300"
                    title="Zoom Out"
                  >
                    -
                  </button>
                  <span className="text-[10px] font-mono text-slate-400">
                    {Math.round(contractZoomLevel * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setContractZoomLevel((z) => Math.min(2.2, z + 0.15))}
                    className="hover:text-white px-1.5 font-bold text-slate-300"
                    title="Zoom In"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => setContractZoomLevel(1)}
                    className="text-[10px] text-blue-400 hover:text-blue-300 ml-1 font-bold"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            {/* PDF Canvas Area */}
            <div className="flex-1 overflow-auto flex items-center justify-center p-4 bg-slate-950">
              <div
                className="border border-slate-700/80 rounded-lg shadow-2xl overflow-visible bg-white transition-transform duration-150 origin-center relative inline-block"
                style={{ transform: `scale(${contractZoomLevel})` }}
              >
                {contractScanResult.pages &&
                contractScanResult.pages[contractCurrentPageIndex] ? (
                  <div className="relative inline-block leading-none select-none">
                    <img
                      src={contractScanResult.pages[contractCurrentPageIndex]}
                      alt={`Contract Page ${contractCurrentPageIndex + 1}`}
                      className="max-h-[76vh] w-auto max-w-full object-contain block select-none"
                    />

                    {/* RENDER DYNAMIC BOUNDING BOX OVERLAYS */}
                    {(() => {
                      const itemsOnPage: Array<{
                        id: string;
                        label: string;
                        category: string;
                        bbox: number[];
                        color: 'rose' | 'amber' | 'blue' | 'emerald';
                      }> = [];

                      (contractScanResult.critical_flags || []).forEach((flag: any) => {
                        (flag.locations || []).forEach((loc: any) => {
                          if (
                            loc.page_index === contractCurrentPageIndex &&
                            loc.bbox?.length === 4
                          ) {
                            itemsOnPage.push({
                              id: flag.id || flag.label,
                              label: flag.badge || flag.label,
                              category: flag.category,
                              bbox: loc.bbox,
                              color:
                                flag.severity === 'CRITICAL'
                                  ? 'rose'
                                  : flag.severity === 'HIGH'
                                    ? 'amber'
                                    : 'blue',
                            });
                          }
                        });
                      });

                      (contractScanResult.insurance_analysis?.overages || []).forEach(
                        (ov: any) => {
                          (ov.locations || []).forEach((loc: any) => {
                            if (
                              loc.page_index === contractCurrentPageIndex &&
                              loc.bbox?.length === 4
                            ) {
                              itemsOnPage.push({
                                id: ov.id || ov.policy,
                                label: `Limit Overage (${ov.required})`,
                                category: 'Insurance',
                                bbox: loc.bbox,
                                color: 'rose',
                              });
                            }
                          });
                        }
                      );

                      (contractScanResult.prevailing_wage_clauses || []).forEach(
                        (cl: any) => {
                          (cl.locations || []).forEach((loc: any) => {
                            if (
                              loc.page_index === contractCurrentPageIndex &&
                              loc.bbox?.length === 4
                            ) {
                              itemsOnPage.push({
                                id: cl.id || cl.label,
                                label: cl.label,
                                category: 'Prevailing Wage',
                                bbox: loc.bbox,
                                color: 'emerald',
                              });
                            }
                          });
                        }
                      );

                      const ops = contractScanResult.operations || {};
                      const opEntries = [
                        { locs: ops.bond_locations, id: 'bond', label: 'Bond Required', color: 'amber' as const },
                        { locs: ops.protect_locations, id: 'protect', label: 'Protect Work', color: 'blue' as const },
                        { locs: ops.chalking_locations, id: 'chalking', label: 'Layout Chalking', color: 'blue' as const },
                        { locs: ops.storage_locations, id: 'storage', label: 'Material Storage', color: 'blue' as const },
                        { locs: ops.night_locations, id: 'night', label: 'Night Shift', color: 'amber' as const },
                        { locs: ops.phasing_locations, id: 'phasing', label: 'Project Phasing', color: 'blue' as const },
                        { locs: ops.mbe_locations, id: 'mbe', label: 'MBE Goal', color: 'emerald' as const },
                      ];
                      opEntries.forEach((op) => {
                        (op.locs || []).forEach((loc: any) => {
                          if (
                            loc.page_index === contractCurrentPageIndex &&
                            loc.bbox?.length === 4
                          ) {
                            itemsOnPage.push({
                              id: op.id,
                              label: op.label,
                              category: 'Operations',
                              bbox: loc.bbox,
                              color: op.color,
                            });
                          }
                        });
                      });

                      (contractScanResult.price_locations || []).forEach((loc: any) => {
                        if (
                          loc.page_index === contractCurrentPageIndex &&
                          loc.bbox?.length === 4
                        ) {
                          itemsOnPage.push({
                            id: 'subcontract_price',
                            label: `Price: ${contractScanResult.subcontract_price}`,
                            category: 'Price',
                            bbox: loc.bbox,
                            color: 'emerald',
                          });
                        }
                      });

                      (contractScanResult.job_number_locations || []).forEach((loc: any) => {
                        if (
                          loc.page_index === contractCurrentPageIndex &&
                          loc.bbox?.length === 4
                        ) {
                          itemsOnPage.push({
                            id: 'detected_job_number',
                            label: `Job #: ${contractScanResult.detected_job_number || loc.text || 'Detected'}`,
                            category: 'Job Number',
                            bbox: loc.bbox,
                            color: 'blue',
                          });
                        }
                      });

                      (contractScanResult.gc_locations || []).forEach((loc: any) => {
                        if (
                          loc.page_index === contractCurrentPageIndex &&
                          loc.bbox?.length === 4
                        ) {
                          itemsOnPage.push({
                            id: 'detected_gc',
                            label: `GC: ${contractScanResult.detected_general_contractor || loc.text || 'Detected'}`,
                            category: 'General Contractor',
                            bbox: loc.bbox,
                            color: 'blue',
                          });
                        }
                      });

                      (contractScanResult.scope_locations || []).forEach((loc: any) => {
                        if (
                          loc.page_index === contractCurrentPageIndex &&
                          loc.bbox?.length === 4
                        ) {
                          itemsOnPage.push({
                            id: 'scope_summary',
                            label: 'Scope of Work',
                            category: 'Scope',
                            bbox: loc.bbox,
                            color: 'emerald',
                          });
                        }
                      });

                      (contractScanResult.working_hours_locations || []).forEach((loc: any) => {
                        if (
                          loc.page_index === contractCurrentPageIndex &&
                          loc.bbox?.length === 4
                        ) {
                          itemsOnPage.push({
                            id: 'working_hours',
                            label: 'Working Hours',
                            category: 'Operations',
                            bbox: loc.bbox,
                            color: 'amber',
                          });
                        }
                      });

                      return itemsOnPage.map((item, bIdx) => {
                        const [x0, y0, x1, y1] = item.bbox;
                        const isHovered = hoveredHighlightId === item.id;
                        const isActive = activeHighlightId === item.id;

                        const leftPct = `${Math.max(0, Math.min(100, x0 * 100))}%`;
                        const topPct = `${Math.max(0, Math.min(100, y0 * 100))}%`;
                        const widthPct = `${Math.max(1.5, Math.min(100, (x1 - x0) * 100))}%`;
                        const heightPct = `${Math.max(1.2, Math.min(100, (y1 - y0) * 100))}%`;

                        const colorClasses =
                          item.color === 'rose'
                            ? 'border-rose-500 bg-rose-500/25 hover:bg-rose-500/40 text-rose-300'
                            : item.color === 'amber'
                              ? 'border-amber-500 bg-amber-500/25 hover:bg-amber-500/40 text-amber-300'
                              : item.color === 'emerald'
                                ? 'border-emerald-500 bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-300'
                                : 'border-blue-500 bg-blue-500/25 hover:bg-blue-500/40 text-blue-300';

                        const activeBorder =
                          isActive || isHovered
                            ? 'ring-4 ring-white/80 shadow-2xl scale-[1.02] z-30'
                            : 'z-20';

                        return (
                          <div
                            key={`contract-bbox-${bIdx}`}
                            onClick={() => {
                              setActiveHighlightId(item.id);
                              const target = document.getElementById(`clause-card-${item.id}`);
                              if (target) {
                                target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                              }
                            }}
                            onMouseEnter={() => setHoveredHighlightId(item.id)}
                            onMouseLeave={() => setHoveredHighlightId(null)}
                            style={{
                              left: leftPct,
                              top: topPct,
                              width: widthPct,
                              height: heightPct,
                              minWidth: '32px',
                              minHeight: '18px',
                            }}
                            title={`${item.label} (${item.category})`}
                            className={`absolute border-2 rounded-sm transition-all duration-150 cursor-pointer pointer-events-auto ${colorClasses} ${activeBorder}`}
                          >
                            <span
                              className={`absolute -top-3.5 left-0 text-[8px] font-black uppercase px-1 py-0.5 rounded shadow leading-none font-mono whitespace-nowrap pointer-events-none ${
                                item.color === 'rose'
                                  ? 'bg-rose-600 text-white'
                                  : item.color === 'amber'
                                    ? 'bg-amber-600 text-white'
                                    : item.color === 'emerald'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-blue-600 text-white'
                              }`}
                            >
                              {item.label}
                            </span>
                          </div>
                        );
                      });
                    })()}
                  </div>
                ) : (
                  <div className="p-12 text-center text-xs text-slate-500 font-mono">
                    No rendered image available for this page.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT PANE: CONTRACT SUMMARY, RISK AUDIT & INTAKE FORM */}
          <div className="w-full lg:w-1/2 flex flex-col overflow-y-auto bg-slate-900 p-6 space-y-6">
            {/* 1. Header Scope & Compensation Card */}
            <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-5 shadow-lg space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-3 border-b border-slate-700/60">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-xs bg-blue-900/60 text-blue-300 px-2 py-0.5 rounded border border-blue-700/80">
                      {contractScanResult.detected_job_number || 'Job # Pending'}
                    </span>
                    <span className="text-xs text-slate-400">
                      {contractScanResult.filename}
                    </span>
                  </div>
                  <h3 className="text-base font-black text-white mt-1">
                    {contractScanResult.detected_general_contractor
                      ? `${contractScanResult.detected_general_contractor} Subcontract`
                      : 'Subcontract Agreement Summary'}
                  </h3>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {contractScanResult.ai_verified && (
                    <div className="px-2.5 py-1 rounded-xl bg-purple-950/80 border border-purple-600/90 text-purple-300 text-[10px] font-bold flex items-center gap-1 shadow-sm">
                      <span>✨</span>
                      <span>AI Context Verified</span>
                    </div>
                  )}
                  {(contractScanResult.matched_job?.is_certified ?? contractScanResult.is_certified_recommended) ? (
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-950 border border-emerald-600 text-emerald-300 text-xs font-black flex items-center gap-1.5 shadow-sm">
                      <span>🏛️</span>
                      <span>CERTIFIED PAYROLL (Prevailing Wage)</span>
                    </div>
                  ) : (
                    <div className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold">
                      Standard Commercial Job
                    </div>
                  )}
                </div>
              </div>

              {/* Matched Master Job Banner */}
              {(() => {
                const mj =
                  contractScanResult.matched_job ||
                  jobs.find((j) => j.id === selectedJobId) ||
                  null;
                if (mj) {
                  return (
                    <div className="bg-slate-900/90 border border-emerald-700/70 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                            ✓ Matched CRM Master Job
                          </span>
                          {contractScanResult.match_reason && (
                            <span className="text-[10px] font-mono text-slate-400">
                              ({contractScanResult.match_reason})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs bg-blue-900/70 text-blue-200 px-2 py-0.5 rounded border border-blue-700">
                            {mj.job_number}
                          </span>
                          <span className="text-sm font-bold text-white truncate">
                            {mj.job_name || 'Unnamed Project'}
                          </span>
                        </div>
                        {mj.address && (
                          <div className="text-[11px] text-slate-400 truncate">
                            📍 {mj.address}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        {mj.is_certified ? (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-950 border border-emerald-600 text-emerald-300 text-[11px] font-bold">
                            🏛️ Certified Payroll
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-600 text-slate-300 text-[11px] font-semibold">
                            Standard Job
                          </span>
                        )}
                        <span
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                            mj.is_active === false
                              ? 'bg-slate-800 border-slate-700 text-slate-400'
                              : 'bg-blue-950/70 border-blue-700 text-blue-300'
                          }`}
                        >
                          {mj.is_active === false ? 'Historical' : 'Active'}
                        </span>
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="bg-amber-950/30 border border-amber-800/60 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-amber-200 font-semibold">
                      No existing CRM Master Job matched automatically — review or save below.
                    </span>
                    <span className="text-[10px] font-mono text-amber-300">
                      {contractScanResult.detected_job_number || 'New Job'}
                    </span>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  id="clause-card-subcontract_price"
                  onClick={() => {
                    const loc = contractScanResult.price_locations?.[0];
                    if (loc && loc.page_index !== undefined) {
                      setContractCurrentPageIndex(loc.page_index);
                      setActiveHighlightId('subcontract_price');
                    }
                  }}
                  className="bg-slate-900/70 p-3.5 rounded-xl border border-slate-700/60 hover:border-emerald-500 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      Subcontract Price / Value
                    </span>
                    <span className="text-[10px] text-emerald-400 font-mono">
                      View on PDF &rarr;
                    </span>
                  </div>
                  <div className="text-lg font-mono font-black text-emerald-400 mt-1 flex items-baseline gap-2">
                    <span>{contractScanResult.subcontract_price || 'N/A'}</span>
                    {contractScanResult.price_confirmed && (
                      <span className="text-[9px] font-sans font-bold bg-emerald-950 border border-emerald-600 text-emerald-300 px-1.5 py-0.5 rounded">
                        Base Contract Sum
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    {contractScanResult.ai_verified
                      ? '✓ AI verified compensation (distinguished from liquidated damages)'
                      : 'Extracted compensation clause'}
                  </div>
                </div>

                <div className="bg-slate-900/70 p-3.5 rounded-xl border border-slate-700/60">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    GC &bull; Prime Contract Reference
                  </div>
                  <div className="text-sm font-bold text-slate-200 mt-1 truncate">
                    {contractScanResult.detected_general_contractor ||
                      'General Contractor Detected'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">
                    Prime Ref:{' '}
                    {contractScanResult.detected_job_number || 'Awaiting Project Code'}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Critical Risk Flags & Flow-Down Clauses */}
            <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-700/60">
                <div className="flex items-center gap-2">
                  <span className="text-base">🚨</span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-200">
                    High Risk Legal Clauses &amp; Liquidated Damages
                  </h4>
                </div>
                <span className="text-[10px] font-mono font-bold text-slate-400">
                  {(contractScanResult.critical_flags || []).length} Detected
                </span>
              </div>

              <div className="space-y-3">
                {(contractScanResult.critical_flags || []).map((flag: any, fIdx: number) => {
                  const isFlagActive = activeHighlightId === (flag.id || flag.label);
                  return (
                    <div
                      key={fIdx}
                      id={`clause-card-${flag.id || flag.label}`}
                      onClick={() => {
                        const loc = flag.locations?.[0];
                        if (loc && loc.page_index !== undefined) {
                          setContractCurrentPageIndex(loc.page_index);
                          setActiveHighlightId(flag.id || flag.label);
                        }
                      }}
                      className={`p-3.5 rounded-xl border transition cursor-pointer ${
                        flag.severity === 'CRITICAL'
                          ? isFlagActive
                            ? 'bg-rose-950/70 border-rose-500 ring-2 ring-rose-400'
                            : 'bg-rose-950/40 border-rose-900/80 hover:border-rose-500'
                          : isFlagActive
                            ? 'bg-amber-950/70 border-amber-500 ring-2 ring-amber-400'
                            : 'bg-amber-950/40 border-amber-900/80 hover:border-amber-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold ${
                              flag.severity === 'CRITICAL'
                                ? 'bg-rose-900 text-rose-200 border border-rose-700'
                                : 'bg-amber-900 text-amber-200 border border-amber-700'
                            }`}
                          >
                            {flag.badge || flag.severity}
                          </span>
                          <span className="text-xs font-bold text-white">{flag.label}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono">
                          Page {(flag.locations?.[0]?.page_index ?? 0) + 1} &rarr;
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-2 leading-relaxed">
                        {flag.description}
                      </p>
                      {flag.snippet && (
                        <div className="mt-2 p-2 rounded bg-black/40 border border-slate-800 text-[10px] font-mono text-slate-400 italic">
                          &ldquo;{flag.snippet}&rdquo;
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Insurance Coverage Comparison & Risk Gaps */}
            <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-700/60">
                <div className="flex items-center gap-2">
                  <span className="text-base">🛡️</span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-200">
                    Insurance Limit Auditing &amp; Special Policies
                  </h4>
                </div>
                <span className="text-[10px] font-mono font-bold text-slate-400">
                  Standard Limits Checked
                </span>
              </div>

              <div className="space-y-3">
                {(contractScanResult.insurance_analysis?.overages || []).map(
                  (ov: any, oIdx: number) => (
                    <div
                      key={oIdx}
                      id={`clause-card-${ov.id || ov.policy}`}
                      onClick={() => {
                        const loc = ov.locations?.[0];
                        if (loc && loc.page_index !== undefined) {
                          setContractCurrentPageIndex(loc.page_index);
                          setActiveHighlightId(ov.id || ov.policy);
                        }
                      }}
                      className="p-3.5 rounded-xl border border-rose-900/80 bg-rose-950/40 hover:border-rose-500 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{ov.policy}</span>
                        <span className="text-[10px] font-mono text-rose-300 font-bold bg-rose-900/60 px-2 py-0.5 rounded border border-rose-700">
                          Requires: {ov.required}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1">{ov.message}</p>
                    </div>
                  )
                )}

                {(contractScanResult.insurance_analysis?.standard_matches || []).map(
                  (sm: any, sIdx: number) => (
                    <div
                      key={sIdx}
                      className="p-3 rounded-xl bg-slate-900/50 border border-slate-700/50 flex items-center justify-between text-xs"
                    >
                      <span className="text-slate-300 font-medium">{sm.policy}</span>
                      <span className="text-emerald-400 font-bold flex items-center gap-1">
                        <span>✓</span> Complies with policy ({sm.detected})
                      </span>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* 4. Commit Contract to CRM Master Jobs Database */}
            <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-700/60">
                <div className="flex items-center gap-2">
                  <span className="text-base">💾</span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-200">
                    Commit Contract to CRM Master Jobs Database
                  </h4>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    Job Number
                  </label>
                  <input
                    type="text"
                    value={intakeJobNumber}
                    onChange={(e) => setIntakeJobNumber(e.target.value)}
                    placeholder="e.g. 26-11812"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    Job Name / Description
                  </label>
                  <input
                    type="text"
                    value={intakeJobName}
                    onChange={(e) => setIntakeJobName(e.target.value)}
                    placeholder="e.g. Gilbane Building Co - Vertex BioTech Facility"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    Site Address / Location
                  </label>
                  <input
                    type="text"
                    value={intakeAddress}
                    onChange={(e) => setIntakeAddress(e.target.value)}
                    placeholder="e.g. 400 Technology Square, Cambridge, MA"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={intakeIsCertified}
                      onChange={(e) => setIntakeIsCertified(e.target.checked)}
                      className="rounded border-slate-700 text-blue-600 focus:ring-blue-500 w-4 h-4 bg-slate-900"
                    />
                    <span className="text-xs font-bold text-white">
                      Flag as Certified Payroll / Prevailing Wage Project
                    </span>
                  </label>
                  <p className="text-[10px] text-slate-400 mt-1 pl-6">
                    {intakeIsCertified
                      ? '✓ Flags project for prevailing wage schedule rates and Form WH-347 certified reporting.'
                      : 'Standard project using standard payroll and subcontractor rates.'}
                  </p>
                </div>

                {jobSavedSuccess && (
                  <div className="p-3 bg-emerald-950/80 border border-emerald-700 rounded-xl text-emerald-200 text-xs font-bold flex items-center gap-2">
                    <span>✓</span>
                    <span>
                      Project saved to CRM Supabase successfully! Available across all HR &amp; Payroll tools.
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSaveIntakeJob}
                  disabled={isSavingNewJob || !intakeJobNumber.trim()}
                  className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 rounded-xl text-xs shadow-md transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSavingNewJob ? (
                    <>
                      <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      <span>Saving to CRM...</span>
                    </>
                  ) : (
                    <span>💾 Save to Master Jobs Database</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showRawTextModal && contractScanResult && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-slate-900 rounded-2xl border border-slate-700 shadow-2xl max-w-3xl w-full max-h-[80vh] flex flex-col overflow-hidden text-white">
            <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between text-xs font-bold">
              <span>
                RapidOCR Extracted Contract Text —{' '}
                {contractScanResult.filename || contractFile?.name}
              </span>
              <button
                type="button"
                onClick={() => setShowRawTextModal(false)}
                className="text-slate-400 hover:text-white text-base leading-none"
              >
                &times;
              </button>
            </div>
            <pre className="p-4 text-xs text-slate-200 overflow-auto whitespace-pre-wrap font-mono flex-1 bg-slate-900">
              {contractScanResult.raw_text ||
                contractScanResult.preview_text ||
                'No text extracted from this document.'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
