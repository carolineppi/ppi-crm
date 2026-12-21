'use client';

import React from 'react';
import Link from 'next/link';
import {
  ClipboardCheck,
  Truck,
  Ruler,
  CreditCard,
  ChevronRight,
} from 'lucide-react';

const FORMS = [
  {
    href: '/forms/field-report',
    title: 'Field Reports',
    description: 'Submit daily completed install report, return visit status, notes, and jobsite photos.',
    icon: ClipboardCheck,
    color: 'bg-emerald-600',
  },
  {
    href: '/forms/delivery-report',
    title: 'Delivery Reports',
    description: 'Log material deliveries, status, signed delivery ticket, and delivered material photos.',
    icon: Truck,
    color: 'bg-rose-600',
  },
  {
    href: '/forms/field-measurement',
    title: 'Field Measurement',
    description: 'Record completed field measurements, PM remarks, and measurement photos.',
    icon: Ruler,
    color: 'bg-slate-700',
  },
  {
    href: '/forms/install-cc-purchases',
    title: 'Install CC Purchases',
    description: 'Submit company credit card receipts, category, vehicle/odometer info, and optional job link.',
    icon: CreditCard,
    color: 'bg-teal-600',
  },
];

export default function PublicFormsHubPage() {
  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 -mx-4 sm:-mx-6 lg:-mx-8 -my-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="text-center space-y-1.5">
          <div className="text-xs font-black uppercase tracking-widest text-slate-400">
            Partition Plus, Inc.
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Field Submission Forms
          </h1>
          <p className="text-xs text-slate-500">
            No login required. Choose a form below to submit from your phone or tablet.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {FORMS.map((f) => {
            const Icon = f.icon;
            return (
              <Link
                key={f.href}
                href={f.href}
                className="bg-white rounded-2xl border border-slate-200 hover:border-slate-400 p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-4 group"
              >
                <div className="space-y-3">
                  <div
                    className={`w-11 h-11 rounded-xl ${f.color} text-white flex items-center justify-center shadow-xs`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-slate-900 group-hover:text-blue-700 transition">
                      {f.title}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {f.description}
                    </p>
                  </div>
                </div>
                <div className="text-xs font-bold text-slate-900 inline-flex items-center gap-1 group-hover:translate-x-0.5 transition">
                  <span>Open Form</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
