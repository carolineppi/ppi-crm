'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const JOBS_INTERFACE_TABS = [
  { label: 'Submit Won Job', href: '/legacy/won-job' },
  { label: 'New Job (Outside Salespeople)', href: '/legacy/won-job?outside=1' },
  { label: 'Assign Job', href: '/pm/assign' },
  { label: 'Edit Job', href: '/jobs' },
  { label: 'New Job Overview', href: '/jobs' },
  { label: 'Estimator Interface', href: '/estimator/interface' },
  { label: "Jaci's View", href: '/estimator/jacis-view' },
  { label: 'Edit All COs', href: '/pm/change-orders/legacy' },
  { label: 'Create SOV PM', href: '/accounting/schedule-of-values' },
  { label: 'Complete SOV Accounting', href: '/accounting/schedule-of-values' },
  { label: 'Schedule of Values', href: '/accounting/schedule-of-values' },
  { label: 'Assign SOV', href: '/accounting/schedule-of-values' },
  { label: 'Change Retainage', href: '/accounting/schedule-of-values' },
];

export default function AirtableBlueHeader({
  title = 'Jobs',
}: {
  title?: string;
}) {
  const pathname = usePathname() || '';

  return (
    <header className="bg-[#166ee1] text-white px-4 py-2 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <Link
            href="/resources"
            className="text-sm font-bold tracking-tight px-2 py-1 rounded hover:bg-white/15 transition shrink-0"
            title="Back to Internal Resources '26"
          >
            {title}
          </Link>
          <span className="text-white/40 text-xs select-none">|</span>
          <nav className="flex flex-wrap items-center gap-1 text-[12px]">
            {JOBS_INTERFACE_TABS.map((tab) => {
              const baseHref = tab.href.split('?')[0];
              const isActive =
                pathname === baseHref &&
                tab.label !== 'New Job (Outside Salespeople)' &&
                tab.label !== 'New Job Overview' &&
                tab.label !== 'Create SOV PM' &&
                tab.label !== 'Complete SOV Accounting' &&
                tab.label !== 'Assign SOV' &&
                tab.label !== 'Change Retainage';
              return (
                <Link
                  key={tab.label}
                  href={tab.href}
                  className={`px-2.5 py-1 rounded transition whitespace-nowrap ${
                    isActive
                      ? 'bg-white/20 font-semibold text-white'
                      : 'text-white/90 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <Link
          href="/resources"
          className="text-[11px] font-semibold px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 transition shrink-0"
        >
          Resources
        </Link>
      </div>
    </header>
  );
}
