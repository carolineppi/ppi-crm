'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, ChevronRight } from 'lucide-react';

export default function AirtableOrangeSidebar() {
  const pathname = usePathname() || '';
  const isCustomers = pathname === '/customers' || pathname.startsWith('/customers/');

  return (
    <nav
      aria-label="Employees & Customers Navigation"
      className="w-60 shrink-0 min-h-screen bg-[#d54401] text-white flex flex-col justify-between py-3 px-2.5 select-none border-r border-black/15"
    >
      <div className="space-y-2">
        <div className="px-2.5 py-1.5">
          <Link
            href="/resources"
            className="text-[15px] font-bold tracking-tight text-white hover:opacity-90 leading-snug block"
          >
            Employees &amp; Customers
          </Link>
        </div>

        <div className="space-y-0.5 text-[13px]">
          <Link
            href="/resources"
            className="flex items-center justify-between px-2.5 py-1.5 rounded-md text-white/90 hover:bg-white/10 font-medium transition"
          >
            <span className="truncate">Manage Out-of-Office Calendar</span>
            <ChevronRight className="w-3.5 h-3.5 text-white/60 shrink-0" />
          </Link>

          <div className="space-y-0.5">
            <Link
              href="/customers"
              className={`flex items-center justify-between px-2.5 py-1.5 rounded-md transition ${
                isCustomers
                  ? 'bg-black/15 font-semibold text-white'
                  : 'text-white/90 hover:bg-white/10 font-medium'
              }`}
            >
              <span className="truncate">Edit Customer</span>
              <ChevronDown className="w-3.5 h-3.5 text-white shrink-0" />
            </Link>

            {isCustomers && (
              <div className="pl-5 space-y-0.5">
                <Link
                  href="/customers"
                  className="block px-2.5 py-1 rounded-md text-[12.5px] font-semibold bg-white/25 text-white"
                >
                  Edit Customer
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-white/20 px-2">
        <Link
          href="/resources"
          className="block w-full text-center px-2.5 py-1.5 rounded-md bg-black/15 hover:bg-black/25 text-[12px] font-semibold text-white transition"
        >
          ← Internal Resources &apos;26
        </Link>
      </div>
    </nav>
  );
}
