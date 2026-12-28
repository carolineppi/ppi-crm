'use client';

import React, { useState } from 'react';
import { API_BASE_URL } from '@/lib/hr/api';
import {
  MasterJob,
  RankedChunk,
  DocQueueItem,
  DocumentConfidence,
  SessionJobSummary,
} from '@/app/hr/page';
import InvoiceSessionJobsView from '@/components/hr/InvoiceSessionJobsView';
import InvoiceDocumentCanvas from '@/components/hr/InvoiceDocumentCanvas';
import ContractsPayrollHubView from '@/components/hr/ContractsPayrollHubView';
import { processDocumentOcr, isLocalOcrEngineRunning } from '@/lib/hr/ocrClient';
import { PayrollRoundSummary } from '@/components/hr/HrNavTabs';
import {
  buildSequentialInvoiceNumber,
  extractMaxFileSequence,
  formatFileSequence,
} from '@/lib/hr/invoiceNumber';

interface InvoiceReviewViewProps {
  masterJobs: MasterJob[];
  activeRound?: PayrollRoundSummary | null;
  onRoundUpdated?: () => void;
  onOpenNewRoundModal?: () => void;
  onOpenAuditVault: () => void;
  onJobSelectedForPayment: (job: MasterJob, invoice?: any) => void;
  onOpenJobCpForm?: (job: MasterJob, initialPeriodEnd?: string) => void;
}

