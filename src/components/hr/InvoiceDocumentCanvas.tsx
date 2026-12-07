'use client';

import React from 'react';

export interface OcrMasterJob {
  id: string;
  job_number: string;
  job_name: string;
  address?: string;
  is_certified?: boolean | null;
  is_active?: boolean | null;
}

export interface RankedChunk {
  id: string;
  extracted_text: string;
  priority: string;
  priority_rank: number;
  priority_score: number;
  confidence: number;
  match_status: string;
  match_reason: string;
  detected_code?: string;
  job_code?: string;
  job_name?: string;
  page_index?: number;
  linked_job: OcrMasterJob | null;
  is_manual?: boolean;
  bbox?: [number, number, number, number] | null;
  saved_invoice_id?: string;
}

export interface DocumentConfidence {
  overall_score: number;
  confidence_level: 'High' | 'Medium' | 'Low';
  reasoning: string;
  unmatched_job_codes?: string[];
  unlinked_labor_lines?: string[];
}

export interface DocQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  pages: string[];
  isPdf: boolean;
  status: 'pending' | 'processing' | 'ready' | 'approved';
  rawText: string;
  rankedChunks: RankedChunk[];
  docConfidence?: DocumentConfidence;
}

interface InvoiceDocumentCanvasProps {
  currentDoc?: DocQueueItem;
  currentPageIndex: number;
  setCurrentPageIndex: React.Dispatch<React.SetStateAction<number>>;
  zoomLevel: number;
  setZoomLevel: React.Dispatch<React.SetStateAction<number>>;
  activePageImage?: string;
  activeSearchChunkId: string | null;
  setActiveSearchChunkId: (id: string | null) => void;
  hoveredChunkId: string | null;
  setHoveredChunkId: (id: string | null) => void;
  onOpenRawTextModal: () => void;
}

