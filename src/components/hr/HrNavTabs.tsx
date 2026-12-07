'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { checkLocalOcrHealth } from '@/lib/hr/ocrClient';

const HR_TABS = [
  { href: '/hr', label: 'HR Overview', icon: 'fa-gauge-high' },
  { href: '/hr/tsheets', label: 'TSheets & Calc', icon: 'fa-clock' },
  { href: '/hr/rounds', label: 'Payroll Rounds', icon: 'fa-layer-group' },
  { href: '/hr/certified-payroll', label: 'Certified Payroll', icon: 'fa-file-contract' },
  { href: '/hr/invoices', label: 'Sub Invoices', icon: 'fa-file-invoice-dollar' },
  { href: '/hr/contracts', label: 'Contract Scanner', icon: 'fa-magnifying-glass-chart' },
  { href: '/hr/jobs', label: 'Master Jobs', icon: 'fa-briefcase' },
  { href: '/hr/employees', label: 'Employees & Rates', icon: 'fa-users' },
  { href: '/hr/audit', label: 'Audit Vault', icon: 'fa-shield-halved' },
  { href: '/hr/settings', label: 'Settings', icon: 'fa-sliders' },
];

export default function HrNavTabs() {
  const pathname = usePathname();
  const [ocrOnline, setOcrOnline] = useState<boolean | null>(null);

  const recheckOcrHealth = () => {
    setOcrOnline(null);
    checkLocalOcrHealth()
      .then((res) => setOcrOnline(res.online))
      .catch(() => setOcrOnline(false));
  };

  useEffect(() => {
    let mounted = true;
    checkLocalOcrHealth()
      .then((res) => {
        if (mounted) setOcrOnline(res.online);
      })
      .catch(() => {
        if (mounted) setOcrOnline(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {HR_TABS.map((tab) => {
            const active =
              tab.href === '/hr'
                ? pathname === '/hr'
                : pathname?.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <i className={`fa-solid ${tab.icon} text-[11px]`} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={recheckOcrHealth}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border transition-opacity hover:opacity-80 ${
              ocrOnline === true
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : ocrOnline === false
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
            }`}
            title="Local Python RapidOCR companion on http://127.0.0.1:8000 (click to re-check)"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                ocrOnline === true
                  ? 'bg-emerald-500'
                  : ocrOnline === false
                    ? 'bg-amber-500'
                    : 'bg-slate-400'
              }`}
            />
            {ocrOnline === true
              ? 'RapidOCR Local: Online'
              : ocrOnline === false
                ? 'RapidOCR Local: Offline (Click to Retry)'
                : 'RapidOCR: Checking...'}
          </button>
        </div>
      </div>
    </div>
  );
}
