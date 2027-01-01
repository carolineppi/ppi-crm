'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';

interface ResourceLink {
  label: string;
  href: string;
  disabled?: boolean;
  highlight?: boolean;
  children?: Array<{ label: string; href: string }>;
}

interface ResourceColumn {
  title: string;
  groups: ResourceLink[][];
}

const COLUMNS: ResourceColumn[] = [
  {
    title: 'Estimating',
    groups: [
      [
        { label: 'Submit Won Job', href: '/legacy/won-job' },
        { label: 'Submit Black Box Job', href: '/legacy/black-box-job' },
        { label: 'New Job (Outside)', href: '/legacy/new-job-outside' },
        { label: 'Add Line Items', href: '/legacy/add-line-items' },
      ],
      [
        { label: 'Add Customer', href: '/legacy/add-customer' },
        { label: 'Edit Customer', href: '/customers' },
        { label: 'Estimating Overview', href: '/estimator/interface', highlight: true },
        { label: 'Estimating Interface', href: '/estimator/interface' },
      ],
      [
        { label: "Jaci's View", href: '/estimator/jacis-view' },
        { label: 'Schedule of Values', href: '/accounting/schedule-of-values' },
      ],
    ],
  },
  {
    title: 'PM',
    groups: [
      [
        { label: 'Log CC Purchases', href: '/pm/cc-purchases' },
        { label: 'View CC Log', href: '/pm/cc-purchases/log' },
        { label: 'Edit CC Purchase', href: '/pm/cc-purchases/log' },
        { label: 'Create PO', href: '/pm/purchase-orders/legacy' },
        { label: 'View & Edit PO', href: '/legacy/edit-po' },
        { label: 'Print PO', href: '/legacy/edit-po' },
        { label: 'Add Supplier (for PO)', href: '/legacy/add-supplier' },
      ],
      [
        {
          label: 'CO Template',
          href: 'https://docs.google.com/document/d/1O01eaXHCBKG9u-Ud_jNDST5o6o_L0YqnNqCkMt5ay50/copy',
        },
        { label: 'Log CO', href: '/pm/change-orders/legacy' },
        { label: 'Update CO', href: '/legacy/edit-co' },
      ],
      [
        { label: 'Assign Job', href: '/pm/assign' },
        {
          label: 'Master Shared Drive',
          href: 'https://drive.google.com/drive/folders/0AAb82CeRTIczUk9PVA',
        },
      ],
      [
        { label: 'Create a Bill (PM)', href: '/pm' },
        { label: 'View Bills PM', href: '/legacy/create-sov-pm' },
      ],
      [
        { label: 'Job Overview (New)', href: '/legacy/job-overview' },
      ],
    ],
  },
  {
    title: 'Warehouse',
    groups: [
      [
        { label: 'Warehouse Interface', href: '/legacy/warehouse/expected' },
        { label: 'Warehouse Gallery', href: '/warehouse', highlight: true },
        { label: 'Take Photo', href: '/warehouse' },
        { label: 'Label Printing', href: '/warehouse' },
      ],
      [
        { label: 'Anticipated Deliveries', href: '/legacy/warehouse/anticipated-deliveries' },
        { label: 'Old Material', href: '/warehouse' },
      ],
    ],
  },
  {
    title: 'Install',
    groups: [
      [
        { label: 'WO Template', href: '/install' },
        { label: 'Delivery Slip Template', href: '/install' },
        { label: 'Create Ticket', href: '/legacy/create-ticket' },
        { label: 'Edit Ticket', href: '/install' },
        { label: 'Install Calendar', href: '/install' },
      ],
      [
        { label: 'Field Rep.', href: '/legacy/field-report' },
        { label: 'Delivery Rep.', href: '/legacy/delivery-report' },
        { label: 'Field Measure', href: '/legacy/field-measurement' },
        { label: 'CC Purchase', href: '/legacy/installer-cc-purchase' },
      ],
      [
        { label: 'Install Open Dates', href: '/install' },
        { label: 'Delivery Open Dates', href: '/install' },
        { label: 'Measure Open Dates', href: '/install' },
      ],
      [{ label: 'PO Size Check', href: '/install/submissions' }],
    ],
  },
  {
    title: 'Accounting',
    groups: [
      [
        { label: 'Schedule of Values', href: '/accounting/schedule-of-values' },
        { label: 'Create a Bill (Account)', href: '/accounting' },
        { label: 'Bill Retainage', href: '/accounting' },
        {
          label: 'Bill List',
          href: '/accounting',
          children: [
            { label: 'Avery', href: '/accounting' },
            { label: 'Jaci', href: '/accounting' },
            { label: 'Laurie', href: '/accounting' },
            { label: 'Marge', href: '/accounting' },
            { label: 'Meredith', href: '/accounting' },
          ],
        },
        { label: 'Print AIA Sheets', href: '/accounting' },
        { label: 'QB CSV Upload', href: '/accounting' },
        { label: 'QB Bill Interface', href: '/accounting' },
        { label: 'Accounting Job List', href: '/accounting' },
      ],
    ],
  },
  {
    title: 'Administrative',
    groups: [
      [
        {
          label: 'Job List',
          href: '/jobs',
          children: [
            { label: 'Caroline', href: '/jobs' },
            { label: 'Christopher', href: '/jobs' },
            { label: 'Ethan', href: '/jobs' },
            { label: 'Jamie', href: '/jobs' },
            { label: 'Jared', href: '/jobs' },
            { label: 'Jason', href: '/jobs' },
            { label: 'JMAC', href: '/jobs' },
            { label: 'Joe Dunn', href: '/jobs' },
            { label: 'Kaylee', href: '/jobs' },
            { label: 'Klapka', href: '/jobs' },
            { label: 'Kris', href: '/jobs' },
            { label: 'Lauren', href: '/jobs' },
            { label: 'Matt', href: '/jobs' },
            { label: 'Rob', href: '/jobs' },
            { label: 'Steven', href: '/jobs' },
            { label: 'VP', href: '/jobs' },
          ],
        },
      ],
      [
        { label: 'Certified Payroll List', href: '/hr/certified-payroll' },
        { label: 'Black Box Job List', href: '/jobs' },
        { label: 'Closed Job List', href: '/jobs' },
        { label: 'Old Closed Jobs', href: '/jobs' },
      ],
      [
        { label: 'Customer Editor', href: '/customers' },
        { label: 'Contracts Group', href: '/bid-calendar' },
        { label: 'Edit Job', href: '/jobs' },
        { label: 'Print Job Summary', href: '/jobs' },
        { label: 'Airtable Sync', href: '/admin/airtable-sync' },
      ],
    ],
  },
];

