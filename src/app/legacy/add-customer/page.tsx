'use client';

import React, { useState } from 'react';
import { LegacyFormShell, LegacySuccessCard } from '@/components/forms/LegacyFormPrimitives';

export default function LegacyAddCustomerPage() {
  const [name, setName] = useState('');
  const [customerType, setCustomerType] = useState('Contractor');
  const [standing, setStanding] = useState('No History');
  const [mainPhone, setMainPhone] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [billingPostalAddress, setBillingPostalAddress] = useState('');
  const [billingPhone, setBillingPhone] = useState('');
  const [billingPlatform, setBillingPlatform] = useState('');
  const [billToName, setBillToName] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [zip, setZip] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdName, setCreatedName] = useState<string | null>(null);

  const resetForm = () => {
    setName('');
    setCustomerType('Contractor');
    setStanding('No History');
    setMainPhone('');
    setBillingEmail('');
    setBillingPostalAddress('');
    setBillingPhone('');
    setBillingPlatform('');
    setBillToName('');
    setStreet('');
    setCity('');
    setStateVal('');
    setZip('');
    setGeneralNotes('');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!name.trim()) return setErrorMsg('Customer Name is required.');

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          customer_type: customerType,
          standing,
          main_phone: mainPhone || null,
          billing_email: billingEmail || null,
          billing_postal_address: billingPostalAddress || null,
          billing_phone: billingPhone || null,
          billing_platform: billingPlatform || null,
          bill_to_name: billToName || null,
          address_street: street || null,
          address_city: city || null,
          address_state: stateVal || null,
          address_zip: zip || null,
          general_notes: generalNotes || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) return setErrorMsg(data.error || 'Failed to add customer.');
      setCreatedName(data.customer?.name || name.trim());
    } finally {
      setIsSubmitting(false);
    }
  };

  if (createdName) {
    return (
      <LegacySuccessCard
        title="Customer Added"
        message={`Added customer "${createdName}" to the Master Customer Directory.`}
        onReset={() => {
          setCreatedName(null);
          resetForm();
        }}
      />
    );
  }

  return (
    <LegacyFormShell title="Add Customer">
      <form onSubmit={handleSubmit} className="space-y-5 text-xs">
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
            {errorMsg}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">
            Name <span className="text-rose-600">*</span>
          </label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Type</label>
            <select value={customerType} onChange={(e) => setCustomerType(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white">
              <option value="Contractor">Contractor</option>
              <option value="Other Business">Other Business</option>
              <option value="School / Gov">School / Gov</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Standing</label>
            <select value={standing} onChange={(e) => setStanding(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white">
              <option value="No History">No History</option>
              <option value="Good">Good</option>
              <option value="Bad Pay">Bad Pay</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Main Phone</label>
            <input type="text" value={mainPhone} onChange={(e) => setMainPhone(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Billing Email Address</label>
            <input type="email" value={billingEmail} onChange={(e) => setBillingEmail(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Billing Phone</label>
            <input type="text" value={billingPhone} onChange={(e) => setBillingPhone(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Billing Platform</label>
            <input type="text" value={billingPlatform} onChange={(e) => setBillingPlatform(e.target.value)} placeholder="e.g. Textura, Procore, Email" className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">Bill to Name</label>
          <input type="text" value={billToName} onChange={(e) => setBillToName(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">Billing Postal Address</label>
          <textarea rows={2} value={billingPostalAddress} onChange={(e) => setBillingPostalAddress(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="col-span-2 sm:col-span-4 space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Customer Address</label>
            <input type="text" value={street} onChange={(e) => setStreet(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">City</label>
            <input type="text" value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">State</label>
            <input type="text" value={stateVal} onChange={(e) => setStateVal(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
          <div className="col-span-2 space-y-1.5">
            <label className="block text-[13px] font-semibold text-slate-900">Zip</label>
            <input type="text" value={zip} onChange={(e) => setZip(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-[13px] font-semibold text-slate-900">General Notes</label>
          <textarea rows={3} value={generalNotes} onChange={(e) => setGeneralNotes(e.target.value)} className="w-full px-3 py-2 rounded-md border border-slate-200" />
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
