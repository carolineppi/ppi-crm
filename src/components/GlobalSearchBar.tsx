'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  X,
  Loader2,
  FileText,
  Briefcase,
  DollarSign,
  PackageCheck,
  Building2,
  ArrowRight,
} from 'lucide-react';
import { getSearchCapabilities } from '@/lib/search/capabilities';

interface SearchResultItem {
  id: string;
  type: 'bid' | 'job' | 'bill' | 'po' | 'customer';
  title: string;
  subtitle: string;
  badge?: string | null;
  meta?: string | null;
  href: string;
}

interface SearchResultsGroup {
  bids: SearchResultItem[];
  jobs: SearchResultItem[];
  bills: SearchResultItem[];
  purchaseOrders: SearchResultItem[];
  customers: SearchResultItem[];
}

const EMPTY_RESULTS: SearchResultsGroup = {
  bids: [],
  jobs: [],
  bills: [],
  purchaseOrders: [],
  customers: [],
};

export default function GlobalSearchBar({ roles }: { roles: string[] | undefined }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultsGroup>(EMPTY_RESULTS);
  const [ranked, setRanked] = useState<SearchResultItem[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const caps = getSearchCapabilities(roles);

  // Close dropdown on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Keyboard shortcut: "/" focuses search when not typing in another field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debounced live search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(EMPTY_RESULTS);
      setRanked([]);
      setTotal(0);
      setErrorMsg(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setErrorMsg(data.error || 'Search failed.');
          setResults(EMPTY_RESULTS);
          setRanked([]);
          setTotal(0);
          return;
        }
        const resGroups: SearchResultsGroup = data.results || EMPTY_RESULTS;
        setResults(resGroups);
        setRanked(
          Array.isArray(data.ranked)
            ? data.ranked
            : [
                ...(resGroups.bids || []),
                ...(resGroups.jobs || []),
                ...(resGroups.bills || []),
                ...(resGroups.purchaseOrders || []),
                ...(resGroups.customers || []),
              ]
        );
        setTotal(Number(data.total) || 0);
      } catch {
        if (!cancelled) {
          setErrorMsg('Network error searching.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const typeMeta: Record<
    SearchResultItem['type'],
    { label: string; icon: React.ReactNode; chipClass: string; badgeClass: string }
  > = {
    bid: {
      label: 'Bid',
      icon: <FileText className="w-3 h-3 text-indigo-600" />,
      chipClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    },
    job: {
      label: 'Job',
      icon: <Briefcase className="w-3 h-3 text-emerald-600" />,
      chipClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    },
    bill: {
      label: 'Bill / SOV',
      icon: <DollarSign className="w-3 h-3 text-amber-600" />,
      chipClass: 'bg-amber-50 text-amber-700 border-amber-200',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    po: {
      label: 'PO',
      icon: <PackageCheck className="w-3 h-3 text-blue-600" />,
      chipClass: 'bg-blue-50 text-blue-700 border-blue-200',
      badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    },
    customer: {
      label: 'Customer',
      icon: <Building2 className="w-3 h-3 text-slate-600" />,
      chipClass: 'bg-slate-100 text-slate-700 border-slate-300',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    },
  };

  const showDropdown = isOpen && query.trim().length >= 2;

  return (
    <div ref={containerRef} className="relative">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-2.5 sm:px-4 flex flex-wrap items-center gap-3 focus-within:ring-2 focus-within:ring-slate-900 focus-within:border-slate-900 transition">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder={`Search ${caps.labels.join(', ') || 'records'}... (press "/" to focus)`}
          className="flex-1 min-w-[180px] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
        />

        {isLoading && <Loader2 className="w-4 h-4 animate-spin text-slate-400 shrink-0" />}

        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults(EMPTY_RESULTS);
              setRanked([]);
              setTotal(0);
              inputRef.current?.focus();
            }}
            className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
            title="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="hidden sm:flex items-center gap-1 shrink-0">
          {caps.labels.map((label) => (
            <span
              key={label}
              className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold"
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      {/* Results Dropdown */}
      {showDropdown && (
        <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 max-h-[65vh] overflow-y-auto divide-y divide-slate-100">
          {errorMsg ? (
            <div className="p-4 text-xs text-rose-700 font-semibold">{errorMsg}</div>
          ) : isLoading && total === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Searching...</span>
            </div>
          ) : total === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No matching {caps.labels.join(', ').toLowerCase()} found for{' '}
              <strong className="text-slate-800">&ldquo;{query.trim()}&rdquo;</strong>.
            </div>
          ) : (
            <div className="p-2">
              <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Top Matches ({ranked.length})
              </div>
              <div className="space-y-0.5">
                {ranked.map((item) => {
                  const tm = typeMeta[item.type];
                  return (
                    <Link
                      key={`${item.type}-${item.id}`}
                      href={item.href}
                      onClick={() => setIsOpen(false)}
                      className="flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-slate-50 transition group"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] font-extrabold uppercase tracking-wide shrink-0 ${tm.chipClass}`}
                          >
                            {tm.icon}
                            <span>{tm.label}</span>
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate group-hover:text-blue-700">
                            {item.title}
                          </span>
                          {item.badge && (
                            <span
                              className={`px-1.5 py-0.2 rounded-full border text-[9px] font-bold uppercase ${tm.badgeClass}`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {item.subtitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.meta && (
                          <span className="text-[11px] font-mono font-bold text-slate-700">
                            {item.meta}
                          </span>
                        )}
                        <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 transition" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
