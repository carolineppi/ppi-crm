'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Search,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Check,
  UserPlus,
  MapPin,
  Building2,
  Link as LinkIcon,
} from 'lucide-react';
import { AssignmentRule, matchAssignmentRules } from '@/lib/assignment-rules';
import AssignmentRuleOverlay from './AssignmentRuleOverlay';

interface CustomerContactOption {
  id: string;
  full_name: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email: string | null;
  phone: string | null;
  role?: string | null;
  is_primary?: boolean;
}

interface CustomerOption {
  id: string;
  name: string;
  address_city?: string | null;
  address_state?: string | null;
  contacts: CustomerContactOption[];
}

interface AddressPrediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
}

interface ContactFormState {
  selectedContactId: string;
  name: string;
  phone: string;
  email: string;
}

const EMPTY_CONTACT: ContactFormState = {
  selectedContactId: 'custom',
  name: '',
  phone: '',
  email: '',
};

interface CalendarAddBidModalProps {
  isOpen: boolean;
  estimators: string[];
  defaultDueDate?: string;
  assignmentRules?: AssignmentRule[];
  existingBids?: Array<{
    id: string;
    projectName?: string | null;
    clientCompany?: string | null;
    subject?: string;
    bidDueDate?: string | null;
    normalizedAiDueDate?: string | null;
    assignedEstimator?: string | null;
  }>;
  onClose: () => void;
  onCreated: (bidNumber: string | null) => void;
}

function normalizeDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

function getContactDisplayName(c: CustomerContactOption): string {
  return (
    c.full_name ||
    [c.first_name, c.last_name].filter(Boolean).join(' ').trim() ||
    c.email ||
    c.phone ||
    'Unnamed Contact'
  );
}

function findMatchingContacts(
  contacts: CustomerContactOption[],
  state: ContactFormState
): CustomerContactOption[] {
  const qName = state.name.trim().toLowerCase();
  const qEmail = state.email.trim().toLowerCase();
  const qPhone = normalizeDigits(state.phone);

  if (qName.length < 2 && qEmail.length < 3 && qPhone.length < 4) return [];

  return contacts.filter((c) => {
    const cName = getContactDisplayName(c).toLowerCase();
    const cEmail = (c.email || '').trim().toLowerCase();
    const cPhone = normalizeDigits(c.phone || '');

    const nameMatch = qName.length >= 2 && cName.includes(qName);
    const emailMatch = qEmail.length >= 3 && cEmail.includes(qEmail);
    const phoneMatch = qPhone.length >= 4 && cPhone.includes(qPhone);
    return nameMatch || emailMatch || phoneMatch;
  });
}

