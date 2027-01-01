'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, ChevronRight } from 'lucide-react';

const JOBS_INTERFACE_ITEMS: Array<{
  label: string;
  href: string;
  children?: Array<{ label: string; href: string }>;
}> = [
  {
    label: 'Submit Won Job',
    href: '/legacy/won-job',
    children: [{ label: 'Main', href: '/legacy/won-job' }],
  },
  { label: 'Submit Black Box', href: '/legacy/black-box-job' },
  {
    label: 'New Job (Outside Salespeople)',
    href: '/legacy/new-job-outside',
    children: [{ label: 'Main', href: '/legacy/new-job-outside' }],
  },
  { label: 'Assign Job', href: '/pm/assign' },
  { label: 'Edit Job', href: '/jobs' },
  {
    label: 'New Job Overview',
    href: '/legacy/job-overview',
    children: [{ label: 'New Job Overview', href: '/legacy/job-overview' }],
  },
  {
    label: 'Estimator Interface',
    href: '/estimator/interface',
    children: [{ label: 'Estimator Interface', href: '/estimator/interface' }],
  },
  { label: "Jaci's View", href: '/estimator/jacis-view' },
  {
    label: 'Edit All COs',
    href: '/legacy/edit-co',
    children: [{ label: 'Edit All COs', href: '/legacy/edit-co' }],
  },
  {
    label: 'Create SOV PM',
    href: '/legacy/create-sov-pm',
    children: [{ label: 'Create SOV PM - All', href: '/legacy/create-sov-pm' }],
  },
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
    <nav
      aria-label="Airtable Interface Navigation"
      className="w-60 shrink-0 min-h-screen bg-[#39caff] text-slate-900 flex flex-col justify-between py-3 px-2.5 select-none border-r border-black/10"
    >
      <div className="space-y-2">
        <div className="px-2.5 py-1.5 flex items-center justify-between">
          <Link
            href="/resources"
            className="text-[15px] font-bold tracking-tight text-slate-950 hover:opacity-80"
          >
            {title}
          </Link>
        </div>

        <div className="space-y-0.5 text-[13px]">
          {JOBS_INTERFACE_ITEMS.map((item) => {
            const isActive =
              pathname === item.href.split('?')[0] &&
              item.label !== 'Complete SOV Accounting' &&
              item.label !== 'Assign SOV' &&
              item.label !== 'Change Retainage';

            return (
              <div key={item.label} className="space-y-0.5">
                <Link
                  href={item.href}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-md transition ${
                    isActive
                      ? 'bg-black/10 font-semibold text-slate-950'
                      : 'text-slate-900/90 hover:bg-black/5 font-medium'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                  {item.children ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-800 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-800/40 shrink-0" />
                  )}
                </Link>

                {item.children && isActive && (
                  <div className="pl-5 space-y-0.5">
                    {item.children.map((child) => (
                      <Link
                        key={child.label}
                        href={child.href}
                        className="block px-2.5 py-1 rounded-md text-[12.5px] font-semibold bg-white/45 text-slate-950"
                      >
                        {child.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="pt-4 border-t border-black/10 px-2">
        <Link
          href="/resources"
          className="block w-full text-center px-2.5 py-1.5 rounded-md bg-black/10 hover:bg-black/15 text-[12px] font-semibold text-slate-950 transition"
        >
          ← Internal Resources &apos;26
        </Link>
      </div>
    </nav>
  );
}