const TOP_MENUS: Array<{
  id: string;
  label: string;
  items: Array<{ label: string; href: string; external?: boolean }>;
}> = [
  {
    id: 'ooo',
    label: 'Out-of-Office Calendar',
    items: [
      { label: 'Bid Calendar', href: '/' },
      { label: 'Install Calendar', href: '/install' },
      { label: 'Google Calendar', href: 'https://calendar.google.com', external: true },
    ],
  },
  {
    id: 'directory',
    label: 'Directory',
    items: [
      { label: 'Customer Master Directory', href: '/customers' },
      { label: 'Supplier Directory', href: '/suppliers' },
      { label: 'Installers Directory', href: '/installers' },
      { label: 'HR Employees', href: '/hr/employees' },
      { label: 'Admin Users', href: '/admin/users' },
    ],
  },
  {
    id: 'workspace',
    label: 'Google Workspace',
    items: [
      { label: 'Gmail', href: 'https://mail.google.com', external: true },
      { label: 'Google Drive', href: 'https://drive.google.com', external: true },
      { label: 'Google Calendar', href: 'https://calendar.google.com', external: true },
    ],
  },
  {
    id: 'suppliers',
    label: 'Supplier Tools',
    items: [
      { label: 'Suppliers', href: '/suppliers' },
      { label: 'Price Book Search', href: '/pricing' },
      { label: 'Price Books', href: '/pricing/books' },
    ],
  },
];