function parseFreeformAddress(raw: string): {
  street: string;
  city: string;
  state: string;
  zip: string;
} {
  const parts = raw
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { street: '', city: '', state: '', zip: '' };
  if (parts.length === 1) return { street: parts[0], city: '', state: '', zip: '' };
  if (parts.length === 2) return { street: parts[0], city: parts[1], state: '', zip: '' };

  const street = parts[0];
  const city = parts[1];
  const stateZipRaw = parts[2];
  const szMatch = stateZipRaw.match(/^([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/);
  if (szMatch) {
    return { street, city, state: szMatch[1].toUpperCase(), zip: szMatch[2] };
  }
  return { street, city, state: stateZipRaw, zip: '' };
}

export default function CalendarAddBidModal({
  isOpen,
  estimators,
  defaultDueDate,
  assignmentRules = [],
  existingBids = [],
  onClose,
  onCreated,
}: CalendarAddBidModalProps) {
  const [inviteSource, setInviteSource] = useState('Phone Call');
  const [projectName, setProjectName] = useState('');
  const [bidDueDate, setBidDueDate] = useState(defaultDueDate || '');
  const [bidDueTime, setBidDueTime] = useState('2:00 PM');

  // Customer search & selection
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [customersLoaded, setCustomersLoaded] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerOption | null>(null);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const customerBoxRef = useRef<HTMLDivElement>(null);

  // Contact Info (single full-column contact space)
  const [contact, setContact] = useState<ContactFormState>(EMPTY_CONTACT);
  const [contactMatches, setContactMatches] = useState<CustomerContactOption[]>([]);

  // Google Places Address autocomplete
  const [addressQuery, setAddressQuery] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [zip, setZip] = useState('');
  const [predictions, setPredictions] = useState<AddressPrediction[]>([]);
  const [showAddressDropdown, setShowAddressDropdown] = useState(false);
  const [loadingAddress, setLoadingAddress] = useState(false);
  const [placesConfigured, setPlacesConfigured] = useState(true);
  const [showManualAddressParts, setShowManualAddressParts] = useState(false);
  const addressBoxRef = useRef<HTMLDivElement>(null);

  // Other fields
  const [googleDriveFolderUrl, setGoogleDriveFolderUrl] = useState('');
  const [scopeSummary, setScopeSummary] = useState('');
  const [assignedEstimator, setAssignedEstimator] = useState('');

  // Optional parent Contract linking
  const [selectedContract, setSelectedContract] = useState<any | null>(null);
  const [contractQuery, setContractQuery] = useState('');
  const [contractResults, setContractResults] = useState<any[]>([]);
  const [loadingContracts, setLoadingContracts] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (defaultDueDate) {
      setBidDueDate(defaultDueDate);
    }
  }, [defaultDueDate]);

  // Fetch customers once when modal opens
  useEffect(() => {
    if (!isOpen || customersLoaded) return;
    let cancelled = false;
    fetch('/api/customers?pageSize=2000')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.customers)) {
          setCustomers(data.customers);
          setCustomersLoaded(true);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, customersLoaded]);

  // Also query server-side when typing so directories > 2,000 customers are fully searchable
  useEffect(() => {
    const q = customerQuery.trim();
    if (!isOpen || !showCustomerDropdown || q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetch(`/api/customers?pageSize=50&q=${encodeURIComponent(q)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !Array.isArray(data?.customers)) return;
          setCustomers((prev) => {
            const byId = new Map(prev.map((c) => [c.id, c]));
            for (const c of data.customers) byId.set(c.id, c);
            return Array.from(byId.values());
          });
        })
        .catch(() => {});
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, showCustomerDropdown, customerQuery]);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (customerBoxRef.current && !customerBoxRef.current.contains(e.target as Node)) {
        setShowCustomerDropdown(false);
      }
      if (addressBoxRef.current && !addressBoxRef.current.contains(e.target as Node)) {
        setShowAddressDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced Google Places autocomplete
  useEffect(() => {
    const q = addressQuery.trim();
    if (!showAddressDropdown || q.length < 3) {
      setPredictions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingAddress(true);
      try {
        const res = await fetch(`/api/places/autocomplete?input=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (data.configured === false) {
          setPlacesConfigured(false);
          setPredictions([]);
        } else {
          setPlacesConfigured(true);
          setPredictions(Array.isArray(data.predictions) ? data.predictions : []);
        }
      } catch {
        setPredictions([]);
      } finally {
        setLoadingAddress(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [addressQuery, showAddressDropdown]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customers.slice(0, 12);
    return customers
      .filter((c) => {
        const hay = `${c.name || ''} ${c.address_city || ''} ${c.address_state || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 15);
  }, [customers, customerQuery]);

  const matchingRules = useMemo(
    () =>
      matchAssignmentRules(assignmentRules, {
        estimatorName: assignedEstimator,
        contractorName: customerQuery,
        projectName,
      }),
    [assignmentRules, assignedEstimator, customerQuery, projectName]
  );

  const potentialDuplicates = useMemo(() => {
    const proj = projectName.trim().toLowerCase();
    const client = customerQuery.trim().toLowerCase();
    if (!bidDueDate || (!proj && !client) || (proj.length < 4 && client.length < 4)) return [];
    return existingBids.filter((b) => {
      const bDate = b.bidDueDate || b.normalizedAiDueDate;
      if (bDate !== bidDueDate) return false;
      const bProj = (b.projectName || b.subject || '').toLowerCase();
      const bClient = (b.clientCompany || '').toLowerCase();
      const projMatch = proj.length >= 4 && bProj.includes(proj);
      const clientMatch = client.length >= 4 && bClient.includes(client);
      return projMatch || (clientMatch && (!proj || bProj.includes(proj)));
    });
  }, [existingBids, bidDueDate, projectName, customerQuery]);

  const handleSelectCustomer = (c: CustomerOption) => {
    setSelectedCustomer(c);
    setCustomerQuery(c.name);
    setShowCustomerDropdown(false);
    setContact(EMPTY_CONTACT);
    setContactMatches([]);
  };

  const handlePickSavedContact = (contactId: string) => {
    setContactMatches([]);

    if (contactId === 'custom' || !contactId) {
      setContact({ selectedContactId: 'custom', name: '', phone: '', email: '' });
      return;
    }
    const found = selectedCustomer?.contacts?.find((c) => String(c.id) === String(contactId));
    if (!found) return;
    setContact({
      selectedContactId: String(found.id),
      name: getContactDisplayName(found),
      phone: found.phone || '',
      email: found.email || '',
    });
  };

  const handleContactBlur = () => {
    if (!selectedCustomer?.contacts?.length) return;
    if (contact.selectedContactId !== 'custom') return;
    const matches = findMatchingContacts(selectedCustomer.contacts, contact);
    setContactMatches(matches);
  };

  const handleSelectPrediction = async (pred: AddressPrediction) => {
    setAddressQuery(pred.description);
    setShowAddressDropdown(false);
    setLoadingAddress(true);
    try {
      const res = await fetch(`/api/places/details?placeId=${encodeURIComponent(pred.placeId)}`);
      if (res.ok) {
        const parsed = await res.json();
        setStreet(parsed.street || pred.mainText || '');
        setCity(parsed.city || '');
        setStateCode(parsed.state || '');
        setZip(parsed.zip || '');
        if (parsed.formattedAddress) {
          setAddressQuery(parsed.formattedAddress);
        }
      }
    } catch {
      const fallback = parseFreeformAddress(pred.description);
      setStreet(fallback.street);
      setCity(fallback.city);
      setStateCode(fallback.state);
      setZip(fallback.zip);
    } finally {
      setLoadingAddress(false);
    }
  };

  const resetForm = () => {
    setInviteSource('Phone Call');
    setProjectName('');
    setBidDueDate('');
    setBidDueTime('2:00 PM');
    setCustomerQuery('');
    setSelectedCustomer(null);
    setContact(EMPTY_CONTACT);
    setContactMatches([]);
    setAddressQuery('');
    setStreet('');
    setCity('');
    setStateCode('');
    setZip('');
    setPredictions([]);
    setShowManualAddressParts(false);
    setGoogleDriveFolderUrl('');
    setScopeSummary('');
    setAssignedEstimator('');
    setSelectedContract(null);
    setContractQuery('');
    setContractResults([]);
    setError(null);
  };

  // Search or suggest parent Contracts
  useEffect(() => {
    if (!isOpen || selectedContract) return;
    const q = contractQuery.trim();
    const pName = projectName.trim();
    if (q.length < 2 && pName.length < 4 && street.trim().length < 5) {
      setContractResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingContracts(true);
      try {
        const params = new URLSearchParams();
        if (q.length >= 2) {
          params.set('q', q);
        } else {
          if (pName) params.set('projectName', pName);
          if (street.trim()) params.set('street', street.trim());
          if (city.trim()) params.set('city', city.trim());
          if (stateCode.trim()) params.set('state', stateCode.trim());
        }
        const res = await fetch(`/api/contracts/suggest?${params.toString()}`);
        const data = await res.json();
        setContractResults(Array.isArray(data?.suggestions) ? data.suggestions : []);
      } catch {
        setContractResults([]);
      } finally {
        setLoadingContracts(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [isOpen, selectedContract, contractQuery, projectName, street, city, stateCode]);

  if (!isOpen) return null;

  const handleBrowseContracts = async () => {
    setLoadingContracts(true);
    try {
      const res = await fetch('/api/contracts/suggest?browse=1');
      const data = await res.json();
      setContractResults(Array.isArray(data?.suggestions) ? data.suggestions : []);
    } catch {
      setContractResults([]);
    } finally {
      setLoadingContracts(false);
    }
  };

  const handleSelectParentContract = (c: any) => {
    setSelectedContract(c);
    setContractQuery('');
    setContractResults([]);
    if (c.assigned_estimator_name && !assignedEstimator) {
      setAssignedEstimator(c.assigned_estimator_name);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim()) {
      setError('Project / Bid Name is required.');
      return;
    }

    // If user typed an address manually without picking from Google dropdown, parse it
    let finalStreet = street.trim();
    let finalCity = city.trim();
    let finalState = stateCode.trim();
    let finalZip = zip.trim();
    if (!finalStreet && addressQuery.trim()) {
      const parsed = parseFreeformAddress(addressQuery.trim());
      finalStreet = parsed.street;
      finalCity = finalCity || parsed.city;
      finalState = finalState || parsed.state;
      finalZip = finalZip || parsed.zip;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/bid-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteSource,
          projectName: projectName.trim(),
          customerId: selectedCustomer?.id || null,
          clientCompany: customerQuery.trim() || null,
          clientName: contact.name.trim() || null,
          clientPhone: contact.phone.trim() || null,
          clientEmail: contact.email.trim() || null,
          projectAddressStreet: finalStreet || null,
          projectAddressCity: finalCity || null,
          projectAddressState: finalState || null,
          projectAddressZip: finalZip || null,
          bidDueDate: bidDueDate || null,
          bidDueTime: bidDueTime.trim() || null,
          assignedEstimator: assignedEstimator || null,
          googleDriveFolderUrl: googleDriveFolderUrl.trim() || null,
          scopeSummary: scopeSummary.trim() || null,
          notes: scopeSummary.trim() || null,
          contractId: selectedContract?.id || null,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Failed to create bid (HTTP ${res.status})`);
        return;
      }

      // Force reload of customers next time so newly saved contacts appear immediately
      setCustomersLoaded(false);
      resetForm();
      onCreated(data.bidRequest?.bid_number || null);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderContactCard = () => {
    const savedContacts = selectedCustomer?.contacts || [];
    return (
      <div className="w-full relative rounded-lg bg-slate-100/90 border border-slate-200 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">Contact Info</span>
          {selectedCustomer && savedContacts.length > 0 && contact.selectedContactId !== 'custom' && (
            <span className="text-[10px] font-semibold text-emerald-700">Saved Contact</span>
          )}
        </div>

        <input
          type="text"
          value={contact.name}
          onChange={(e) =>
            setContact((prev) => ({ ...prev, selectedContactId: 'custom', name: e.target.value }))
          }
          onBlur={handleContactBlur}
          placeholder="Contact Name"
          className="w-full px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="tel"
            value={contact.phone}
            onChange={(e) =>
              setContact((prev) => ({ ...prev, selectedContactId: 'custom', phone: e.target.value }))
            }
            onBlur={handleContactBlur}
            placeholder="Phone"
            className="w-full px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400"
          />
          <input
            type="email"
            value={contact.email}
            onChange={(e) =>
              setContact((prev) => ({ ...prev, selectedContactId: 'custom', email: e.target.value }))
            }
            onBlur={handleContactBlur}
            placeholder="Email"
            className="w-full px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400"
          />
        </div>

        {contactMatches.length > 0 && (
          <div className="mt-1.5 rounded-md border border-slate-300 bg-white shadow-md overflow-hidden">
            <div className="px-2.5 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-slate-700">
                Matching saved contact found:
              </span>
              <button
                type="button"
                onClick={() => setContactMatches([])}
                className="text-[10px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
              >
                Keep typed
              </button>
            </div>
            <div className="max-h-36 overflow-y-auto divide-y divide-slate-100">
              {contactMatches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handlePickSavedContact(String(m.id))}
                  className="w-full text-left px-2.5 py-1.5 hover:bg-slate-100 transition"
                >
                  <p className="font-semibold text-slate-800 text-[11px]">
                    {getContactDisplayName(m)}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate">
                    {[m.phone, m.email].filter(Boolean).join(' • ') || 'No phone/email'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-300 shadow-2xl w-full max-w-4xl overflow-hidden">
        {/* Minimal clean header */}
        <div className="px-6 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <h3 className="text-sm font-bold text-slate-900">New Invitation to Bid</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 transition"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs max-h-[85vh] overflow-y-auto">
          {/* Row 1: Invitation Source | Project / Bid Name | Due Date / Time */}
          <div className="grid grid-cols-12 gap-4 items-end">
            <div className="col-span-12 sm:col-span-3 md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Invitation Source:
              </label>
              <select
                value={inviteSource}
                onChange={(e) => setInviteSource(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-slate-100 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Phone Call">Phone Call</option>
                <option value="Outside Platform">Outside Platform</option>
                <option value="Walk-In">Walk-In</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="col-span-12 sm:col-span-5 md:col-span-7">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Project / Bid Name *
              </label>
              <input
                type="text"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. Lincoln Elementary School Additions"
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-slate-100 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="col-span-12 sm:col-span-4 md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Due Date / Time
              </label>
              <div className="flex items-center h-9 rounded-md border border-slate-300 bg-slate-100 overflow-hidden focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500">
                <input
                  type="date"
                  value={bidDueDate}
                  onChange={(e) => setBidDueDate(e.target.value)}
                  className="w-[58%] h-full px-2 bg-transparent text-xs text-slate-800 focus:outline-none"
                />
                <div className="w-px h-5 bg-slate-300" />
                <input
                  type="text"
                  value={bidDueTime}
                  onChange={(e) => setBidDueTime(e.target.value)}
                  placeholder="2:00pm"
                  className="w-[42%] h-full px-2 bg-transparent text-xs text-slate-800 text-center focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Row 2: Customer (searchable dropdown) | Address (Google Places Autocomplete) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div ref={customerBoxRef} className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-700">Customer</label>
                {selectedCustomer && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                    <Check className="w-3 h-3" /> Matched ({selectedCustomer.contacts?.length || 0} contacts)
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={customerQuery}
                  onFocus={() => setShowCustomerDropdown(true)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomerQuery(val);
                    setShowCustomerDropdown(true);
                    if (selectedCustomer && val !== selectedCustomer.name) {
                      setSelectedCustomer(null);
                    }
                  }}
                  placeholder="Search or enter customer..."
                  className="w-full h-9 pl-3 pr-9 rounded-md border border-slate-300 bg-slate-100 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <Search className="w-4 h-4 text-slate-600 absolute right-2.5 top-2.5 pointer-events-none" />
              </div>

              {showCustomerDropdown && filteredCustomers.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-300 rounded-lg shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {filteredCustomers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectCustomer(c)}
                      className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center justify-between gap-2 transition"
                    >
                      <div>
                        <p className="font-semibold text-slate-800 text-xs">{c.name}</p>
                        {(c.address_city || c.address_state) && (
                          <p className="text-[11px] text-slate-500">
                            {[c.address_city, c.address_state].filter(Boolean).join(', ')}
                          </p>
                        )}
                      </div>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                        {c.contacts?.length || 0} contacts
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Pop-up Contact Selector Box when a Customer is selected */}
              {selectedCustomer && (
                <div className="mt-2 rounded-md border border-slate-200 bg-slate-100/90 p-2.5 space-y-1.5">
                  <span className="block text-[11px] font-semibold text-slate-700">
                    Saved Contacts for {selectedCustomer.name}
                  </span>

                  {selectedCustomer.contacts && selectedCustomer.contacts.length > 0 ? (
                    <select
                      value={contact.selectedContactId}
                      onChange={(e) => handlePickSavedContact(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-400"
                    >
                      <option value="custom">
                        Select a contact (or type new in Contact Info below)...
                      </option>
                      {selectedCustomer.contacts.map((c) => {
                        const label = [
                          getContactDisplayName(c),
                          c.phone || null,
                          c.email || null,
                        ]
                          .filter(Boolean)
                          .join(' — ');
                        return (
                          <option key={c.id} value={String(c.id)}>
                            {label}
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      No saved contacts yet — type in Contact Info below to save.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div ref={addressBoxRef} className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-700">Address</label>
                <button
                  type="button"
                  onClick={() => setShowManualAddressParts((v) => !v)}
                  className="text-[10px] font-medium text-slate-500 hover:text-blue-600"
                >
                  {showManualAddressParts ? 'Hide parts' : 'Edit street / city / zip'}
                </button>
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={addressQuery}
                  onFocus={() => setShowAddressDropdown(true)}
                  onChange={(e) => {
                    setAddressQuery(e.target.value);
                    setShowAddressDropdown(true);
                  }}
                  placeholder="Search project address..."
                  className="w-full h-9 pl-3 pr-9 rounded-md border border-slate-300 bg-slate-100 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {loadingAddress ? (
                  <Loader2 className="w-4 h-4 text-slate-500 animate-spin absolute right-2.5 top-2.5 pointer-events-none" />
                ) : (
                  <Search className="w-4 h-4 text-slate-600 absolute right-2.5 top-2.5 pointer-events-none" />
                )}
              </div>

              {showAddressDropdown && (predictions.length > 0 || !placesConfigured) && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-300 rounded-lg shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {!placesConfigured ? (
                    <div className="px-3 py-2 text-[11px] text-amber-700 bg-amber-50">
                      Google Places API key not configured (`GOOGLE_MAPS_API_KEY`). Enter address manually or use &ldquo;Edit street / city / zip&rdquo;.
                    </div>
                  ) : (
                    predictions.map((p) => (
                      <button
                        key={p.placeId}
                        type="button"
                        onClick={() => handleSelectPrediction(p)}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-start gap-2 transition"
                      >
                        <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                        <div>
                          <p className="font-semibold text-slate-800 text-xs">{p.mainText}</p>
                          {p.secondaryText && (
                            <p className="text-[11px] text-slate-500">{p.secondaryText}</p>
                          )}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}

              {showManualAddressParts && (
                <div className="mt-2 grid grid-cols-6 gap-1.5">
                  <input
                    type="text"
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="Street"
                    className="col-span-6 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                    className="col-span-3 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    placeholder="State"
                    className="col-span-1 px-2 py-1.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    placeholder="ZIP"
                    className="col-span-2 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Row 3: Contact Info (full left column) | Google Drive Folder */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div>{renderContactCard()}</div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Google Drive Folder
              </label>
              <input
                type="url"
                value={googleDriveFolderUrl}
                onChange={(e) => setGoogleDriveFolderUrl(e.target.value)}
                placeholder="https://drive.google.com/drive/folders/..."
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-slate-100 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {selectedCustomer && (
                <p className="mt-2 text-[11px] text-slate-500 flex items-center gap-1">
                  <UserPlus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  New contact info typed on the left will be saved to {selectedCustomer.name}&rsquo;s contacts.
                </p>
              )}
            </div>
          </div>

          {/* Row 4: Scope Summary & Notes (left) | Link to Contract (right) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Scope Summary &amp; Notes
              </label>
              <textarea
                rows={5}
                value={scopeSummary}
                onChange={(e) => setScopeSummary(e.target.value)}
                placeholder="Scope (e.g. toilet partitions, lockers), phone call details, portal link, walk-in plans..."
                className="w-full p-3 rounded-md border border-slate-300 bg-slate-100 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>Link to Existing Contract (optional)</span>
                </label>
                {selectedContract ? (
                  <button
                    type="button"
                    onClick={() => setSelectedContract(null)}
                    className="text-[11px] font-medium text-rose-600 hover:underline"
                  >
                    Clear (New Contract)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleBrowseContracts}
                    className="text-[11px] font-medium text-blue-700 hover:underline"
                  >
                    Browse recent
                  </button>
                )}
              </div>

              {selectedContract ? (
                <div className="rounded-md border border-blue-200 bg-blue-50/70 p-2.5 space-y-1 text-xs">
                  <div className="flex items-center gap-2">
                    <LinkIcon className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span className="font-mono font-bold text-blue-800">
                      {selectedContract.contract_number}
                    </span>
                    <span className="font-semibold text-slate-900 truncate">
                      {selectedContract.project_name}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {selectedContract.contractors?.length > 0
                      ? `Existing GCs: ${selectedContract.contractors.join(', ')}`
                      : 'No other contractor bids yet'}
                    {selectedContract.assigned_estimator_name
                      ? ` · Est: ${selectedContract.assigned_estimator_name}`
                      : ''}
                  </p>
                  <p className="text-[11px] font-medium text-blue-900">
                    This bid will be added as {selectedContract.contract_number}-# under this parent Contract.
                  </p>
                </div>
              ) : (
                <>
                  <p className="text-[11px] text-slate-500">
                    Leave blank to automatically create a new parent Contract (BID-YY-XXXX-1), or pick an existing Contract if another GC is bidding the same job.
                  </p>
                  <div className="relative">
                    <input
                      type="text"
                      value={contractQuery}
                      onChange={(e) => setContractQuery(e.target.value)}
                      placeholder="Search by BID-26-XXXX, project name, GC, or address..."
                      className="w-full h-8 pl-8 pr-3 rounded-md border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {loadingContracts ? (
                      <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin absolute left-2.5 top-2.5 pointer-events-none" />
                    ) : (
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                    )}
                  </div>

                  {contractResults.length > 0 && (
                    <div className="border border-slate-200 rounded-md bg-white divide-y divide-slate-100 max-h-32 overflow-y-auto shadow-xs">
                      {contractResults.map((c: any) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectParentContract(c)}
                          className="w-full text-left px-2.5 py-1.5 hover:bg-blue-50 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-blue-700 mr-1.5">
                              {c.contract_number}
                            </span>
                            <span className="font-semibold text-slate-900 truncate">
                              {c.project_name}
                            </span>
                            {c.contractors?.length > 0 && (
                              <span className="text-[10px] text-slate-500 ml-1.5">
                                ({c.contractors.join(', ')})
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-semibold text-blue-700 shrink-0">
                            Link →
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {potentialDuplicates.length > 0 && (
            <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-700" />
              <div>
                <p className="font-bold">Possible Duplicate Job on {bidDueDate}:</p>
                {potentialDuplicates.slice(0, 2).map((d) => (
                  <p key={d.id} className="text-[11px]">
                    • {d.projectName || d.subject}
                    {d.clientCompany ? ` (${d.clientCompany})` : ''}
                    {d.assignedEstimator ? ` — Assigned to ${d.assignedEstimator}` : ''}
                  </p>
                ))}
              </div>
            </div>
          )}

          <AssignmentRuleOverlay rules={matchingRules} />

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Row 5: Assign Estimator (left) | Cancel & Create Bid (right) */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="w-full sm:w-56">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Assign Estimator
              </label>
              <select
                value={assignedEstimator}
                onChange={(e) => setAssignedEstimator(e.target.value)}
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-slate-100 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Unassigned (Pending)</option>
                {estimators.map((est) => (
                  <option key={est} value={est}>
                    {est}
                  </option>
                ))}
                <option value="Not Bidding">Not Bidding (Grey)</option>
              </select>
            </div>

            <div className="flex items-center justify-end gap-4">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-2.5 rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSubmitting ? 'Creating...' : 'Create Bid'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