export default function InvoiceDocumentCanvas({
  currentDoc,
  currentPageIndex,
  setCurrentPageIndex,
  zoomLevel,
  setZoomLevel,
  activePageImage,
  activeSearchChunkId,
  setActiveSearchChunkId,
  hoveredChunkId,
  setHoveredChunkId,
  onOpenRawTextModal,
}: InvoiceDocumentCanvasProps) {
  return (
    <div className="flex-1 bg-slate-900 p-4 flex flex-col items-center justify-between overflow-hidden relative z-0 h-full font-sans">
      <div className="w-full flex justify-between items-center text-xs text-slate-300 px-3 py-1.5 mb-2 shrink-0 bg-slate-800/80 rounded-lg backdrop-blur border border-slate-700">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-white truncate max-w-xs">
            {currentDoc?.file.name}
          </span>
          {currentDoc?.isPdf && (
            <span className="text-[10px] bg-red-900 text-red-200 px-1.5 py-0.5 rounded font-mono">
              PDF
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {currentDoc?.rankedChunks && (
            <span className="text-[10px] bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 rounded-full flex items-center gap-1 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              {
                currentDoc.rankedChunks.filter(
                  (c) => (c.page_index ?? 0) === currentPageIndex && c.priority_rank === 1 && c.bbox && c.bbox.length === 4
                ).length
              }{' '}
              job highlight(s)
            </span>
          )}

          {currentDoc?.rawText && (
            <button
              type="button"
              onClick={onOpenRawTextModal}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded text-[11px] font-medium transition"
            >
              View OCR Text
            </button>
          )}

          <div className="flex items-center gap-1 bg-slate-800 rounded px-2 py-0.5">
            <button
              type="button"
              onClick={() => setZoomLevel((z) => Math.max(0.6, z - 0.15))}
              className="hover:text-white px-1.5 font-bold"
              title="Zoom Out"
            >
              -
            </button>
            <span className="text-[10px] font-mono text-slate-400">
              {Math.round(zoomLevel * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoomLevel((z) => Math.min(2, z + 0.15))}
              className="hover:text-white px-1.5 font-bold"
              title="Zoom In"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel(1)}
              className="text-[10px] text-blue-400 hover:text-blue-300 ml-1"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center w-full overflow-auto">
        <div
          className="border border-slate-700 rounded-lg shadow-2xl overflow-visible leading-none bg-white transition-transform duration-150 origin-center relative inline-block"
          style={{ transform: `scale(${zoomLevel})` }}
        >
          {activePageImage && (!currentDoc?.isPdf || activePageImage.startsWith('data:image')) ? (
            <div className="relative inline-block leading-none select-none">
              <img
                src={activePageImage}
                alt={`Invoice Page ${currentPageIndex + 1}`}
                className="max-h-[75vh] w-auto max-w-full object-contain block select-none"
                onError={(e) => {
                  console.warn('Canvas image load error, falling back to document preview:', e);
                }}
              />

              {/* Bounding Box Highlights */}
              {currentDoc?.rankedChunks
                ?.filter(
                  (chunk) =>
                    (chunk.page_index ?? 0) === currentPageIndex &&
                    chunk.priority_rank === 1 &&
                    chunk.bbox &&
                    chunk.bbox.length === 4
                )
                .map((chunk, bIdx) => {
                  const [x0, y0, x1, y1] = chunk.bbox!;
                  const isHovered = hoveredChunkId === chunk.id;
                  const isActive = activeSearchChunkId === chunk.id;
                  const isAutoApproved = chunk.match_status === 'Auto-Approved';
                  const isUnmatched = !chunk.linked_job || chunk.match_status === 'Unmatched';

                  const leftPct = `${Math.max(0, Math.min(100, x0 * 100))}%`;
                  const topPct = `${Math.max(0, Math.min(100, y0 * 100))}%`;
                  const widthPct = `${Math.max(1.0, Math.min(100, (x1 - x0) * 100))}%`;
                  const heightPct = `${Math.max(1.0, Math.min(100, (y1 - y0) * 100))}%`;

                  return (
                    <div
                      key={`bbox-${chunk.id}-${bIdx}`}
                      onClick={() => {
                        setActiveSearchChunkId(chunk.id);
                        const targetCard = document.getElementById(`chunk-card-${chunk.id}`);
                        if (targetCard) {
                          targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }
                      }}
                      onMouseEnter={() => setHoveredChunkId(chunk.id)}
                      onMouseLeave={() => setHoveredChunkId(null)}
                      style={{
                        left: leftPct,
                        top: topPct,
                        width: widthPct,
                        height: heightPct,
                        minWidth: '28px',
                        minHeight: '20px',
                      }}
                      title={`Chunk: ${chunk.extracted_text} (${chunk.match_status})`}
                      className={`absolute border-2 rounded-sm transition-all duration-150 cursor-pointer pointer-events-auto z-20 ${
                        isHovered || isActive
                          ? 'border-blue-500 bg-blue-500/40 ring-4 ring-blue-400/60 shadow-xl scale-[1.02]'
                          : isAutoApproved
                          ? 'border-emerald-500 bg-emerald-500/25 hover:bg-emerald-500/40 hover:ring-2 hover:ring-emerald-300'
                          : isUnmatched
                          ? 'border-rose-500 bg-rose-500/25 hover:bg-rose-500/40 hover:ring-2 hover:ring-rose-300'
                          : 'border-amber-500 bg-amber-500/25 hover:bg-amber-500/40 hover:ring-2 hover:ring-amber-300'
                      }`}
                    >
                      <span
                        className={`absolute -top-3.5 left-0 text-[8px] font-black uppercase px-1 py-0.5 rounded shadow leading-none font-mono whitespace-nowrap pointer-events-none ${
                          isHovered || isActive
                            ? 'bg-blue-600 text-white ring-1 ring-blue-300'
                            : isAutoApproved
                            ? 'bg-emerald-600 text-white'
                            : isUnmatched
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {chunk.detected_code || chunk.job_code || `#${bIdx + 1}`}
                      </span>
                    </div>
                  );
                })}
            </div>
          ) : currentDoc?.previewUrl ? (
            <div className="w-[600px] h-[75vh] max-w-full flex flex-col items-center justify-center bg-slate-900 border border-slate-700 rounded-lg p-2 relative">
              <iframe
                src={`${currentDoc.previewUrl}#toolbar=0&navpanes=0`}
                className="w-full h-full rounded border-0"
                title="PDF Document Preview"
              />
            </div>
          ) : (
            <div className="w-96 h-96 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
              <span className="text-3xl">📄</span>
              <span>Loading document preview...</span>
            </div>
          )}
        </div>
      </div>

      {/* Always Visible Bottom Page Navigation */}
      <div className="mt-2 shrink-0 z-10">
        {currentDoc?.pages && currentDoc.pages.length > 1 ? (
          <div className="bg-slate-800/95 backdrop-blur border border-slate-700 text-white px-4 py-1.5 rounded-full flex items-center gap-4 text-xs shadow-xl">
            <button
              type="button"
              disabled={currentPageIndex === 0}
              onClick={() => setCurrentPageIndex((prev) => prev - 1)}
              className="hover:text-blue-400 disabled:opacity-40 font-bold transition flex items-center gap-1"
            >
              &larr; Prev Page
            </button>
            <span className="font-mono text-slate-300 text-xs">
              Page {currentPageIndex + 1} of {currentDoc.pages.length}
            </span>
            <button
              type="button"
              disabled={currentPageIndex === currentDoc.pages.length - 1}
              onClick={() => setCurrentPageIndex((prev) => prev + 1)}
              className="hover:text-blue-400 disabled:opacity-40 font-bold transition flex items-center gap-1"
            >
              Next Page &rarr;
            </button>
          </div>
        ) : (
          <div className="text-[11px] text-slate-500 font-mono py-0.5">
            Single Page Document
          </div>
        )}
      </div>
    </div>
  );
}