export default function InternalResourcesPage() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  return (
    <div
      className="bg-white min-h-screen text-slate-900 font-sans"
      onClick={() => {
        if (openMenu) setOpenMenu(null);
      }}
    >
      {/* Classic Black Header Bar matching Internal Resources '26 */}
      <header className="bg-black text-white px-5 sm:px-8 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="bg-white px-2.5 py-1 rounded-xs flex items-center shrink-0">
            <span className="text-[15px] font-black tracking-tight text-[#0d3b66] leading-none">
              Partition<span className="text-[#b91c1c]">Plus</span>
            </span>
          </div>
          <span className="text-[15px] font-normal tracking-tight text-white truncate">
            Internal Resources &apos;26
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-5 text-[13px]">
          <Link href="/resources" className="text-white font-semibold">
            Main
          </Link>
          {TOP_MENUS.map((menu) => {
            const isOpen = openMenu === menu.id;
            return (
              <div
                key={menu.id}
                className="relative"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setOpenMenu(isOpen ? null : menu.id)}
                  className="inline-flex items-center gap-1 text-slate-200 hover:text-white transition cursor-pointer"
                >
                  <span>{menu.label}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {isOpen && (
                  <div className="absolute right-0 mt-2 w-52 bg-white text-slate-800 rounded-md shadow-xl border border-slate-200 py-1.5 z-40">
                    {menu.items.map((item) =>
                      item.external ? (
                        <a
                          key={item.label}
                          href={item.href}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => setOpenMenu(null)}
                          className="block px-3.5 py-1.5 text-xs hover:bg-slate-100 text-slate-800"
                        >
                          {item.label}
                        </a>
                      ) : (
                        <Link
                          key={item.label}
                          href={item.href}
                          onClick={() => setOpenMenu(null)}
                          className="block px-3.5 py-1.5 text-xs hover:bg-slate-100 text-slate-800"
                        >
                          {item.label}
                        </Link>
                      )
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </header>

      {/* 6-Column Google-Sites-Style Link Directory */}
      <div className="max-w-[1360px] mx-auto px-6 sm:px-10 py-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-x-8 gap-y-10 items-start">
          {COLUMNS.map((col) => (
            <section key={col.title} className="min-w-0">
              <h2 className="text-[14px] font-normal text-slate-800 mb-5">
                {col.title}
              </h2>
              <div className="space-y-5">
                {col.groups.map((group, gIdx) => (
                  <ul key={gIdx} className="space-y-1.5 list-disc pl-5 text-[13px] text-slate-800">
                    {group.map((item) => (
                      <li key={item.label} className="leading-snug">
                        {item.disabled ? (
                          <span className="text-slate-400 underline decoration-slate-300">
                            {item.label}
                          </span>
                        ) : item.href.startsWith('http') ? (
                          <a
                            href={item.href}
                            target="_blank"
                            rel="noreferrer"
                            className={`text-[#1155cc] underline hover:text-[#0b3d91] ${
                              item.highlight ? 'bg-yellow-200 px-1.5 py-0.5 rounded font-semibold' : ''
                            }`}
                          >
                            {item.label}
                          </a>
                        ) : (
                          <Link
                            href={item.href}
                            className={`text-[#1155cc] underline hover:text-[#0b3d91] ${
                              item.highlight ? 'bg-yellow-200 px-1.5 py-0.5 rounded font-semibold' : ''
                            }`}
                          >
                            {item.label}
                          </Link>
                        )}
                        {item.children && item.children.length > 0 && (
                          <ul className="mt-1.5 space-y-1 list-[circle] pl-5 text-[12px]">
                            {item.children.map((sub) => (
                              <li key={sub.label}>
                                <Link
                                  href={sub.href}
                                  className="text-[#1155cc] underline hover:text-[#0b3d91]"
                                >
                                  {sub.label}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
