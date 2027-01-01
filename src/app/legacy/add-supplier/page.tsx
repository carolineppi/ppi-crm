'use client';

import React, { useState } from 'react';
import { LegacyFormShell, LegacySuccessCard } from '@/components/forms/LegacyFormPrimitives';

export default function LegacyAddSupplierPage() {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [representative, setRepresentative] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [quickbooksName, setQuickbooksName] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdName, setCreatedName] = useState<string | null>(null);

  const resetForm = () => {
    setName('');
    setAddress('');
    setRepresentative('');
    setPhone('');
    setEmail('');
    setQuickbooksName('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim()) return setErrorMsg('Supplier Name is required.');

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim() || null,
          representative: representative.trim() || null,
          representative_phone: phone.trim() || null,
          representative_email: email.trim() || null,
          quickbooks_name: quickbooksName.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setErrorMsg(data.error || 'Failed to add supplier.');
      setCreatedName(data.supplier?.name || name.trim());
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdName) {
    return (
      <LegacySuccessCard
        title="Supplier Added"
        message={`Added supplier "${createdName}" for Purchase Orders.`}
        onReset={() => {
          setCreatedName(null);
          resetForm();
        }}
      />
    );
  }

  return (
    <LegacyFormShell title="Add Supplier (for PO)">
      <form onSubmit={handleSubmit} className="space-y-5 text-xs">
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
            {errorMsg}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">
            Supplier Name <span className="text-rose-600">*</span>
          </label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">Address</label>
          <textarea rows={3} value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Representative</label>
            <input type="text" value={representative} onChange={(e) => setRepresentative(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Representative Phone</label>
            <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Representative Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Quickbooks Name</label>
            <input type="text" value={quickbooksName} onChange={(e) => setQuickbooksName(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button type="submit" disabled={isSubmitting} className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer">
            {isSubmitting ? 'Submitting...' : 'Submit'}
          </button>
        </div>
      </form>
    </LegacyFormShell>
  );
}
