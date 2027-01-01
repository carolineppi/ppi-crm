'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AirtableOrangeSidebar from '@/components/forms/AirtableOrangeSidebar';
import {
  Building2,
  Search,
  Plus,
  AlertTriangle,
  Users,
  Phone,
  Mail,
  MapPin,
  Star,
  Trash2,
  GitMerge,
  Save,
  X,
  Briefcase,
  CheckCircle2,
  Upload,
} from 'lucide-react';

interface CustomerContact {
  id: string;
  customer_id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: string | null;
  notes: string | null;
  is_primary: boolean;
}

interface Customer {
  id: string;
  name: string;
  customer_type: string | null;
  standing: string | null;
  main_phone: string | null;
  billing_email: string | null;
  billing_postal_address: string | null;
  billing_phone: string | null;
  general_notes: string | null;
  bad_pay: boolean;
  bad_pay_notes: string | null;
  bad_pay_year: string | null;
  bad_pay_amount: string | null;
  bill_day: string | null;
  billing_platform: string | null;
  bill_to_name: string | null;
  address_street: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  credit: string | null;
  contacts: CustomerContact[];
  job_count?: number;
  jobs?: Array<{
    id: string;
    job_number: string | null;
    project_name: string | null;
    status: string | null;
    quote_amount: number | null;
  }>;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [standingFilter, setStandingFilter] = useState('ALL');
  const [badPayOnly, setBadPayOnly] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add Contact form
  const [newContactName, setNewContactName] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactRole, setNewContactRole] = useState('Point of Contact');
  const [newContactNotes, setNewContactNotes] = useState('');
  const [contactNotesDrafts, setContactNotesDrafts] = useState<Record<string, string>>({});
  const [savingContactId, setSavingContactId] = useState<string | null>(null);

  // New Customer modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustType, setNewCustType] = useState('Contractor');
  const [newCustStanding, setNewCustStanding] = useState('Good Standing');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustCity, setNewCustCity] = useState('');
  const [newCustState, setNewCustState] = useState('');
  const [newCustPocName, setNewCustPocName] = useState('');
  const [newCustPocEmail, setNewCustPocEmail] = useState('');
  const [newCustPocPhone, setNewCustPocPhone] = useState('');
  const [isImportingCsv, setIsImportingCsv] = useState(false);

  // Merge Customers modal
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeSearch, setMergeSearch] = useState('');
  const [mergePool, setMergePool] = useState<Customer[]>([]);
  const [isMerging, setIsMerging] = useState(false);

  const fetchCustomers = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (standingFilter !== 'ALL') params.set('standing', standingFilter);
      if (badPayOnly) params.set('badPayOnly', '1');
      const res = await fetch(`/api/customers?${params.toString()}`);
      const data = await res.json();
      if (res.ok && data.customers) {
        setCustomers(data.customers);
        setTotalCustomers(typeof data.total === 'number' ? data.total : data.customers.length);
        setTotalPages(typeof data.totalPages === 'number' ? data.totalPages : 1);
      }
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, standingFilter, badPayOnly, page, pageSize]);

  useEffect(() => {
    const t = setTimeout(fetchCustomers, 200);
    return () => clearTimeout(t);
  }, [fetchCustomers]);

  const loadMergePool = useCallback(async () => {
    const res = await fetch('/api/customers?page=1&pageSize=2000');
    const data = await res.json();
    if (res.ok && data.customers) {
      setMergePool(data.customers);
    }
  }, []);

  const syncContactNotesDrafts = (cust: Customer) => {
    const drafts: Record<string, string> = {};
    for (const c of cust.contacts || []) {
      drafts[c.id] = c.notes || '';
    }
    setContactNotesDrafts(drafts);
  };

  const loadCustomerDetail = async (id: string) => {
    setSelectedId(id);
    const res = await fetch(`/api/customers/${id}`);
    const data = await res.json();
    if (res.ok && data.customer) {
      setSelectedCustomer(data.customer);
      setEditForm(data.customer);
      syncContactNotesDrafts(data.customer);
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setIsSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/customers/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editForm,
          bad_pay: editForm.standing === 'Bad Pay',
        }),
      });
      const data = await res.json();
      if (res.ok && data.customer) {
        setSelectedCustomer(data.customer);
        setEditForm(data.customer);
        syncContactNotesDrafts(data.customer);
        setStatusMsg('Customer saved.');
        await fetchCustomers();
      } else {
        setStatusMsg(`Error: ${data.error || 'Failed to save'}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    if (!newContactName.trim() && !newContactEmail.trim() && !newContactPhone.trim()) return;
    const res = await fetch(`/api/customers/${selectedId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_contact',
        contact: {
          fullName: newContactName.trim(),
          email: newContactEmail.trim(),
          phone: newContactPhone.trim(),
          role: newContactRole.trim() || 'Point of Contact',
          notes: newContactNotes.trim() || null,
        },
      }),
    });
    const data = await res.json();
    if (res.ok && data.customer) {
      setSelectedCustomer(data.customer);
      syncContactNotesDrafts(data.customer);
      setNewContactName('');
      setNewContactEmail('');
      setNewContactPhone('');
      setNewContactRole('Point of Contact');
      setNewContactNotes('');
      await fetchCustomers();
    }
  };

  const handleSaveContactNotes = async (contact: CustomerContact) => {
    if (!selectedId) return;
    const nextNotes = (contactNotesDrafts[contact.id] ?? contact.notes ?? '').trim();
    if (nextNotes === (contact.notes || '').trim()) return;
    setSavingContactId(contact.id);
    try {
      const res = await fetch(`/api/customers/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_contact',
          contactId: contact.id,
          contact: {
            firstName: contact.first_name,
            lastName: contact.last_name,
            fullName: contact.full_name,
            email: contact.email,
            phone: contact.phone,
            role: contact.role,
            notes: nextNotes || null,
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.customer) {
        setSelectedCustomer(data.customer);
        syncContactNotesDrafts(data.customer);
      }
    } finally {
      setSavingContactId(null);
    }
  };

  const handleSetPrimaryContact = async (contactId: string) => {
    if (!selectedId) return;
    const res = await fetch(`/api/customers/${selectedId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'set_primary_contact', contactId }),
    });
    const data = await res.json();
    if (res.ok && data.customer) {
      setSelectedCustomer(data.customer);
      await fetchCustomers();
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!selectedId) return;
    const res = await fetch(`/api/customers/${selectedId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_contact', contactId }),
    });
    const data = await res.json();
    if (res.ok && data.customer) {
      setSelectedCustomer(data.customer);
      await fetchCustomers();
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const res = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newCustName.trim(),
        customerType: newCustType,
        standing: newCustStanding,
        mainPhone: newCustPhone.trim() || null,
        billingEmail: newCustEmail.trim() || null,
        addressCity: newCustCity.trim() || null,
        addressState: newCustState.trim() || null,
        initialContact:
          newCustPocName.trim() || newCustPocEmail.trim() || newCustPocPhone.trim()
            ? {
                fullName: newCustPocName.trim(),
                email: newCustPocEmail.trim(),
                phone: newCustPocPhone.trim(),
                role: 'Primary POC',
              }
            : null,
      }),
    });
    const data = await res.json();
    if (res.ok && data.customer) {
      setShowNewModal(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustEmail('');
      setNewCustCity('');
      setNewCustState('');
      setNewCustPocName('');
      setNewCustPocEmail('');
      setNewCustPocPhone('');
      await fetchCustomers();
      await loadCustomerDetail(data.customer.id);
    }
  };

  const handleMergeCustomers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) return;
    setIsMerging(true);
    try {
      const res = await fetch('/api/customers/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCustomerId: mergeSourceId,
          targetCustomerId: mergeTargetId,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setShowMergeModal(false);
        setMergeSourceId('');
        setMergeTargetId('');
        setStatusMsg('Customers merged successfully. All contacts and jobs were moved.');
        await fetchCustomers();
        await loadCustomerDetail(data.mergedIntoId);
      } else {
        setStatusMsg(`Merge error: ${data.error || 'Failed to merge'}`);
      }
    } finally {
      setIsMerging(false);
    }
  };

  const handleImportBillingCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsImportingCsv(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/customers/import-billing', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(`Billing CSV import error: ${data.error || 'Failed'}`);
        return;
      }
      setStatusMsg(
        `Billing CSV imported: ${data.contactsCreated} created, ${data.contactsUpdated} updated across ${data.matchedCustomers} matched customers.`
      );
      await fetchCustomers();
      if (selectedId) await loadCustomerDetail(selectedId);
    } catch (err: any) {
      setStatusMsg(`Billing CSV import error: ${err?.message || 'Network error'}`);
    } finally {
      setIsImportingCsv(false);
    }
  };

  const mergeCandidates = (mergePool.length > 0 ? mergePool : customers).filter((c) => {
    const q = mergeSearch.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || (c.bill_to_name || '').toLowerCase().includes(q);
  });

  return (
    <div className="bg-white min-h-screen text-slate-900 flex flex-col lg:flex-row">
      <AirtableOrangeSidebar />

      {/* Left Sidebar: Customers List */}
      <aside className="w-full lg:w-72 xl:w-80 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col bg-white shrink-0 lg:max-h-screen">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <h1 className="text-sm font-bold text-slate-900">Customers</h1>
          <div className="flex items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setMergeSourceId(selectedId || '');
                setMergeTargetId('');
                setMergeSearch('');
                loadMergePool();
                setShowMergeModal(true);
              }}
              className="px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold flex items-center gap-1 cursor-pointer"
              title="Merge Customers"
            >
              <GitMerge className="w-3 h-3" />
              <span>Merge</span>
            </button>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>New</span>
            </button>
          </div>
        </div>

        {/* Search & Standing Filter */}
        <div className="px-3 py-2.5 border-b border-slate-200 space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search customers..."
              className="w-full pl-8 pr-7 py-1.5 rounded-md border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <select
              value={standingFilter}
              onChange={(e) => {
                setStandingFilter(e.target.value);
                setBadPayOnly(e.target.value === 'Bad Pay');
                setPage(1);
              }}
              className="flex-1 px-2 py-1 rounded-md border border-slate-200 text-[11px] font-medium bg-white text-slate-700"
            >
              <option value="ALL">All Standings ({totalCustomers.toLocaleString()})</option>
              <option value="Good Standing">Good Standing</option>
              <option value="No History">No History</option>
              <option value="Bad Pay">Bad Pay</option>
              <option value="COD">COD</option>
            </select>
          </div>
        </div>

        {/* Customer Rows */}
        <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
          {isLoading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading customers...</div>
          ) : customers.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">No customers match.</div>
          ) : (
            customers.map((c) => {
              const isSelected = c.id === selectedId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => loadCustomerDetail(c.id)}
                  className={`w-full text-left px-4 py-2.5 transition flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected ? 'bg-slate-100 font-semibold' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="text-xs text-slate-900 truncate">{c.name}</span>
                  {c.standing === 'Bad Pay' && (
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" title="Bad Pay" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Pagination Footer */}
        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
          <span>
            {totalCustomers === 0
              ? '0 of 0'
              : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, totalCustomers)} of ${totalCustomers.toLocaleString()}`}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1 || isLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Prev
            </button>
            <span className="px-1 font-semibold">
              {page}/{totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || isLoading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        </div>
      </aside>

      {/* Right Detail Pane */}
      <div className="flex-1 bg-white overflow-y-auto lg:max-h-[calc(100vh-56px)]">
        {statusMsg && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {statusMsg}
            </span>
            <button onClick={() => setStatusMsg(null)} className="text-emerald-700 hover:underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {!selectedCustomer ? (
          <div className="p-16 text-center text-slate-400 text-xs">
            Select a customer on the left to view or edit details, manage Points of Contact (POCs), or inspect linked jobs.
          </div>
        ) : (
          <div className="flex flex-col">
            {/* Top Customer Name Bar */}
            <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white z-10">
              <h2 className="text-lg font-bold text-slate-900 truncate">
                {selectedCustomer.name}
              </h2>
              <button
                type="button"
                onClick={handleSaveCustomer as any}
                disabled={isSaving}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>

            <div className="p-6 max-w-5xl space-y-5">
              <form onSubmit={handleSaveCustomer} className="space-y-5 text-xs">
                {/* 1. Primary Card (Soft Peach Tint) */}
                <div className="rounded-xl bg-[#fdf1e8] p-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                        Name
                      </label>
                      <input
                        type="text"
                        value={editForm.name || ''}
                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                        Type
                      </label>
                      <select
                        value={editForm.customer_type || 'Contractor'}
                        onChange={(e) => setEditForm({ ...editForm, customer_type: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="Contractor">Contractor</option>
                        <option value="General Contractor">General Contractor</option>
                        <option value="Subcontractor">Subcontractor</option>
                        <option value="Owner / Direct">Owner / Direct</option>
                        <option value="Supplier">Supplier</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                        Standing
                      </label>
                      <select
                        value={editForm.standing || 'No History'}
                        onChange={(e) =>
                          setEditForm({
                            ...editForm,
                            standing: e.target.value,
                            bad_pay: e.target.value === 'Bad Pay',
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="Good Standing">Good Standing</option>
                        <option value="No History">No History</option>
                        <option value="Bad Pay">Bad Pay</option>
                        <option value="COD">COD</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* 2. Conditional Bad Pay Card (Cool Gray Tint — only shown when Standing is Bad Pay) */}
                {editForm.standing === 'Bad Pay' && (
                  <div className="rounded-xl bg-[#f3f5f8] p-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-4">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                            Bad Pay Year
                          </label>
                          <input
                            type="text"
                            value={editForm.bad_pay_year || ''}
                            onChange={(e) => setEditForm({ ...editForm, bad_pay_year: e.target.value })}
                            placeholder="e.g. 2024"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                            Bad Pay Amount
                          </label>
                          <input
                            type="text"
                            value={editForm.bad_pay_amount || ''}
                            onChange={(e) => setEditForm({ ...editForm, bad_pay_amount: e.target.value })}
                            placeholder="e.g. $12,450"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>
                      <div className="space-y-4">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                            Bad Pay Notes
                          </label>
                          <textarea
                            rows={2}
                            value={editForm.bad_pay_notes || ''}
                            onChange={(e) => setEditForm({ ...editForm, bad_pay_notes: e.target.value })}
                            placeholder="Bad pay notes / details..."
                            className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                            Credit
                          </label>
                          <select
                            value={editForm.credit || ''}
                            onChange={(e) => setEditForm({ ...editForm, credit: e.target.value })}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">Select...</option>
                            <option value="Yes">Yes</option>
                            <option value="No">No</option>
                            <option value="Trial Basis">Trial Basis</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. Billing Card (Cool Gray Tint) */}
                <div className="rounded-xl bg-[#f3f5f8] p-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                          Main Phone
                        </label>
                        <input
                          type="text"
                          value={editForm.main_phone || ''}
                          onChange={(e) => setEditForm({ ...editForm, main_phone: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                          Billing Postal Address
                        </label>
                        <textarea
                          rows={3}
                          value={editForm.billing_postal_address || ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, billing_postal_address: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                          Billing Email Address
                        </label>
                        <input
                          type="email"
                          value={editForm.billing_email || ''}
                          onChange={(e) => setEditForm({ ...editForm, billing_email: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                          Billing Phone
                        </label>
                        <input
                          type="text"
                          value={editForm.billing_phone || ''}
                          onChange={(e) => setEditForm({ ...editForm, billing_phone: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                          Billing Platform
                        </label>
                        <input
                          type="text"
                          list="billing-platform-options"
                          value={editForm.billing_platform || ''}
                          onChange={(e) =>
                            setEditForm({ ...editForm, billing_platform: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200/80 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <datalist id="billing-platform-options">
                          <option value="Email" />
                          <option value="Textura" />
                          <option value="Procore" />
                          <option value="GCPay" />
                          <option value="Oracle Textura" />
                        </datalist>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 4. General Notes */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                    General Notes
                  </label>
                  <textarea
                    rows={3}
                    value={editForm.general_notes || ''}
                    onChange={(e) => setEditForm({ ...editForm, general_notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </form>

              {/* 5. Contacts Section (Table with Notes) */}
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-blue-600" />
                    <span>Contacts ({selectedCustomer.contacts?.length || 0})</span>
                  </h3>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-500">
                        <th className="px-3 py-2">Contact</th>
                        <th className="px-3 py-2">Email &amp; Phone</th>
                        <th className="px-3 py-2 min-w-[200px]">Notes</th>
                        <th className="px-3 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedCustomer.contacts || []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-4 text-center text-slate-400">
                            No contacts added yet.
                          </td>
                        </tr>
                      ) : (
                        (selectedCustomer.contacts || []).map((contact) => {
                          const draftVal =
                            contactNotesDrafts[contact.id] ?? contact.notes ?? '';
                          const isDirty =
                            draftVal.trim() !== (contact.notes || '').trim();
                          return (
                            <tr key={contact.id} className="hover:bg-slate-50/70 align-top">
                              <td className="px-3 py-2">
                                <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                                  <span>{contact.full_name || 'Unnamed Contact'}</span>
                                  {contact.is_primary && (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[9px] font-bold uppercase">
                                      Primary
                                    </span>
                                  )}
                                </div>
                                {contact.role && (
                                  <div className="text-[11px] text-slate-500">{contact.role}</div>
                                )}
                              </td>
                              <td className="px-3 py-2 text-[11px] text-slate-600 space-y-0.5">
                                {contact.email && (
                                  <div className="flex items-center gap-1">
                                    <Mail className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{contact.email}</span>
                                  </div>
                                )}
                                {contact.phone && (
                                  <div className="flex items-center gap-1">
                                    <Phone className="w-3 h-3 shrink-0" />
                                    <span>{contact.phone}</span>
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={draftVal}
                                    onChange={(e) =>
                                      setContactNotesDrafts((prev) => ({
                                        ...prev,
                                        [contact.id]: e.target.value,
                                      }))
                                    }
                                    onBlur={() => handleSaveContactNotes(contact)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveContactNotes(contact);
                                      }
                                    }}
                                    placeholder="e.g. Billing, primary for Job X..."
                                    className="w-full px-2 py-1 rounded-md border border-slate-300 bg-white text-[11px] focus:outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                  {isDirty && (
                                    <button
                                      type="button"
                                      disabled={savingContactId === contact.id}
                                      onClick={() => handleSaveContactNotes(contact)}
                                      className="px-2 py-1 rounded-md bg-blue-600 text-white text-[10px] font-bold shrink-0"
                                    >
                                      {savingContactId === contact.id ? '...' : 'Save'}
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {!contact.is_primary && (
                                    <button
                                      type="button"
                                      onClick={() => handleSetPrimaryContact(contact.id)}
                                      className="px-2 py-1 rounded-lg bg-white border border-slate-300 hover:bg-blue-50 text-[10px] font-bold inline-flex items-center gap-1"
                                      title="Set as Primary POC"
                                    >
                                      <Star className="w-3 h-3 text-amber-500" />
                                      <span>Primary</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteContact(contact.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600"
                                    title="Delete contact"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Inline Add POC Form */}
                <form
                  onSubmit={handleAddContact}
                  className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 space-y-2 text-xs"
                >
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    + Add New Point of Contact to {selectedCustomer.name}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <input
                      type="text"
                      value={newContactName}
                      onChange={(e) => setNewContactName(e.target.value)}
                      placeholder="Name / Department"
                      className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="email"
                      value={newContactEmail}
                      onChange={(e) => setNewContactEmail(e.target.value)}
                      placeholder="Email"
                      className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="text"
                      value={newContactPhone}
                      onChange={(e) => setNewContactPhone(e.target.value)}
                      placeholder="Phone"
                      className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <input
                      type="text"
                      value={newContactNotes}
                      onChange={(e) => setNewContactNotes(e.target.value)}
                      placeholder="Notes (e.g. Billing, Job X)"
                      className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold"
                    >
                      Add POC
                    </button>
                  </div>
                </form>
              </div>

              {/* 6. Linked Jobs */}
              <div className="border-t border-slate-200 pt-5 space-y-2">
                <h3 className="text-xs font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
                  <Briefcase className="w-4 h-4 text-emerald-600" />
                  <span>Linked Jobs ({selectedCustomer.jobs?.length || 0})</span>
                </h3>
                {(selectedCustomer.jobs || []).length === 0 ? (
                  <div className="text-xs text-slate-400">No jobs linked to this customer yet.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(selectedCustomer.jobs || []).map((j) => (
                      <Link
                        key={j.id}
                        href={`/jobs/${j.id}`}
                        className="p-2.5 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition text-xs"
                      >
                        <div className="font-bold text-slate-900 truncate">
                          {j.job_number ? `[${j.job_number}] ` : ''}
                          {j.project_name || 'Untitled Job'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {j.status || 'Active'}
                          {j.quote_amount != null
                            ? ` • $${Number(j.quote_amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                            : ''}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* New Customer Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomer}
            className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-xs"
          >
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <h2 className="font-bold text-sm">New Customer</h2>
              <button type="button" onClick={() => setShowNewModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Company / Customer Name *</label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Type</label>
                  <select
                    value={newCustType}
                    onChange={(e) => setNewCustType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Contractor">Contractor</option>
                    <option value="Other Business">Other Business</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Standing</label>
                  <select
                    value={newCustStanding}
                    onChange={(e) => setNewCustStanding(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="Good Standing">Good Standing</option>
                    <option value="No History">No History</option>
                    <option value="COD">COD</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="Main Phone"
                  className="px-3 py-2 rounded-lg border border-slate-300"
                />
                <input
                  type="email"
                  value={newCustEmail}
                  onChange={(e) => setNewCustEmail(e.target.value)}
                  placeholder="Billing Email"
                  className="px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={newCustCity}
                  onChange={(e) => setNewCustCity(e.target.value)}
                  placeholder="City"
                  className="px-3 py-2 rounded-lg border border-slate-300"
                />
                <input
                  type="text"
                  value={newCustState}
                  onChange={(e) => setNewCustState(e.target.value)}
                  placeholder="State"
                  className="px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div className="border-t border-slate-200 pt-3 space-y-2">
                <div className="font-bold text-slate-700">Initial Primary POC (Optional)</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newCustPocName}
                    onChange={(e) => setNewCustPocName(e.target.value)}
                    placeholder="Name / Department"
                    className="col-span-2 px-3 py-2 rounded-lg border border-slate-300"
                  />
                  <input
                    type="email"
                    value={newCustPocEmail}
                    onChange={(e) => setNewCustPocEmail(e.target.value)}
                    placeholder="POC Email"
                    className="px-3 py-2 rounded-lg border border-slate-300"
                  />
                  <input
                    type="text"
                    value={newCustPocPhone}
                    onChange={(e) => setNewCustPocPhone(e.target.value)}
                    placeholder="POC Phone"
                    className="px-3 py-2 rounded-lg border border-slate-300"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                Create Customer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Merge Customers Modal */}
      {showMergeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleMergeCustomers}
            className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-xs"
          >
            <div className="px-5 py-3.5 bg-amber-600 text-white flex items-center justify-between">
              <h2 className="font-bold text-sm flex items-center gap-1.5">
                <GitMerge className="w-4 h-4" />
                <span>Merge Duplicate Customers</span>
              </h2>
              <button type="button" onClick={() => setShowMergeModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-slate-600">
                Moves all Points of Contact and Linked Jobs from the <strong>Duplicate (Source)</strong> customer into the <strong>Keep (Target)</strong> customer, then removes the duplicate.
              </p>
              <input
                type="text"
                value={mergeSearch}
                onChange={(e) => setMergeSearch(e.target.value)}
                placeholder="Filter customer dropdowns..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
              />
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Duplicate Customer to Merge &amp; Remove (Source) *
                </label>
                <select
                  required
                  value={mergeSourceId}
                  onChange={(e) => setMergeSourceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">Select source customer...</option>
                  {mergeCandidates.slice(0, 200).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.contacts?.length || 0} POC, {c.job_count || 0} Jobs)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Customer to Keep (Target) *
                </label>
                <select
                  required
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                >
                  <option value="">Select target customer...</option>
                  {mergeCandidates
                    .filter((c) => c.id !== mergeSourceId)
                    .slice(0, 200)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.contacts?.length || 0} POC, {c.job_count || 0} Jobs)
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowMergeModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isMerging || !mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold"
              >
                {isMerging ? 'Merging...' : 'Merge Customers'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