export default function InvoiceReviewView({
  masterJobs,
  activeRound = null,
  onRoundUpdated,
  onOpenNewRoundModal,
  onOpenAuditVault,
  onJobSelectedForPayment,
  onOpenJobCpForm,
}: InvoiceReviewViewProps) {
  // â”€â”€ Mode Switcher: Hub (Persistent) vs Upload Matcher â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [viewMode, setViewMode] = useState<'hub' | 'upload_matcher'>('upload_matcher');
  const [persistNotice, setPersistNotice] = useState<string | null>(null);
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [isRunningOcr, setIsRunningOcr] = useState(false);
  const [isNotifyingInstallers, setIsNotifyingInstallers] = useState(false);

  const handleNotifyInstallers = async () => {
    if (!activeRound?.id || isNotifyingInstallers) return;
    setIsNotifyingInstallers(true);
    try {
      const res = await fetch(`/api/hr/rounds/${activeRound.id}/workflow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'notify_installers' }),
      });
      if (res.ok) {
        setPersistNotice(`Installers notified that "${activeRound.round_name}" invoices are ready for review.`);
        setTimeout(() => setPersistNotice(null), 6000);
        onRoundUpdated?.();
      }
    } catch (err) {
      console.warn('Failed to notify installers:', err);
    } finally {
      setIsNotifyingInstallers(false);
    }
  };

  const [currentStep, setCurrentStep] = useState<'bulk_upload' | 'matching' | 'session_jobs'>('bulk_upload');
  const [queue, setQueue] = useState<DocQueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(0);

  // â”€â”€ Search / Interaction State â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const [activeSearchChunkId, setActiveSearchChunkId] = useState<string | null>(null);
  const [hoveredChunkId, setHoveredChunkId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showRawTextModal, setShowRawTextModal] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [localEngineActive, setLocalEngineActive] = useState<boolean | null>(null);
  const [lastFileSeq, setLastFileSeq] = useState<number>(0);
  const [subcontractors, setSubcontractors] = useState<
    Array<{ id: string; name: string; company_name?: string | null; is_active?: boolean }>
  >([]);
  const [isUpdatingSubcontractor, setIsUpdatingSubcontractor] = useState(false);
  const linkingChunkIdsRef = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    fetch('/api/hr/invoices')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.invoices && Array.isArray(data.invoices)) {
          setLastFileSeq(extractMaxFileSequence(data.invoices));
        }
      })
      .catch(() => {});

    fetch('/api/installers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.installers && Array.isArray(data.installers)) {
          setSubcontractors(data.installers.filter((i: any) => i.is_active !== false));
        }
      })
      .catch(() => {});
  }, []);

  const handleAssignSubcontractorToDoc = async (
    docId: string,
    installerId: string | null,
    contractorName: string
  ) => {
    const cleanName = contractorName.trim() || 'Subcontractor Crew';
    const targetDoc = queue.find((d) => d.id === docId);

    setQueue((prev) =>
      prev.map((d) =>
        d.id === docId
          ? { ...d, installer_id: installerId, contractor_name: cleanName }
          : d
      )
    );

    const savedIds = (targetDoc?.rankedChunks || [])
      .map((c) => c.saved_invoice_id)
      .filter((id): id is string => Boolean(id));

    if (savedIds.length > 0) {
      setIsUpdatingSubcontractor(true);
      try {
        await Promise.all(
          savedIds.map((invoiceId) =>
            fetch('/api/hr/invoices', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: invoiceId,
                contractor_name: cleanName,
                installer_id: installerId,
              }),
            })
          )
        );
        setPersistNotice(
          `Connected "${cleanName}" to ${savedIds.length} invoice(s) for this document.`
        );
        setTimeout(() => setPersistNotice(null), 4000);
        onRoundUpdated?.();
      } catch (err) {
        console.warn('Failed to update invoice subcontractor:', err);
      } finally {
        setIsUpdatingSubcontractor(false);
      }
    }
  };

  React.useEffect(() => {
    isLocalOcrEngineRunning().then(setLocalEngineActive);
    const timer = setInterval(() => { isLocalOcrEngineRunning().then(setLocalEngineActive); }, 4000);
    return () => clearInterval(timer);
  }, []);


  // â”€â”€ Handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  // â”€â”€ Auto-Persistence Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const fileToDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  const persistDocumentJobs = async (item: DocQueueItem, chunks: RankedChunk[], base64File?: string): Promise<RankedChunk[]> => {
    setIsAutoSaving(true);
    // STRICT: Only save chunks that are actively linked to a recognized MasterJob.
    // Never persist unlinked chunks or chunks that were only loose guesses.
    const updatedChunks = [...chunks];
    let savedCount = 0;
    let nextInvoiceSeq = 1;

    for (let idx = 0; idx < updatedChunks.length; idx++) {
      const chunk = updatedChunks[idx];
      if (!chunk.linked_job) continue;

      const fileSeq = item.file_seq || Math.max(1, lastFileSeq + 1);
      const generatedInvoiceNumber =
        chunk.invoice_number || buildSequentialInvoiceNumber(fileSeq, nextInvoiceSeq);
      nextInvoiceSeq += 1;

      try {
        const job = chunk.linked_job;
        const jobNum = job.job_number || 'TBD';
        const jobName = job.job_name || 'Commercial Subcontract Scope';
        const isCert = Boolean(job.is_certified);

        const res = await fetch('/api/hr/invoices', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-user-role': 'hr',
            'x-user-name': 'Jacki (HR)',
            'x-user-id': 'jacki',
          },
          body: JSON.stringify({
            action: 'upload',
            payroll_round_id: activeRound?.id || null,
            installer_id: item.installer_id || null,
            contractor_name: item.contractor_name || 'Subcontractor Crew',
            invoice_number: generatedInvoiceNumber,
            job_number: jobNum,
            job_name: jobName,
            work_description: chunk.extracted_text || 'Work verification pending installer review',
            amount: 0,
            file_name: item.file.name,
            file_url: base64File || (item.pages && item.pages[0]) || item.previewUrl,
            is_certified_payroll: isCert,
            notes: `Auto-extracted by RapidOCR. Match: ${chunk.match_status}. Reason: ${chunk.match_reason}`,
          }),
        });

        if (res.ok) {
          const resData = await res.json();
          if (resData.invoice?.id) {
            updatedChunks[idx] = {
              ...chunk,
              saved_invoice_id: resData.invoice.id,
              invoice_number: resData.invoice.invoice_number || generatedInvoiceNumber,
            };
            savedCount++;
          }
        }
      } catch (err) {
        console.warn('Failed to auto-persist job to Supabase:', err);
      }
    }
    setIsAutoSaving(false);

    if (savedCount > 0) {
      setPersistNotice(`Generated & saved ${savedCount} digital invoice(s) from "${item.file.name}".`);
      setTimeout(() => setPersistNotice(null), 7000);
    }

    return updatedChunks;
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setViewMode('upload_matcher');
    setCurrentStep('bulk_upload');
    const files = Array.from(e.target.files);

    setQueue((prev) => {
      const maxQueuedSeq = prev.reduce((max, item) => Math.max(max, item.file_seq || 0), 0);
      let nextSeq = Math.max(lastFileSeq, maxQueuedSeq) + 1;

      const newItems: DocQueueItem[] = files.map((file, idx) => {
        const assignedSeq = nextSeq;
        nextSeq += 1;
        return {
          id: `${Date.now()}-${idx}-${file.name}`,
          file,
          previewUrl: URL.createObjectURL(file),
          pages: [],
          isPdf: file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'),
          status: 'pending',
          rawText: '',
          rankedChunks: [],
          file_seq: assignedSeq,
        };
      });

      setLastFileSeq(nextSeq - 1);
      return [...prev, ...newItems];
    });
    e.target.value = '';
  };

  const handleRemoveFromQueue = (docId: string) => {
    setQueue((prev) => prev.filter((item) => item.id !== docId));
  };

  const startBatchProcessing = async (targetQueue?: DocQueueItem[]) => {
    const queueToProcess = targetQueue || queue;
    if (isRunningOcr) return;
    setIsRunningOcr(true);

    try {
      for (let i = 0; i < queueToProcess.length; i++) {
        if (queueToProcess[i].status === 'approved' || queueToProcess[i].status === 'ready' || queueToProcess[i].rankedChunks.length > 0) continue;

        setQueue((prev) =>
          prev.map((item, idx) => (idx === i ? { ...item, status: 'processing' } : item))
        );

        try {
          const data = await processDocumentOcr(queueToProcess[i].file);
          setLocalEngineActive(true);

          if (data && data.status === 'success') {
            const incomingChunks: RankedChunk[] = (data.ranked_chunks || data.detected_jobs || []).map(
              (c: any, cIdx: number) => {
                const lj = c.linked_job || (c.job_id ? {
                  id: c.job_id,
                  job_number: c.job_code || c.job_number || '',
                  job_name: c.job_name || '',
                  address: c.address || '',
                  is_certified: c.is_certified ?? false,
                } : null);

                return {
                  id: c.id || `chunk_${cIdx}_${Date.now()}`,
                  extracted_text: c.extracted_text || (c.proof_text && c.proof_text[0] ? c.proof_text[0].text : '') || c.job_name || '',
                  priority: c.priority || 'Top Priority (Job Number)',
                  priority_rank: c.priority_rank || 1,
                  priority_score: c.priority_score || 100,
                  confidence: c.confidence || 100,
                  match_status: c.match_status || (c.confidence >= 95 ? 'Auto-Approved' : 'Needs Review'),
                  match_reason: c.match_reason || 'AI Match',
                  detected_code: c.detected_code || c.job_code || '',
                  page_index: c.page_index || 0,
                  linked_job: lj,
                  is_manual: false,
                  bbox: c.bbox || null,
                };
              }
            );

            setQueue((prev) =>
              prev.map((item, idx) =>
                idx === i
                  ? {
                      ...item,
                      status: 'ready',
                      rawText: data.raw_text,
                      pages: data.pages && data.pages.length > 0 ? data.pages : [item.previewUrl],
                      rankedChunks: incomingChunks,
                      docConfidence: data.document_confidence,
                    }
                  : item
              )
            );

            // Auto-persist to Supabase & link to Installer Field Approval Portal
            try {
              const base64Url = await fileToDataUrl(queueToProcess[i].file);
              const persistedChunks = await persistDocumentJobs(queueToProcess[i], incomingChunks, base64Url);
              setQueue((prev) =>
                prev.map((item, idx) =>
                  idx === i
                    ? {
                        ...item,
                        rankedChunks: persistedChunks,
                      }
                    : item
                )
              );
            } catch (persistErr) {
              console.warn('Could not auto-persist document to Supabase:', persistErr);
            }
          } else {
            setQueue((prev) =>
              prev.map((item, idx) => (idx === i ? { ...item, status: 'ready' } : item))
            );
          }
        } catch (err) {
          console.error('Processing error:', err);
          setQueue((prev) =>
            prev.map((item, idx) => (idx === i ? { ...item, status: 'ready' } : item))
          );
        }
      }
    } finally {
      setIsRunningOcr(false);
    }
  };

  const handleTypableBoxChange = (chunkId: string, newText: string) => {
    setActiveSearchChunkId(chunkId);
    setSearchQuery(newText);

    setQueue((prev) =>
      prev.map((doc, idx) => {
        if (idx !== currentIndex) return doc;
        const updatedChunks = doc.rankedChunks.map((chunk) => {
          if (chunk.id !== chunkId) return chunk;
          return { ...chunk, extracted_text: newText };
        });
        return { ...doc, rankedChunks: updatedChunks };
      })
    );
  };

  const handleSelectJobForChunk = async (chunkId: string, selectedJob: MasterJob) => {
    if (linkingChunkIdsRef.current.has(chunkId)) return;
    linkingChunkIdsRef.current.add(chunkId);

    // Close search dropdown immediately so double-clicks cannot trigger duplicate creates
    setActiveSearchChunkId(null);
    setSearchQuery('');

    const currentDoc = queue[currentIndex];
    const targetChunk = currentDoc?.rankedChunks.find((c) => c.id === chunkId);
    let newSavedId = targetChunk?.saved_invoice_id;
    let savedInvoiceNumber = targetChunk?.invoice_number;

    // Immediately sync to Supabase so Installer Approval Portal has this newly linked job
    try {
      const fileUrl = currentDoc?.pages?.[0] || currentDoc?.previewUrl || '';
      if (newSavedId) {
        await fetch('/api/hr/invoices', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: newSavedId,
            job_number: selectedJob.job_number,
            job_name: selectedJob.job_name,
            is_certified_payroll: Boolean(selectedJob.is_certified),
          }),
        });
      } else {
        const chunks = currentDoc?.rankedChunks || [];
        const maxExistingJobSeq = chunks.reduce((max, c) => {
          const m = (c.invoice_number || '').match(/-(\d+)$/);
          const seq = m ? parseInt(m[1], 10) : 0;
          return Number.isFinite(seq) && seq > max ? seq : max;
        }, 0);
        const existingSavedCount = chunks.filter((c) => Boolean(c.saved_invoice_id)).length;
        const nextJobSeq = Math.max(maxExistingJobSeq, existingSavedCount) + 1;
        const fileSeq = currentDoc?.file_seq || Math.max(1, lastFileSeq);
        const manualInvoiceNumber =
          savedInvoiceNumber || buildSequentialInvoiceNumber(fileSeq, nextJobSeq);
        savedInvoiceNumber = manualInvoiceNumber;

        const res = await fetch('/api/hr/invoices', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            action: 'upload',
            payroll_round_id: activeRound?.id || null,
            installer_id: currentDoc?.installer_id || null,
            contractor_name: currentDoc?.contractor_name || 'Subcontractor Crew',
            invoice_number: manualInvoiceNumber,
            job_number: selectedJob.job_number,
            job_name: selectedJob.job_name,
            work_description: targetChunk?.extracted_text || 'Work verification pending installer review',
            amount: 0,
            file_name: currentDoc?.file?.name || 'Uploaded_Contract.pdf',
            file_url: fileUrl,
            is_certified_payroll: Boolean(selectedJob.is_certified),
            notes: `Manually linked by HR to job ${selectedJob.job_number}`,
          }),
        });
        if (res.ok) {
          const resData = await res.json();
          if (resData.invoice?.id) {
            newSavedId = resData.invoice.id;
            savedInvoiceNumber = resData.invoice.invoice_number || manualInvoiceNumber;
          }
        }
      }
      setPersistNotice(`Linked to ${selectedJob.job_number} and saved to Installer Portal.`);
      setTimeout(() => setPersistNotice(null), 5000);
    } catch (saveErr) {
      console.warn('Could not sync manually linked job to Supabase:', saveErr);
    } finally {
      linkingChunkIdsRef.current.delete(chunkId);
    }

    setQueue((prev) =>
      prev.map((doc, idx) => {
        if (idx !== currentIndex) return doc;
        const updatedChunks = doc.rankedChunks.map((chunk) => {
          if (chunk.id !== chunkId) return chunk;
          return {
            ...chunk,
            linked_job: selectedJob,
            match_status: 'Manual Link',
            confidence: 100.0,
            match_reason: 'Manually Selected by HR User',
            is_manual: true,
            saved_invoice_id: newSavedId,
            invoice_number: savedInvoiceNumber,
          };
        });
        return { ...doc, rankedChunks: updatedChunks };
      })
    );
  };

  const handleUnlinkJob = (chunkId: string) => {
    const currentDoc = queue[currentIndex];
    const targetChunk = currentDoc?.rankedChunks.find((c) => c.id === chunkId);

    // If an invoice was created in Supabase for this chunk, delete it immediately
    if (targetChunk?.saved_invoice_id) {
      const invId = targetChunk.saved_invoice_id;
      fetch(`/api/hr/invoices?id=${invId}`, {
        method: 'DELETE',
        headers: {
          'x-user-role': 'hr',
          'x-user-name': 'Jacki (HR)',
          'x-user-id': 'jacki',
        },
      })
        .then(() => {
          setPersistNotice('Unlinked job and deleted invoice from portal.');
          setTimeout(() => setPersistNotice(null), 4000);
        })
        .catch((delErr) => console.warn('Failed to delete unlinked invoice:', delErr));
    }

    setQueue((prev) =>
      prev.map((doc, idx) => {
        if (idx !== currentIndex) return doc;
        const updatedChunks = doc.rankedChunks.map((chunk) => {
          if (chunk.id !== chunkId) return chunk;
          return {
            ...chunk,
            linked_job: null,
            match_status: 'Unmatched',
            confidence: 0,
            match_reason: 'Unlinked by user',
            saved_invoice_id: undefined,
          };
        });
        return { ...doc, rankedChunks: updatedChunks };
      })
    );
  };

  const handleDeleteChunk = (chunkId: string) => {
    const currentDoc = queue[currentIndex];
    const targetChunk = currentDoc?.rankedChunks.find((c) => c.id === chunkId);

    if (targetChunk?.saved_invoice_id) {
      const invId = targetChunk.saved_invoice_id;
      fetch(`/api/hr/invoices?id=${invId}`, {
        method: 'DELETE',
        headers: {
          'x-user-role': 'hr',
          'x-user-name': 'Jacki (HR)',
          'x-user-id': 'jacki',
        },
      })
        .then(() => {
          setPersistNotice('Deleted chunk and removed invoice from portal.');
          setTimeout(() => setPersistNotice(null), 4000);
        })
        .catch((delErr) => console.warn('Failed to delete chunk invoice:', delErr));
    }

    setQueue((prev) =>
      prev.map((doc, idx) => {
        if (idx !== currentIndex) return doc;
        return {
          ...doc,
          rankedChunks: doc.rankedChunks.filter((c) => c.id !== chunkId),
        };
      })
    );
    if (activeSearchChunkId === chunkId) {
      setActiveSearchChunkId(null);
    }
  };

  const handleAddChunk = () => {
    const newId = `manual_chunk_${Date.now()}`;
    const newChunk: RankedChunk = {
      id: newId,
      extracted_text: '',
      priority: 'Top Priority (Job Number)',
      priority_rank: 1,
      priority_score: 90,
      confidence: 0,
      match_status: 'Unmatched',
      match_reason: 'Added manually by HR',
      linked_job: null,
      is_manual: true,
    };

    setQueue((prev) =>
      prev.map((doc, idx) => {
        if (idx !== currentIndex) return doc;
        return { ...doc, rankedChunks: [...doc.rankedChunks, newChunk] };
      })
    );
    setActiveSearchChunkId(newId);
    setSearchQuery('');
  };

  const getSearchResults = (query: string): MasterJob[] => {
    if (!query || query.trim().length === 0) {
      return masterJobs.slice(0, 10);
    }
    const cleanQ = query.trim().toLowerCase();
    const alphanumericQ = cleanQ.replace(/[^a-z0-9]/g, '');

    const scored = masterJobs.map((j) => {
      let score = 0;
      const num = (j.job_number || '').toLowerCase();
      const name = (j.job_name || '').toLowerCase();
      const addr = (j.address || '').toLowerCase();
      const cleanNum = num.replace(/[^a-z0-9]/g, '');

      if (cleanNum && alphanumericQ && cleanNum.startsWith(alphanumericQ)) {
        score = 100;
      } else if (cleanNum && alphanumericQ && cleanNum.includes(alphanumericQ)) {
        score = 90;
      } else if (num.includes(cleanQ)) {
        score = 85;
      } else if (name.includes(cleanQ)) {
        score = 75;
      } else if (addr.includes(cleanQ)) {
        score = 60;
      }
      return { job: j, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
      .map((s) => s.job);
  };

  const getSessionJobs = (items: DocQueueItem[]): SessionJobSummary[] => {
    const jobMap = new Map<string, SessionJobSummary>();

    items.forEach((doc) => {
      doc.rankedChunks.forEach((chunk) => {
        if (!chunk.linked_job) return;
        const job = chunk.linked_job;
        const key = job.job_number || job.id;
        if (!key) return;

        if (!jobMap.has(key)) {
          jobMap.set(key, {
            job,
            sourceDocs: [
              {
                docName: doc.file.name,
                lineCount: 1,
                extractedTexts: chunk.extracted_text ? [chunk.extracted_text] : [],
              },
            ],
            totalInstances: 1,
          });
        } else {
          const existing = jobMap.get(key)!;
          existing.totalInstances += 1;
          const docEntry = existing.sourceDocs.find((d) => d.docName === doc.file.name);
          if (docEntry) {
            docEntry.lineCount += 1;
            if (chunk.extracted_text && !docEntry.extractedTexts.includes(chunk.extracted_text)) {
              docEntry.extractedTexts.push(chunk.extracted_text);
            }
          } else {
            existing.sourceDocs.push({
              docName: doc.file.name,
              lineCount: 1,
              extractedTexts: chunk.extracted_text ? [chunk.extracted_text] : [],
            });
          }
        }
      });
    });

    return Array.from(jobMap.values());
  };

  const approveAndAdvance = () => {
    if (!currentDoc) return;
    setQueue((prev) =>
      prev.map((item, idx) => (idx === currentIndex ? { ...item, status: 'approved' } : item))
    );
    if (currentIndex < queue.length - 1) {
      setCurrentIndex(currentIndex + 1);
      setCurrentPageIndex(0);
    } else {
      setViewMode('hub');
    }
  };

  // â”€â”€ Computed Values â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const currentDoc = queue[currentIndex];
  const activePageImage =
    currentDoc?.pages && currentDoc.pages.length > 0
      ? currentDoc.pages[currentPageIndex] || currentDoc.pages[0]
      : currentDoc?.previewUrl;

  const searchResults = activeSearchChunkId ? getSearchResults(searchQuery) : [];
  const sessionJobs = getSessionJobs(queue);
  const certifiedCount = sessionJobs.filter((sj) => Boolean(sj.job.is_certified)).length;
  const standardCount = sessionJobs.length - certifiedCount;
  const allDocsApproved = queue.length > 0 && queue.every((d) => d.status === 'approved');

  const allChunksApproved =
    currentDoc?.rankedChunks &&
    currentDoc.rankedChunks.length > 0 &&
    currentDoc.rankedChunks.every((c) => c.linked_job !== null && (c.confidence >= 85 || c.is_manual));

  // â”€â”€ JSX â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (viewMode === 'hub') {
    return (
      <ContractsPayrollHubView
        masterJobs={masterJobs}
        onOpenAuditVault={onOpenAuditVault}
        onJobSelectedForPayment={onJobSelectedForPayment}
        onSwitchToUpload={() => {
          setViewMode('upload_matcher');
          setCurrentStep('bulk_upload');
        }}
        onOpenJobCpForm={onOpenJobCpForm}
      />
    );
  }

  const pendingOcrCount = queue.filter((item) => item.status === 'pending').length;
  const completedOcrCount = queue.filter((item) => item.status === 'ready' || item.status === 'approved').length;
  const totalGeneratedInvoices = queue.reduce(
    (sum, item) => sum + item.rankedChunks.filter((c) => Boolean(c.linked_job)).length,
    0
  );

  if (currentStep === 'bulk_upload') {
    return (
      <div className="flex-1 flex flex-col overflow-y-auto bg-[#f2f5f9] p-6 sm:p-10 font-sans">
        <div className="max-w-5xl mx-auto w-full space-y-6">
          {/* Top Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-extrabold uppercase tracking-wider">
                Payroll Step 1 &bull; Subcontractor Intake
              </span>
              <h1 className="text-2xl font-extrabold text-slate-900 mt-1.5 tracking-tight">
                Bulk Upload Invoices &amp; Run OCR
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Step 1: Bulk upload subcontractor PDFs/images. Step 2: Run OCR on every file to generate digital invoices (e.g.{' '}
                <span className="font-mono font-bold text-slate-800">INV-00001-1</span>,{' '}
                <span className="font-mono font-bold text-slate-800">INV-52286-3</span>).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeRound && (
                <button
                  type="button"
                  disabled={isNotifyingInstallers}
                  onClick={handleNotifyInstallers}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-extrabold transition inline-flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
                  title="Send an in-app inbox notification to Installers that this round's invoices are ready"
                >
                  <i className={`fa-solid ${isNotifyingInstallers ? 'fa-spinner fa-spin' : 'fa-bell'}`} />
                  <span>
                    {activeRound.workflow_stage === 'awaiting_installer_approval'
                      ? 'Re-Notify Installers'
                      : 'Notify Installers: Ready'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode('hub')}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition inline-flex items-center gap-2 border border-slate-300 shadow-xs cursor-pointer"
              >
                <i className="fa-solid fa-table-list text-slate-500" />
                <span>Digital Invoices Hub</span>
              </button>
            </div>
          </div>

          {!activeRound ? (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-3 rounded-xl text-xs font-bold flex flex-wrap items-center justify-between gap-2">
              <span>
                No open payroll round is active. Start a new payroll round so uploaded invoices are automatically attached.
              </span>
              {onOpenNewRoundModal && (
                <button
                  type="button"
                  onClick={onOpenNewRoundModal}
                  className="px-3 py-1.5 rounded-lg bg-[#142543] hover:bg-[#1e3660] text-white text-xs font-bold cursor-pointer"
                >
                  Start New Payroll Round
                </button>
              )}
            </div>
          ) : (
            <div className="bg-blue-50 border border-blue-200 text-blue-900 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2">
              <span>
                Auto-attaching uploaded invoices to open round: <strong>{activeRound.round_name}</strong> ({activeRound.period_start} &ndash; {activeRound.period_end})
              </span>
            </div>
          )}

          {persistNotice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs font-bold flex items-center justify-between">
              <span>{persistNotice}</span>
              <button
                type="button"
                onClick={() => setPersistNotice(null)}
                className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
              >
                &times;
              </button>
            </div>
          )}

          {/* Two-Step Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Step 1: Bulk Upload Invoices */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-extrabold">
                    STEP 1
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {queue.length} file{queue.length === 1 ? '' : 's'} staged
                  </span>
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  Bulk Upload Invoices
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Select one or multiple PDF/image files from subcontractors. Each file auto-increments from the last invoice batch (e.g. after{' '}
                  <span className="font-mono text-slate-700">INV-52286-X</span> &rarr;{' '}
                  <span className="font-mono text-slate-700">INV-52287-1, INV-52287-2...</span>).
                </p>
              </div>
              <div className="mt-5">
                <label className="w-full bg-blue-600 hover:bg-blue-500 text-white px-5 py-3 rounded-xl text-xs font-bold cursor-pointer transition shadow-sm inline-flex items-center justify-center gap-2">
                  <i className="fa-solid fa-cloud-arrow-up text-sm" />
                  <span>+ Bulk Upload Invoices (PDF / Images)</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,application/pdf,.txt,.csv"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Step 2: Run OCR on Each File */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-extrabold">
                    STEP 2
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      localEngineActive
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {localEngineActive ? 'Local OCR Online' : 'Local OCR Offline'}
                  </span>
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  Run OCR &amp; Generate Digital Invoices
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Runs OCR on every queued file, matches job codes to Master Jobs, and creates sequential digital invoices per file.
                </p>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={pendingOcrCount === 0 || isRunningOcr}
                  onClick={() => startBatchProcessing()}
                  className={`flex-1 px-5 py-3 rounded-xl text-xs font-bold transition shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer ${
                    pendingOcrCount === 0 || isRunningOcr
                      ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      : 'bg-[#142543] hover:bg-[#1e3660] text-white'
                  }`}
                >
                  <i className={`fa-solid ${isRunningOcr ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />
                  <span>
                    {isRunningOcr
                      ? 'Running OCR on Files...'
                      : `Run OCR on ${pendingOcrCount} File${pendingOcrCount === 1 ? '' : 's'}`}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Staged Files & Generated Digital Invoices Table */}
          {queue.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Uploaded Files Queue ({queue.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {completedOcrCount} processed &bull; {totalGeneratedInvoices} digital invoice(s) generated
                  </p>
                </div>
                {completedOcrCount > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentIndex(0);
                        setCurrentStep('matching');
                      }}
                      className="px-3.5 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold transition cursor-pointer"
                    >
                      Verify OCR Matches &rarr;
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('hub')}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                    >
                      Open Digital Invoices Hub &rarr;
                    </button>
                  </div>
                )}
              </div>

              <div className="divide-y divide-slate-100">
                {queue.map((item, idx) => {
                  const baseCode = formatFileSequence(item.file_seq || idx + 1);
                  const linkedChunks = item.rankedChunks.filter((c) => Boolean(c.linked_job));
                  return (
                    <div
                      key={item.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <i
                            className={`fa-solid ${
                              item.isPdf ? 'fa-file-pdf text-red-500' : 'fa-file-image text-blue-500'
                            } text-base`}
                          />
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {item.file.name}
                          </span>
                          <span className="text-[11px] font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                            INV-{baseCode}-#
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {(item.file.size / 1024).toFixed(0)} KB
                          </span>
                          {item.contractor_name && item.contractor_name !== 'Subcontractor Crew' && (
                            <span className="text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full">
                              Pay: {item.contractor_name}
                            </span>
                          )}
                        </div>

                        {linkedChunks.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            {linkedChunks.map((chunk, cIdx) => (
                              <span
                                key={chunk.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-mono font-bold"
                              >
                                <span>{chunk.invoice_number || `INV-${baseCode}-${cIdx + 1}`}</span>
                                <span className="text-emerald-600 font-sans font-semibold">
                                  ({chunk.linked_job?.job_number})
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.status === 'pending' && (
                          <>
                            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
                              Queued for OCR
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveFromQueue(item.id)}
                              className="px-2.5 py-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 text-xs transition cursor-pointer"
                              title="Remove file from queue"
                            >
                              <i className="fa-solid fa-trash-can" />
                            </button>
                          </>
                        )}
                        {item.status === 'processing' && (
                          <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold inline-flex items-center gap-1.5">
                            <i className="fa-solid fa-spinner fa-spin" />
                            Running OCR...
                          </span>
                        )}
                        {(item.status === 'ready' || item.status === 'approved') && (
                          <>
                            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                              {linkedChunks.length} Digital Invoice{linkedChunks.length === 1 ? '' : 's'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentIndex(idx);
                                setCurrentPageIndex(0);
                                setCurrentStep('matching');
                              }}
                              className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                            >
                              Inspect
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (currentStep === 'session_jobs') {
    return (
      <InvoiceSessionJobsView
        queue={queue}
        sessionJobs={sessionJobs}
        certifiedCount={certifiedCount}
        standardCount={standardCount}
        allDocsApproved={allDocsApproved}
        onOpenAuditVault={onOpenAuditVault}
        onBackToMatching={() => setCurrentStep('matching')}
        onJobSelectedForPayment={onJobSelectedForPayment}
      />
    );
  }

  // STEP 1: MATCHING VIEW
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* View Switcher Bar */}
      <div className="bg-slate-900 border-b border-slate-800 px-6 py-2.5 flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCurrentStep('bulk_upload')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition flex items-center gap-1.5 border border-slate-700 cursor-pointer"
            title="Return to Step 1 Bulk Upload & Step 2 OCR"
          >
            <span>&larr;</span>
            <span>Bulk Upload &amp; OCR</span>
          </button>
          <button
            onClick={() => setViewMode('hub')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition flex items-center gap-1.5 border border-slate-700 cursor-pointer"
            title="Open the Digital Invoices Hub"
          >
            <span>Digital Invoices Hub</span>
          </button>
          <span className="text-slate-600">|</span>
          <span className="text-white font-bold flex items-center gap-1.5">
            <span>ðŸ“‘</span>
            <span>OCR Matcher &amp; Job Verification</span>
          </span>
        </div>

        {persistNotice && (
          <div className="bg-emerald-950/90 border border-emerald-600 px-3 py-1 rounded-lg text-emerald-200 text-xs font-bold animate-fadeIn">
            {persistNotice}
          </div>
        )}
      </div>

      <div className="flex-1 flex overflow-hidden">
      {/* 1. LEFT PANEL: BATCH QUEUE */}
      <div className="w-64 bg-white border-r border-slate-200 flex flex-col z-10 shrink-0">
        <div className="p-3 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 flex flex-col gap-1.5">
          <div className="flex justify-between items-center">
            <span>INVOICES QUEUE ({queue.length})</span>
            <span className="text-[11px] text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded">
              {queue.filter((q) => q.status === 'approved').length} Done
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono">
            <span
              className={`w-2 h-2 rounded-full ${
                localEngineActive === true
                  ? 'bg-emerald-500 animate-pulse'
                  : localEngineActive === false
                  ? 'bg-amber-500'
                  : 'bg-slate-400'
              }`}
            ></span>
            <span className="text-slate-500">
              {localEngineActive === true
                ? 'Local PC Engine: Active'
                : localEngineActive === false
                ? 'Local PC Engine: Offline (Run Start_Payroll_OCR.bat)'
                : 'Checking Local Engine...'}
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {queue.map((item, idx) => (
            <div
              key={item.id}
              onClick={() => {
                setCurrentIndex(idx);
                setCurrentPageIndex(0);
                setActiveSearchChunkId(null);
              }}
              className={`p-3 text-xs cursor-pointer flex justify-between items-center transition ${
                idx === currentIndex
                  ? 'bg-blue-50/70 border-l-4 border-blue-600 font-semibold'
                  : 'hover:bg-slate-50'
              }`}
            >
              <div className="truncate pr-2 flex-1">
                <p className="truncate text-slate-800 text-xs font-medium">{item.file.name}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] text-slate-500">
                    {item.rankedChunks.length} Job(s) Identified
                  </span>
                  {item.docConfidence && (
                    <span
                      className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${
                        item.docConfidence.confidence_level === 'High'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.docConfidence.confidence_level === 'Medium'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {item.docConfidence.overall_score}%
                    </span>
                  )}
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                  item.status === 'approved'
                    ? 'bg-emerald-100 text-emerald-700'
                    : item.status === 'ready'
                    ? 'bg-blue-100 text-blue-700'
                    : item.status === 'processing'
                    ? 'bg-amber-100 text-amber-700 animate-pulse'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {item.status}
              </span>
            </div>
          ))}
        </div>

        <div className="p-3 border-t border-slate-200 bg-slate-50">
          <label className="w-full block text-center py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded text-xs font-bold cursor-pointer transition">
            + Add More Files
            <input
              type="file"
              multiple
              accept="image/*,application/pdf,.txt,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* 2. CENTER PANEL: FIXED & CENTERED DOCUMENT CANVAS VIEWER */}
      <InvoiceDocumentCanvas
        currentDoc={currentDoc}
        currentPageIndex={currentPageIndex}
        setCurrentPageIndex={setCurrentPageIndex}
        zoomLevel={zoomLevel}
        setZoomLevel={setZoomLevel}
        activePageImage={activePageImage}
        activeSearchChunkId={activeSearchChunkId}
        setActiveSearchChunkId={setActiveSearchChunkId}
        hoveredChunkId={hoveredChunkId}
        setHoveredChunkId={setHoveredChunkId}
        onOpenRawTextModal={() => setShowRawTextModal(true)}
      />

      {/* 3. RIGHT PANEL: RANKED JOB IDENTIFICATION & TYPABLE SEARCH BAR WORKSTATION */}
      <div className="w-[580px] bg-white border-l border-slate-200 flex flex-col justify-between z-20 shrink-0 shadow-lg">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex justify-between items-center shadow-sm">
          <div>
            <h2 className="text-sm font-extrabold text-slate-800 flex items-center gap-2">
              Job Match Verification
              <span className="text-[10px] font-normal text-slate-500">
                Doc {currentIndex + 1} of {queue.length}
              </span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Extracted information on Left &rarr; Linked database jobs on Right
            </p>
          </div>

          {allChunksApproved && (
            <span className="text-[11px] bg-emerald-100 text-emerald-800 font-bold px-2 py-1 rounded-full border border-emerald-200 flex items-center gap-1">
              <span>âœ“</span> All Jobs Linked
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {currentDoc?.docConfidence && (
            <div
              className={`p-3 rounded-xl border shadow-sm ${
                currentDoc.docConfidence.confidence_level === 'High'
                  ? 'bg-emerald-50/80 border-emerald-200'
                  : currentDoc.docConfidence.confidence_level === 'Medium'
                  ? 'bg-amber-50/80 border-amber-200'
                  : 'bg-rose-50/80 border-rose-200'
              }`}
            >
              <div className="flex justify-between items-center mb-1">
                <span className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                  Overall Extraction Confidence
                </span>
                <span
                  className={`text-[11px] font-extrabold px-2 py-0.5 rounded shadow-sm ${
                    currentDoc.docConfidence.confidence_level === 'High'
                      ? 'bg-emerald-600 text-white'
                      : currentDoc.docConfidence.confidence_level === 'Medium'
                      ? 'bg-amber-600 text-white'
                      : 'bg-rose-600 text-white'
                  }`}
                >
                  {currentDoc.docConfidence.overall_score}% ({currentDoc.docConfidence.confidence_level})
                </span>
              </div>
              <p className="text-[11px] text-slate-700 leading-snug">
                {currentDoc.docConfidence.reasoning}
              </p>
            </div>
          )}

          {allChunksApproved && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 flex items-center justify-between text-xs text-emerald-800">
              <div className="flex items-center gap-2">
                <span className="text-base">ðŸŽ‰</span>
                <span className="font-medium">
                  All jobs are verified. No HR action needed! Click <strong>Approve &amp; Advance</strong> below.
                </span>
              </div>
            </div>
          )}

          {currentDoc && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                  Subcontractor to Pay
                </label>
                {isUpdatingSubcontractor ? (
                  <span className="text-[10px] font-bold text-blue-600">Saving...</span>
                ) : currentDoc.contractor_name &&
                  currentDoc.contractor_name !== 'Subcontractor Crew' ? (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    Assigned: {currentDoc.contractor_name}
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                    Select subcontractor
                  </span>
                )}
              </div>
              <select
                value={currentDoc.installer_id || '__unassigned__'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__unassigned__') {
                    handleAssignSubcontractorToDoc(currentDoc.id, null, 'Subcontractor Crew');
                    return;
                  }
                  const found = subcontractors.find((s) => s.id === val);
                  if (found) {
                    const display = found.company_name
                      ? `${found.company_name} (${found.name})`
                      : found.name;
                    handleAssignSubcontractorToDoc(currentDoc.id, found.id, display);
                  }
                }}
                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="__unassigned__">-- Select Subcontractor / Installer --</option>
                {subcontractors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.company_name ? `${s.company_name} (${s.name})` : s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-between items-center border-b border-slate-200 pb-2 pt-1">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Ranked Information Chunks ({currentDoc?.rankedChunks?.length || 0})
              </h3>
              <p className="text-[10px] text-slate-400">
                Top Priority = Job # (YY-####AA) | Second Priority = Name / Address
              </p>
            </div>

            <button
              onClick={handleAddChunk}
              className="text-[11px] text-blue-600 hover:text-blue-800 font-bold bg-blue-50 hover:bg-blue-100 px-2 py-1 rounded transition border border-blue-200"
            >
              + Add Job Chunk
            </button>
          </div>

          {!currentDoc?.rankedChunks || currentDoc.rankedChunks.length === 0 ? (
            <div className="p-8 border-2 border-dashed border-slate-200 rounded-xl text-center text-xs text-slate-400">
              {currentDoc?.status === 'processing' ? (
                <div className="flex flex-col items-center gap-2">
                  <span className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></span>
                  <span>Vision OCR is analyzing text and ranking jobs...</span>
                </div>
              ) : (
                <div>
                  <p className="text-slate-600 font-medium mb-1">No jobs automatically detected.</p>
                  <p className="text-[11px] text-slate-400 mb-3">
                    Extraneous text was filtered out. You can add a job manually using the typable search box.
                  </p>
                  <button
                    onClick={handleAddChunk}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded text-xs font-bold transition shadow"
                  >
                    + Add Job Chunk Manually
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {currentDoc.rankedChunks.map((chunk, index) => {
                const isTopPriority = chunk.priority.includes('Top Priority');
                const isAutoApproved = chunk.match_status === 'Auto-Approved';
                const isManual = chunk.is_manual || chunk.match_status === 'Manual Link';
                const isNeedsReview = chunk.match_status === 'Needs Review';
                const isUnmatched = !chunk.linked_job || chunk.match_status === 'Unmatched';
                const isHovered = hoveredChunkId === chunk.id;
                const isDropdownOpen = activeSearchChunkId === chunk.id;

                return (
                  <div
                    key={chunk.id}
                    id={`chunk-card-${chunk.id}`}
                    onMouseEnter={() => {
                      setHoveredChunkId(chunk.id);
                      if (chunk.page_index !== undefined && chunk.page_index !== currentPageIndex) {
                        setCurrentPageIndex(chunk.page_index);
                      }
                    }}
                    onMouseLeave={() => setHoveredChunkId(null)}
                    onClick={() => {
                      if (chunk.page_index !== undefined && chunk.page_index !== currentPageIndex) {
                        setCurrentPageIndex(chunk.page_index);
                      }
                    }}
                    className={`rounded-xl border shadow-sm transition-all duration-150 p-3.5 relative ${
                      isDropdownOpen || isHovered
                        ? 'bg-blue-50/50 border-blue-500 ring-2 ring-blue-300'
                        : isAutoApproved
                        ? 'bg-white border-slate-200 hover:border-slate-300'
                        : isUnmatched
                        ? 'bg-amber-50/40 border-amber-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                            isTopPriority
                              ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-200'
                          }`}
                        >
                          <span>{isTopPriority ? 'â­' : 'ðŸ“'}</span>
                          <span>{chunk.priority}</span>
                        </span>
                        <span className="text-[10px] font-bold text-slate-400 font-mono">
                          Rank #{index + 1}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded shadow-xs ${
                            isManual
                              ? 'bg-purple-100 text-purple-700 border border-purple-200'
                              : isAutoApproved
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : isNeedsReview
                              ? 'bg-blue-100 text-blue-800 border border-blue-200'
                              : 'bg-rose-100 text-rose-800 border border-rose-200'
                          }`}
                        >
                          {isManual
                            ? 'HR Selected'
                            : isAutoApproved
                            ? 'Auto-Approved (100%)'
                            : isNeedsReview
                            ? `${chunk.confidence}% Match`
                            : 'âš ï¸ Unmatched'}
                        </span>

                        <button
                          onClick={() => handleDeleteChunk(chunk.id)}
                          className="text-slate-400 hover:text-rose-600 rounded px-1.5 py-0.5 text-xs font-bold transition"
                          title="Delete this chunk"
                        >
                          &times;
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 items-start">
                      {/* LEFT COLUMN: Typable Box as Search Bar */}
                      <div className="relative">
                        <label className="block text-[10px] font-extrabold uppercase tracking-wide text-slate-600 mb-1">
                          Extracted Text (Typable Search Bar):
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            value={chunk.extracted_text}
                            onChange={(e) => handleTypableBoxChange(chunk.id, e.target.value)}
                            onFocus={() => {
                              setActiveSearchChunkId(chunk.id);
                              setSearchQuery(chunk.extracted_text);
                            }}
                            placeholder="Edit text or search job # / name..."
                            className={`w-full text-xs font-mono font-medium p-2 pr-7 border rounded-lg shadow-inner transition focus:outline-none ${
                              isDropdownOpen
                                ? 'border-blue-500 ring-2 ring-blue-100 bg-white'
                                : 'border-slate-300 bg-white hover:border-slate-400'
                            }`}
                          />
                          <span className="absolute right-2 top-2 text-slate-400 text-xs pointer-events-none">
                            ðŸ”
                          </span>
                        </div>

                        {/* Dropdown Search Results */}
                        {isDropdownOpen && (
                          <div
                            className="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-slate-300 rounded-lg shadow-2xl divide-y divide-slate-100"
                            onMouseDown={(e) => e.preventDefault()}
                          >
                            <div className="p-1.5 bg-slate-50 text-[10px] font-bold text-slate-500 uppercase tracking-wider flex justify-between">
                              <span>Database Matches</span>
                              <span>{searchResults.length} Results</span>
                            </div>
                            {searchResults.length === 0 ? (
                              <div className="p-3 text-xs text-slate-400 text-center">
                                No master jobs found matching &ldquo;{searchQuery}&rdquo;
                              </div>
                            ) : (
                              searchResults.map((job) => (
                                <div
                                  key={job.id}
                                  onClick={() => handleSelectJobForChunk(chunk.id, job)}
                                  className="p-2 hover:bg-blue-50 cursor-pointer transition text-xs flex flex-col gap-0.5"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono font-extrabold text-blue-700 bg-blue-50 px-1 py-0.5 rounded">
                                      {job.job_number}
                                    </span>
                                    {job.is_certified && (
                                      <span className="text-[9px] bg-purple-100 text-purple-700 font-bold px-1.5 py-0.5 rounded">
                                        Certified Payroll
                                      </span>
                                    )}
                                  </div>
                                  <p className="font-semibold text-slate-800 truncate">{job.job_name}</p>
                                  {job.address && (
                                    <p className="text-[10px] text-slate-500 truncate">
                                      ðŸ“ {job.address}
                                    </p>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        )}

                        <p className="text-[9px] text-slate-400 mt-1">
                          Type to correct OCR or search database jobs simultaneously.
                        </p>
                      </div>

                      {/* RIGHT COLUMN: Linked Database Job Card */}
                      <div
                        className={`rounded-lg p-2.5 border transition ${
                          chunk.linked_job ? 'bg-slate-50 border-slate-200' : 'bg-amber-50/60 border-amber-200'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1 pb-1 border-b border-slate-200">
                          <span className="text-[10px] font-extrabold uppercase tracking-wide text-slate-600">
                            Linked Master Job:
                          </span>
                          {chunk.linked_job && (
                            <span className="text-[9px] text-emerald-600 font-bold flex items-center gap-0.5">
                              âœ“ Linked
                            </span>
                          )}
                        </div>

                        {chunk.linked_job ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-xs font-black text-blue-900 bg-blue-100 px-1.5 py-0.5 rounded">
                                {chunk.linked_job.job_number}
                              </span>
                              {chunk.linked_job.is_certified ? (
                                <span className="text-[9px] bg-purple-100 text-purple-700 font-bold px-1.5 py-0.5 rounded border border-purple-200">
                                  Certified
                                </span>
                              ) : (
                                <span className="text-[9px] bg-slate-200 text-slate-600 font-medium px-1.5 py-0.5 rounded">
                                  Standard
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold text-slate-800 line-clamp-1 leading-tight">
                              {chunk.linked_job.job_name}
                            </p>
                            {chunk.linked_job.address && (
                              <p className="text-[10px] text-slate-500 line-clamp-1">
                                ðŸ“ {chunk.linked_job.address}
                              </p>
                            )}
                            <div className="pt-1.5 mt-1 border-t border-slate-200/80 flex items-center justify-between text-[10px]">
                              <span className="text-slate-500 italic truncate max-w-[140px]">
                                {chunk.match_reason}
                              </span>
                              <button
                                onClick={() => handleUnlinkJob(chunk.id)}
                                className="text-rose-600 hover:text-rose-800 font-semibold"
                              >
                                Unlink
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-2 text-center">
                            <p className="text-[11px] font-bold text-amber-800">No Job Linked</p>
                            <p className="text-[10px] text-amber-700 mt-0.5 leading-snug">
                              Use the typable box on the left like a search bar to select the correct job.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Bottom Actions */}
        <div className="p-4 border-t border-slate-200 bg-white flex gap-3 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
          <button
            disabled={currentIndex === 0}
            onClick={() => {
              setCurrentIndex(currentIndex - 1);
              setCurrentPageIndex(0);
              setActiveSearchChunkId(null);
            }}
            className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-600 disabled:opacity-40 hover:bg-slate-50 transition"
          >
            &larr; Previous
          </button>

          {sessionJobs.length > 0 && (
            <button
              onClick={() => setCurrentStep('session_jobs')}
              className="px-3.5 py-2 bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
              title="View all session jobs and certified payroll review"
            >
              <span>Session Jobs</span>
              <span className="bg-blue-600 text-white text-[10px] px-1.5 py-0.2 rounded-full font-mono">
                {sessionJobs.length}
              </span>
            </button>
          )}

          <button
            disabled={!currentDoc || currentDoc.status === 'processing'}
            onClick={approveAndAdvance}
            className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-2 rounded-lg shadow transition disabled:opacity-50 flex items-center justify-center gap-1.5"
          >
            <span>
              {currentIndex === queue.length - 1
                ? 'Approve & View Session Jobs'
                : 'Approve & Advance'}
            </span>
            <span>&rarr;</span>
          </button>
        </div>
      </div>

      {/* Raw Text Modal */}
      {showRawTextModal && currentDoc?.rawText && (
        <div className="fixed inset-0 z-[999] bg-black/70 flex items-center justify-center p-4" onClick={() => setShowRawTextModal(false)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-sm font-bold text-slate-800">OCR Extracted Text â€” {currentDoc.file.name}</h3>
              <button onClick={() => setShowRawTextModal(false)} className="text-slate-400 hover:text-slate-700 text-xl font-bold">&times;</button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <pre className="text-xs text-slate-700 whitespace-pre-wrap font-mono leading-relaxed">{currentDoc.rawText}</pre>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
