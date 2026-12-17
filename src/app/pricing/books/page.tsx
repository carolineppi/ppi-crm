'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface PriceBook {
  id: string;
  manufacturer: string;
  book_name: string;
  effective_date: string | null;
  default_multiplier: number;
  item_count: number;
  created_at: string;
}

const MFG_BADGES: Record<string, string> = {
  Bobrick: 'bg-blue-100 text-blue-800 border-blue-200',
  ASI: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Bradley: 'bg-amber-100 text-amber-800 border-amber-200',
  Sova: 'bg-purple-100 text-purple-800 border-purple-200',
  Koala: 'bg-pink-100 text-pink-800 border-pink-200',
  Frost: 'bg-cyan-100 text-cyan-800 border-cyan-200',
};

function getFreshnessBadge(dateStr: string | null) {
  if (!dateStr) return { label: 'Date unknown', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return { label: dateStr, cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  const ageDays = Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (ageDays > 365) return { label: `${dateStr} (>1 yr old)`, cls: 'bg-rose-50 text-rose-700 border-rose-200' };
  if (ageDays > 180) return { label: `${dateStr} (>6 mo old)`, cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  return { label: `Effective ${dateStr}`, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
}

export default function PriceBooksManagePage() {
  const [books, setBooks] = useState<PriceBook[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingBookMult, setEditingBookMult] = useState<Record<string, string>>({});

  // Upload / Replace state
  const [replacingBook, setReplacingBook] = useState<PriceBook | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMfg, setUploadMfg] = useState('');
  const [uploadDate, setUploadDate] = useState('');
  const [uploadMultiplier, setUploadMultiplier] = useState('1.0');
  const [isUploading, setIsUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchBooks = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/pricing/books');
      const data = await res.json();
      if (data.books) setBooks(data.books);
    } catch {
      setErrorMessage('Failed to load uploaded price books.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBooks();
  }, [fetchBooks]);

  const startReplace = (book: PriceBook) => {
    setReplacingBook(book);
    setUploadMfg(book.manufacturer);
    setUploadMultiplier(String(book.default_multiplier ?? 1.0));
    setUploadDate('');
    setUploadFile(null);
    setErrorMessage(null);
    setStatusMessage(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelReplace = () => {
    setReplacingBook(null);
    setUploadMfg('');
    setUploadMultiplier('1.0');
    setUploadDate('');
    setUploadFile(null);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    setIsUploading(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      if (uploadMfg.trim()) fd.append('manufacturer', uploadMfg.trim());
      if (uploadDate) fd.append('effectiveDate', uploadDate);
      fd.append('defaultMultiplier', uploadMultiplier || '1.0');
      if (replacingBook) {
        fd.append('replaceBookId', replacingBook.id);
      }

      const res = await fetch('/api/pricing/import', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || 'Failed to import price sheet');
        return;
      }

      setStatusMessage(
        replacingBook
          ? `Replaced "${replacingBook.book_name}" with "${uploadFile.name}" (${data.importedCount} items for ${data.manufacturer}).`
          : `Imported ${data.importedCount} items for ${data.manufacturer} (${uploadFile.name}).`
      );
      cancelReplace();
      await fetchBooks();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to upload price sheet');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveBookMultiplier = async (bookId: string) => {
    const raw = editingBookMult[bookId];
    if (raw === undefined) return;
    const mult = Number(raw);
    if (!Number.isFinite(mult) || mult <= 0 || mult > 5) {
      setErrorMessage('Multiplier must be between 0.01 and 5.00');
      return;
    }
    setErrorMessage(null);
    const res = await fetch('/api/pricing/books', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: bookId, defaultMultiplier: mult }),
    });
    if (res.ok) {
      setStatusMessage('Updated multiplier and recalculated net pricing.');
      await fetchBooks();
    } else {
      const data = await res.json().catch(() => ({}));
      setErrorMessage(data.error || 'Failed to update multiplier.');
    }
  };

  const handleDeleteBook = async (book: PriceBook) => {
    if (!confirm(`Delete price book "${book.book_name}" (${book.item_count} items)?`)) return;
    setErrorMessage(null);
    const res = await fetch(`/api/pricing/books?id=${encodeURIComponent(book.id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      if (replacingBook?.id === book.id) cancelReplace();
      setStatusMessage(`Deleted "${book.book_name}".`);
      await fetchBooks();
    }
  };

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.manufacturer.toLowerCase().includes(q) ||
        b.book_name.toLowerCase().includes(q)
    );
  }, [books, searchQuery]);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="bg-slate-900 text-white px-6 py-4 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BookOpen className="w-6 h-6 text-emerald-400" />
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">
                Upload &amp; Manage Manufacturer Price Books
              </h1>
              <p className="text-xs text-slate-400">
                Import new price sheets, adjust brand multipliers, or replace older versions
              </p>
            </div>
          </div>

          <Link
            href="/pricing"
            className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 border border-slate-700 flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Price Book Search</span>
          </Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
        {statusMessage && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {statusMessage}
            </span>
            <button onClick={() => setStatusMessage(null)} className="text-emerald-700 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900 flex items-center justify-between">
            <span>{errorMessage}</span>
            <button onClick={() => setErrorMessage(null)} className="text-rose-700 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Upload / Replace Form */}
        <form
          onSubmit={handleUpload}
          className={`bg-white p-5 rounded-2xl border shadow-sm space-y-4 ${
            replacingBook ? 'border-amber-300 ring-2 ring-amber-200/70' : 'border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>
                {replacingBook
                  ? `Replace Price Book: ${replacingBook.book_name} (${replacingBook.manufacturer})`
                  : 'Upload New Manufacturer Price Sheet (.xlsx, .csv, .pdf)'}
              </span>
            </h2>
            {replacingBook && (
              <button
                type="button"
                onClick={cancelReplace}
                className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Replace</span>
              </button>
            )}
          </div>

          {replacingBook && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Uploading a new file here will import the updated pricing first and then automatically
              remove the old <strong>{replacingBook.book_name}</strong> ({replacingBook.item_count.toLocaleString()} items).
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Price Sheet File *</label>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.pdf"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50"
                required
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Manufacturer / Brand</label>
              <input
                type="text"
                value={uploadMfg}
                onChange={(e) => setUploadMfg(e.target.value)}
                placeholder="Auto-detect (Bobrick, ASI, Bradley...)"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                List Multiplier (e.g. 0.50 or 1.0)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max="5"
                value={uploadMultiplier}
                onChange={(e) => setUploadMultiplier(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <label className="font-bold text-slate-700">Effective Date (optional):</label>
              <input
                type="date"
                value={uploadDate}
                onChange={(e) => setUploadDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300"
              />
            </div>
            <button
              type="submit"
              disabled={isUploading || !uploadFile}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 shadow-sm"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : replacingBook ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>
                {isUploading
                  ? 'Parsing & Importing...'
                  : replacingBook
                    ? 'Upload Replacement Price Sheet'
                    : 'Import Price Sheet'}
              </span>
            </button>
          </div>
        </form>

        {/* Currently Uploaded Price Books */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-extrabold text-slate-800">
              Currently Uploaded Price Books ({filteredBooks.length}
              {searchQuery ? ` of ${books.length}` : ''})
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by brand or file name..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="bg-white p-10 rounded-2xl border border-slate-200 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading uploaded price books...</span>
            </div>
          ) : filteredBooks.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
              {books.length === 0
                ? 'No manufacturer price books uploaded yet. Use the form above to import Excel, CSV, or PDF pricing.'
                : 'No price books match your filter.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredBooks.map((book) => {
                const freshness = getFreshnessBadge(book.effective_date);
                const multVal = editingBookMult[book.id] ?? String(book.default_multiplier);
                const isBeingReplaced = replacingBook?.id === book.id;
                return (
                  <div
                    key={book.id}
                    className={`bg-white p-4 rounded-2xl border shadow-2xs flex flex-col justify-between gap-3 text-xs ${
                      isBeingReplaced ? 'border-amber-400 ring-2 ring-amber-200' : 'border-slate-200'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            MFG_BADGES[book.manufacturer] ||
                            'bg-slate-100 text-slate-800 border-slate-200'
                          }`}
                        >
                          {book.manufacturer}
                        </span>
                        <div className="flex items-center gap-1">
                          <a
                            href={`/api/pricing/books/${encodeURIComponent(book.id)}/download`}
                            className="p-1 text-slate-400 hover:text-blue-600 rounded"
                            title="Download original price book"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => startReplace(book)}
                            className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold flex items-center gap-1"
                            title="Upload a newer version to replace this price book"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Replace</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBook(book)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded"
                            title="Delete price book"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="font-bold text-slate-900 truncate" title={book.book_name}>
                        {book.book_name}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{book.item_count.toLocaleString()} items</span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${freshness.cls}`}
                        >
                          {freshness.label}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-600">Multiplier:</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="5"
                          value={multVal}
                          onChange={(e) =>
                            setEditingBookMult((prev) => ({ ...prev, [book.id]: e.target.value }))
                          }
                          className="w-16 px-1.5 py-0.5 text-[11px] font-bold border border-slate-300 rounded bg-slate-50 text-right"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveBookMultiplier(book.id)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-white text-[10px] font-bold"
                          title="Apply multiplier to all list-priced items in this book"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
