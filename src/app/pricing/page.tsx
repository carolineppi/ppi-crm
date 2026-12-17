'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Download,
  Upload,
  Search,
  DollarSign,
  Trash2,
  Check,
  Loader2,
  Tag,
  TrendingDown,
  FileSpreadsheet,
  Sparkles,
  ShoppingCart,
  Plus,
  Minus,
  Printer,
  Save,
  X,
} from 'lucide-react';
import {
  PARENT_CATEGORIES,
  getParentCategoryId,
  getSubCategoryShortLabel,
} from '@/lib/pricing/category-hierarchy';
import { STORE_CATEGORIES } from '@/lib/pricing/product-attributes';
import QuotePrintModal, { QuoteCartItem, QuoteSectionConfig } from '@/components/QuotePrintModal';
import {
  DEFAULT_SCOPE_PRESETS,
  createDefaultSection,
  groupItemsBySection,
} from '@/lib/pricing/quote-sections';

interface PriceBook {
  id: string;
  manufacturer: string;
  book_name: string;
  effective_date: string | null;
  default_multiplier: number;
  item_count: number;
  created_at: string;
}

interface PriceItem {
  id: string;
  price_book_id: string;
  manufacturer: string;
  sku: string;
  alt_sku: string | null;
  description: string;
  category: string | null;
  list_price: number | null;
  distributor_net_price: number | null;
  multiplier: number;
  effective_net_price: number | null;
  map_price: number | null;
  shipping_flat_rate: number | null;
  availability: string | null;
  effective_date: string | null;
  equivalent_group: string | null;
}

const MFG_BADGES: Record<string, string> = {
  Bobrick: 'bg-blue-100 text-blue-800 border-blue-300',
  ASI: 'bg-purple-100 text-purple-800 border-purple-300',
  Bradley: 'bg-amber-100 text-amber-800 border-amber-300',
  Sova: 'bg-emerald-100 text-emerald-800 border-emerald-300',
};

function formatCurrency(val: number | null | undefined): string {
  if (val === null || val === undefined) return '—';
  return `$${Number(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function getFreshnessBadge(dateStr: string | null) {
  if (!dateStr) return { label: 'No Date', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
  const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24));
  if (days <= 90) return { label: dateStr, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (days <= 180) return { label: `${dateStr} (Aging)`, cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  return { label: `${dateStr} (Verify)`, cls: 'bg-rose-50 text-rose-700 border-rose-200' };
}

export default function PricingPage() {
  const [books, setBooks] = useState<PriceBook[]>([]);
  const [items, setItems] = useState<PriceItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMfg, setSelectedMfg] = useState('ALL');
  const [selectedEquivGroup, setSelectedEquivGroup] = useState('');
  const [isSearching, setIsSearching] = useState(false);

  // Upload state
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadMfg, setUploadMfg] = useState('');
  const [uploadDate, setUploadDate] = useState('');
  const [uploadMultiplier, setUploadMultiplier] = useState('1.0');
  const [isUploading, setIsUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Multiplier editing
  const [editingBookMult, setEditingBookMult] = useState<Record<string, string>>({});
  const [editingEquivItemId, setEditingEquivItemId] = useState<string | null>(null);
  const [equivInput, setEquivInput] = useState('');

  // Auto-tagging & staggered category groups
  const [equivGroups, setEquivGroups] = useState<Array<{ group: string; count: number }>>([]);
  const [untaggedCount, setUntaggedCount] = useState<number>(0);
  const [isAutoTagging, setIsAutoTagging] = useState(false);
  const [selectedParentCat, setSelectedParentCat] = useState<string>('ALL');
  const [selectedStoreCat, setSelectedStoreCat] = useState<string>('ALL');
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const [attributeFacets, setAttributeFacets] = useState<
    Array<{ field: string; options: Array<{ value: string; count: number }> }>
  >([]);

  // Quote Cart & Job Linking
  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [cartId, setCartId] = useState<string | null>(null);
  const [cartStorageKey, setCartStorageKey] = useState<string | null>(null);
  const [cartItems, setCartItems] = useState<QuoteCartItem[]>([]);
  const [linkedBidId, setLinkedBidId] = useState<string>('');
  const [linkedContractId, setLinkedContractId] = useState<string>('');
  const [linkedBidDirect, setLinkedBidDirect] = useState<{
    id: string;
    contract_id?: string | null;
    bid_number: string | null;
    project_name: string | null;
    email_subject: string;
    client_company: string | null;
    estimator_status: string | null;
    assigned_estimator_name?: string | null;
  } | null>(null);
  const [cartTitle, setCartTitle] = useState('Job Material Quote');
  const [cartMarkup, setCartMarkup] = useState<string>('0');
  const [cartNotes, setCartNotes] = useState<string>('');
  const [isSavingCart, setIsSavingCart] = useState(false);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartTab, setCartTab] = useState<'active' | 'saved'>('active');
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [bidsList, setBidsList] = useState<Array<{ id: string; contract_id?: string | null; bid_number: string | null; project_name: string | null; email_subject: string; client_company: string | null; estimator_status: string | null; assigned_estimator_name?: string | null }>>([]);
  const [savedCarts, setSavedCarts] = useState<any[]>([]);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [bidSwitchedToQuoted, setBidSwitchedToQuoted] = useState(false);
  const [printSnapshot, setPrintSnapshot] = useState<{
    quoteTitle: string;
    projectName?: string | null;
    contractorName?: string | null;
    bidNumber?: string | null;
    estimatorName?: string | null;
    markupPercent: number;
    notes?: string;
    items: QuoteCartItem[];
    sections?: QuoteSectionConfig[];
    bidSwitchedToQuoted: boolean;
  } | null>(null);
  const [bidLinkSearch, setBidLinkSearch] = useState('');

  // Multi-Section Scope State
  const [cartSections, setCartSections] = useState<QuoteSectionConfig[]>([
    createDefaultSection('Toilet Accessories', 0),
  ]);
  const [activeSectionName, setActiveSectionName] = useState<string>('Toilet Accessories');
  const [newSectionName, setNewSectionName] = useState<string>('');
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(null);
  const [addonDrafts, setAddonDrafts] = useState<Record<string, { label: string; amount: string }>>({});

  // Custom Quote Item state
  const [showCustomItemForm, setShowCustomItemForm] = useState(false);
  const [customItemDesc, setCustomItemDesc] = useState('');
  const [customItemMfg, setCustomItemMfg] = useState('');
  const [customItemSku, setCustomItemSku] = useState('');
  const [customItemQty, setCustomItemQty] = useState('1');
  const [customItemUnitLabel, setCustomItemUnitLabel] = useState('');
  const [customItemCost, setCustomItemCost] = useState('');
  const [suppliersList, setSuppliersList] = useState<Array<{ id: string; name: string }>>([]);

  const fetchBooks = useCallback(async () => {
    const res = await fetch('/api/pricing/books');
    const data = await res.json();
    if (data.books) setBooks(data.books);
  }, []);

  const fetchGroups = useCallback(async () => {
    const res = await fetch('/api/pricing/auto-tag');
    const data = await res.json();
    if (data.groups) setEquivGroups(data.groups);
    if (typeof data.untaggedCount === 'number') setUntaggedCount(data.untaggedCount);
  }, []);

  const fetchItems = useCallback(
    async (
      q: string,
      mfg: string,
      equiv: string,
      parentCatId: string,
      storeCatId = 'ALL',
      attrs: Record<string, string> = {}
    ) => {
      setIsSearching(true);
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (mfg && mfg !== 'ALL') params.set('manufacturer', mfg);
        if (storeCatId && storeCatId !== 'ALL') {
          params.set('storeCategory', storeCatId);
        }
        const activeAttrs = Object.fromEntries(
          Object.entries(attrs).filter(([, v]) => Boolean(v))
        );
        if (Object.keys(activeAttrs).length > 0) {
          params.set('attributes', JSON.stringify(activeAttrs));
        }
        if (equiv) {
          params.set('equivalentGroup', equiv);
        } else if (parentCatId === 'untagged') {
          params.set('equivalentGroup', '__UNTAGGED__');
        } else if (parentCatId !== 'ALL') {
          const matchingGroups = equivGroups
            .filter((g) => getParentCategoryId(g.group) === parentCatId)
            .map((g) => g.group);
          if (matchingGroups.length > 0) {
            params.set('equivalentGroups', matchingGroups.join('||'));
          }
        }
        params.set('limit', '120');

        const res = await fetch(`/api/pricing/search?${params.toString()}`);
        const data = await res.json();
        if (data.items) setItems(data.items);
        setAttributeFacets(Array.isArray(data.attributeFacets) ? data.attributeFacets : []);
      } finally {
        setIsSearching(false);
      }
    },
    [equivGroups]
  );

  const fetchBidsAndCarts = useCallback(async () => {
    try {
      const [bidsRes, cartsRes] = await Promise.all([
        fetch('/api/bid-requests?summary=1&scope=estimator&limit=1000'),
        fetch('/api/pricing/cart'),
      ]);
      const bidsData = await bidsRes.json();
      if (bidsData.bidRequests) {
        setBidsList(
          bidsData.bidRequests.filter(
            (b: any) => b.filter_status !== 'auto_filtered' && b.filter_status !== 'duplicate_folder'
          )
        );
      }
      const cartsData = await cartsRes.json();
      if (cartsData.carts) setSavedCarts(cartsData.carts);
    } catch (err) {
      console.error('Failed to load bids/carts:', err);
    }
  }, []);

  useEffect(() => {
    fetchBooks();
    fetchGroups();
    fetchBidsAndCarts();
    fetch('/api/suppliers')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.suppliers)) setSuppliersList(d.suppliers);
      })
      .catch(() => {});
    if (typeof window !== 'undefined') {
      const mePromise = fetch('/api/me')
        .then((r) => (r.ok ? r.json() : null))
        .then((me) =>
          me?.profile?.id
            ? `ppi_active_quote_cart_v1_${me.profile.id}`
            : 'ppi_active_quote_cart_v1_anon'
        )
        .catch(() => 'ppi_active_quote_cart_v1_anon');

      const sp = new URLSearchParams(window.location.search);
      const bidIdParam = sp.get('bidId');
      const contractIdParam = sp.get('contractId');
      if (bidIdParam || contractIdParam) {
        mePromise.then((k) => setCartStorageKey(k));
        if (bidIdParam) setLinkedBidId(bidIdParam);
        if (contractIdParam) setLinkedContractId(contractIdParam);
        setShowCartDrawer(true);

        const cartParams = new URLSearchParams();
        if (bidIdParam) cartParams.set('bidId', bidIdParam);
        if (contractIdParam) cartParams.set('contractId', contractIdParam);

        // Fetch existing cart + resolve exact Bid/Contract record directly (even if older than recent list)
        const cartPromise = fetch(`/api/pricing/cart?${cartParams.toString()}`)
          .then((r) => r.json())
          .then((d) => {
            if (d.cart) {
              setCartId(d.cart.id);
              if (d.cart.contract_id) setLinkedContractId(d.cart.contract_id);
              if (d.cart.bid_request_id && !bidIdParam) setLinkedBidId(d.cart.bid_request_id);
              setCartTitle(d.cart.title || 'Job Material Quote');
              const mk = Number(d.cart.markup_percent ?? 0);
              setCartMarkup(String(mk));
              setCartNotes(d.cart.notes || '');
              const loadedItems: QuoteCartItem[] = Array.isArray(d.cart.items) ? d.cart.items : [];
              setCartItems(loadedItems);
              const loadedSections: QuoteSectionConfig[] =
                Array.isArray(d.cart.sections) && d.cart.sections.length > 0
                  ? d.cart.sections
                  : [createDefaultSection(loadedItems[0]?.section || 'Toilet Accessories', mk)];
              setCartSections(loadedSections);
              setActiveSectionName(loadedSections[0].name);
            }
            return d.cart || null;
          });

        const detailPromise = bidIdParam
          ? fetch(`/api/bid-requests/${encodeURIComponent(bidIdParam)}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => d?.bidRequest || null)
              .catch(() => null)
          : Promise.resolve(null);

        const contractPromise = contractIdParam
          ? fetch(`/api/contracts/${encodeURIComponent(contractIdParam)}`)
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
          : Promise.resolve(null);

        Promise.all([cartPromise, detailPromise, contractPromise])
          .then(async ([loadedCart, fetchedBid, fetchedContractData]) => {
            let resolvedContractData = fetchedContractData;
            if (!resolvedContractData && fetchedBid?.contract_id) {
              resolvedContractData = await fetch(
                `/api/contracts/${encodeURIComponent(fetchedBid.contract_id)}`
              )
                .then((r) => (r.ok ? r.json() : null))
                .catch(() => null);
            }
            const cObj = resolvedContractData?.contract || null;
            const cBids: any[] = Array.isArray(resolvedContractData?.contractorBids)
              ? resolvedContractData.contractorBids
              : [];
            const fallbackBid = fetchedBid || cBids[0] || null;
            if (fallbackBid) {
              setLinkedBidDirect({
                id: fallbackBid.id,
                contract_id: fallbackBid.contract_id || cObj?.id || contractIdParam || null,
                bid_number: cObj?.contract_number || fallbackBid.bid_number || null,
                project_name: cObj?.project_name || fallbackBid.project_name || null,
                email_subject: cObj?.project_name || fallbackBid.email_subject || 'Contract Bid',
                client_company:
                  (cBids.length > 0
                    ? cBids.map((cb: any) => cb.clientCompany).filter(Boolean).join(', ')
                    : null) ||
                  fallbackBid.client_company ||
                  null,
                estimator_status: fallbackBid.estimator_status || cObj?.status || null,
                assigned_estimator_name:
                  cObj?.assigned_estimator_name ||
                  fallbackBid.raw_payload?.assigned_estimator_name ||
                  null,
              });
              if (!bidIdParam && fallbackBid.id) {
                setLinkedBidId(fallbackBid.id);
              }
              if ((fallbackBid.contract_id || cObj?.id) && !contractIdParam) {
                setLinkedContractId(fallbackBid.contract_id || cObj?.id);
              }
              if (!loadedCart) {
                const titleProj = cObj?.project_name || fallbackBid.project_name || fallbackBid.email_subject;
                if (titleProj) setCartTitle(titleProj);
              }
            } else if (cObj) {
              setLinkedBidDirect({
                id: cObj.id,
                contract_id: cObj.id,
                bid_number: cObj.contract_number || null,
                project_name: cObj.project_name || null,
                email_subject: cObj.project_name || 'Contract',
                client_company: null,
                estimator_status: cObj.status || null,
                assigned_estimator_name: cObj.assigned_estimator_name || null,
              });
              if (!loadedCart && cObj.project_name) {
                setCartTitle(cObj.project_name);
              }
            }
          })
          .finally(() => setCartHydrated(true));
      } else {
        mePromise.then((resolvedKey) => {
          setCartStorageKey(resolvedKey);
          try {
            const raw = localStorage.getItem(resolvedKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object') {
                if (parsed.cartId) setCartId(parsed.cartId);
                if (parsed.linkedBidId) setLinkedBidId(parsed.linkedBidId);
                if (parsed.linkedContractId) setLinkedContractId(parsed.linkedContractId);
                if (parsed.cartTitle) setCartTitle(parsed.cartTitle);
                if (parsed.cartMarkup !== undefined) setCartMarkup(String(parsed.cartMarkup));
                if (parsed.cartNotes !== undefined) setCartNotes(parsed.cartNotes);
                if (Array.isArray(parsed.cartItems)) setCartItems(parsed.cartItems);
                if (Array.isArray(parsed.cartSections) && parsed.cartSections.length > 0) {
                  setCartSections(parsed.cartSections);
                  setActiveSectionName(parsed.activeSectionName || parsed.cartSections[0].name);
                }
              }
            }
          } catch {
            // ignore corrupted localStorage
          }
          setCartHydrated(true);
        });
      }
    }
  }, [fetchBooks, fetchGroups, fetchBidsAndCarts]);

  useEffect(() => {
    if (!cartHydrated || !cartStorageKey || typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        cartStorageKey,
        JSON.stringify({
          cartId,
          linkedBidId,
          linkedContractId,
          cartTitle,
          cartMarkup,
          cartNotes,
          cartItems,
          cartSections,
          activeSectionName,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [cartHydrated, cartStorageKey, cartId, linkedBidId, linkedContractId, cartTitle, cartMarkup, cartNotes, cartItems, cartSections, activeSectionName]);

  useEffect(() => {
    const t = setTimeout(() => {
      fetchItems(
        searchQuery,
        selectedMfg,
        selectedEquivGroup,
        selectedParentCat,
        selectedStoreCat,
        selectedAttributes
      );
    }, 200);
    return () => clearTimeout(t);
  }, [
    searchQuery,
    selectedMfg,
    selectedEquivGroup,
    selectedParentCat,
    selectedStoreCat,
    selectedAttributes,
    fetchItems,
  ]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    setIsUploading(true);
    setStatusMessage(null);
    try {
      const fd = new FormData();
      fd.append('file', uploadFile);
      if (uploadMfg) fd.append('manufacturer', uploadMfg);
      if (uploadDate) fd.append('effectiveDate', uploadDate);
      fd.append('defaultMultiplier', uploadMultiplier || '1.0');

      const res = await fetch('/api/pricing/import', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(`Error: ${data.error || 'Import failed'}`);
        return;
      }

      setStatusMessage(
        `Imported ${data.importedCount} items for ${data.manufacturer} (${uploadFile.name}).`
      );
      setUploadFile(null);
      setUploadMfg('');
      setUploadDate('');
      setUploadMultiplier('1.0');
      setShowUpload(false);
      await fetchBooks();
      await fetchGroups();
      await fetchItems(searchQuery, selectedMfg, selectedEquivGroup, selectedParentCat);
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveBookMultiplier = async (bookId: string) => {
    const val = Number(editingBookMult[bookId]);
    if (!Number.isFinite(val) || val <= 0) return;

    const res = await fetch('/api/pricing/books', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: bookId, defaultMultiplier: val }),
    });
    if (res.ok) {
      setStatusMessage(`Updated multiplier to ${val} and recalculated net prices.`);
      await fetchBooks();
      await fetchItems(searchQuery, selectedMfg, selectedEquivGroup, selectedParentCat);
    }
  };

  const handleDeleteBook = async (book: PriceBook) => {
    if (!confirm(`Delete ${book.manufacturer} (${book.book_name}) and its ${book.item_count} items?`)) {
      return;
    }
    const res = await fetch(`/api/pricing/books?id=${encodeURIComponent(book.id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setStatusMessage(`Removed ${book.book_name}.`);
      await fetchBooks();
      await fetchGroups();
      await fetchItems(searchQuery, selectedMfg, selectedEquivGroup, selectedParentCat);
    }
  };

  const handleAutoTag = async () => {
    setIsAutoTagging(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/pricing/auto-tag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ useAi: true, aiLimit: 120 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(`Error: ${data.error || 'Auto-tagging failed'}`);
        return;
      }
      setStatusMessage(
        `Preliminary tagging complete: ${data.ruleTaggedCount} rule-tagged, ${data.aiTaggedCount} AI-tagged (${data.remainingUntaggedCount} untagged remaining).`
      );
      await fetchGroups();
      await fetchItems(searchQuery, selectedMfg, selectedEquivGroup, selectedParentCat);
    } finally {
      setIsAutoTagging(false);
    }
  };

  const handleSaveEquivGroup = async (itemId: string) => {
    const res = await fetch('/api/pricing/search', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: itemId, equivalentGroup: equivInput.trim() || null }),
    });
    if (res.ok) {
      setEditingEquivItemId(null);
      setEquivInput('');
      await fetchGroups();
      await fetchItems(searchQuery, selectedMfg, selectedEquivGroup, selectedParentCat);
    }
  };

  // Section & Cart Helpers
  const addScopeSection = (rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    setCartSections((prev) => {
      if (prev.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
        return prev;
      }
      const created = createDefaultSection(trimmed, Number(cartMarkup) || 0);
      setExpandedSectionId(created.id);
      return [...prev, created];
    });
    const existing = cartSections.find((s) => s.name.toLowerCase() === trimmed.toLowerCase());
    setActiveSectionName(existing ? existing.name : trimmed);
    setNewSectionName('');
  };

  const updateSectionConfig = (sectionName: string, patch: Partial<QuoteSectionConfig>) => {
    setCartSections((prev) => {
      const idx = prev.findIndex((s) => s.name === sectionName);
      if (idx === -1) {
        return [...prev, { ...createDefaultSection(sectionName, Number(cartMarkup) || 0), ...patch }];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const removeScopeSection = (sectionName: string) => {
    const remaining = cartSections.filter((s) => s.name !== sectionName);
    if (remaining.length === 0) {
      const hasItemsInSection = cartItems.some(
        (it) => (it.section || cartSections[0]?.name) === sectionName
      );
      if (hasItemsInSection) return;
      setCartSections([]);
      setActiveSectionName('');
      setExpandedSectionId(null);
      return;
    }
    const fallbackName = remaining[0].name;
    setCartSections(remaining);
    setCartItems((prev) =>
      prev.map((it) => (it.section === sectionName ? { ...it, section: fallbackName } : it))
    );
    if (activeSectionName === sectionName) {
      setActiveSectionName(fallbackName);
    }
  };

  const addSectionAddon = (sectionName: string) => {
    const draft = addonDrafts[sectionName];
    const label = draft?.label?.trim();
    const amount = Number(draft?.amount);
    if (!label || !Number.isFinite(amount)) return;
    const target = cartSections.find((s) => s.name === sectionName);
    const existingAddons = target?.addons || [];
    updateSectionConfig(sectionName, {
      addons: [
        ...existingAddons,
        { id: `addon-${Date.now()}`, label, amount },
      ],
    });
    setAddonDrafts((prev) => ({ ...prev, [sectionName]: { label: '', amount: '' } }));
  };

  const removeSectionAddon = (sectionName: string, addonId: string) => {
    const target = cartSections.find((s) => s.name === sectionName);
    if (!target) return;
    updateSectionConfig(sectionName, {
      addons: (target.addons || []).filter((a) => a.id !== addonId),
    });
  };

  const moveItemToSection = (priceItemId: string, nextSection: string) => {
    setCartItems((prev) =>
      prev.map((c) => (c.priceItemId === priceItemId ? { ...c, section: nextSection } : c))
    );
  };

  const updateCartItemUnitLabel = (priceItemId: string, unitLabel: string) => {
    setCartItems((prev) =>
      prev.map((c) => (c.priceItemId === priceItemId ? { ...c, unitLabel } : c))
    );
  };

  const ensureScopeSectionExists = (sectionName: string) => {
    setCartSections((prev) => {
      if (prev.some((s) => s.name.toLowerCase() === sectionName.toLowerCase())) return prev;
      return [...prev, createDefaultSection(sectionName, Number(cartMarkup) || 0)];
    });
    if (!activeSectionName) {
      setActiveSectionName(sectionName);
    }
  };

  const addToCart = (item: PriceItem) => {
    const unitCost = Number(item.effective_net_price ?? item.list_price ?? 0);
    const targetSection = activeSectionName || cartSections[0]?.name || 'Toilet Accessories';
    ensureScopeSectionExists(targetSection);
    setCartItems((prev) => {
      const idx = prev.findIndex(
        (c) => c.priceItemId === item.id && (c.section || targetSection) === targetSection
      );
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          priceItemId: item.id,
          manufacturer: item.manufacturer,
          sku: item.sku,
          description: item.description,
          quantity: 1,
          unitCost,
          section: targetSection,
        },
      ];
    });
  };

  const updateCartQty = (priceItemId: string, qty: number) => {
    if (qty <= 0) {
      setCartItems((prev) => prev.filter((c) => c.priceItemId !== priceItemId));
      return;
    }
    setCartItems((prev) =>
      prev.map((c) => (c.priceItemId === priceItemId ? { ...c, quantity: qty } : c))
    );
  };

  const updateCartItemCost = (priceItemId: string, unitCost: number) => {
    const safeCost = Number.isFinite(unitCost) && unitCost >= 0 ? unitCost : 0;
    setCartItems((prev) =>
      prev.map((c) => (c.priceItemId === priceItemId ? { ...c, unitCost: safeCost } : c))
    );
  };

  const addCustomItemToCart = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const desc = customItemDesc.trim();
    if (!desc) return;
    const qty = Math.max(1, Math.floor(Number(customItemQty) || 1));
    const unitCost = Math.max(0, Number(customItemCost) || 0);
    const mfg = customItemMfg.trim() || 'Custom';
    const sku = customItemSku.trim() || 'CUSTOM';
    const customId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const targetSection = activeSectionName || cartSections[0]?.name || 'Toilet Accessories';
    ensureScopeSectionExists(targetSection);

    setCartItems((prev) => [
      ...prev,
      {
        priceItemId: customId,
        manufacturer: mfg,
        sku,
        description: desc,
        quantity: qty,
        unitCost,
        section: targetSection,
        unitLabel: customItemUnitLabel.trim() || undefined,
      },
    ]);
    setCustomItemDesc('');
    setCustomItemMfg('');
    setCustomItemSku('');
    setCustomItemQty('1');
    setCustomItemUnitLabel('');
    setCustomItemCost('');
    setShowCustomItemForm(false);
    setCartTab('active');
    setShowCartDrawer(true);
  };

  const draftCarts = savedCarts.filter((c) => c.status === 'draft');

  const clearActiveCart = () => {
    setCartId(null);
    setCartItems([]);
    setCartSections([createDefaultSection('Toilet Accessories', 0)]);
    setActiveSectionName('Toilet Accessories');
    setExpandedSectionId(null);
    setLinkedBidId('');
    setCartTitle('Job Material Quote');
    setCartMarkup('0');
    setCartNotes('');
    setBidLinkSearch('');
    if (typeof window !== 'undefined' && cartStorageKey) {
      try {
        localStorage.removeItem(cartStorageKey);
      } catch {
        // ignore
      }
    }
  };

  const saveOrPrintCart = async (mode: 'draft' | 'quoted', overrideCart?: any) => {
    const targetItems: QuoteCartItem[] = overrideCart
      ? Array.isArray(overrideCart.items)
        ? overrideCart.items
        : []
      : cartItems;
    if (targetItems.length === 0) return;

    const targetSections: QuoteSectionConfig[] = overrideCart
      ? Array.isArray(overrideCart.sections)
        ? overrideCart.sections
        : []
      : cartSections;
    const targetId = overrideCart ? overrideCart.id : cartId;
    const targetBidId = overrideCart ? overrideCart.bid_request_id || '' : linkedBidId;
    const targetContractId = overrideCart
      ? overrideCart.contract_id || ''
      : linkedContractId || linkedBid?.contract_id || '';
    const targetTitle = overrideCart ? overrideCart.title || 'Job Material Quote' : cartTitle;
    const targetMarkup = overrideCart ? Number(overrideCart.markup_percent ?? 0) : Number(cartMarkup) || 0;
    const targetNotes = overrideCart ? overrideCart.notes || '' : cartNotes;
    const targetBid = bidsList.find((b) => b.id === targetBidId) || (linkedBidDirect?.id === targetBidId ? linkedBidDirect : null);

    setIsSavingCart(true);
    setBidSwitchedToQuoted(false);
    try {
      const res = await fetch('/api/pricing/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: targetId,
          bidRequestId: targetBidId || null,
          contractId: targetContractId || null,
          title: targetTitle,
          markupPercent: targetMarkup,
          notes: targetNotes,
          items: targetItems,
          sections: targetSections,
          status: mode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(`Error: ${data.error || 'Failed to save quote cart'}`);
        return;
      }

      if (mode === 'quoted') {
        const switched = Boolean(targetBidId);
        setBidSwitchedToQuoted(switched);
        setPrintSnapshot({
          quoteTitle: targetTitle,
          projectName: targetBid?.project_name || targetBid?.email_subject,
          contractorName: targetBid?.client_company,
          bidNumber: targetBid?.bid_number,
          estimatorName: targetBid?.assigned_estimator_name || null,
          markupPercent: targetMarkup,
          notes: targetNotes,
          items: targetItems,
          sections: targetSections,
          bidSwitchedToQuoted: switched,
        });
        setShowPrintModal(true);
      } else {
        setStatusMessage('Bid saved to Saved Bids and active cart cleared.');
      }

      if (!overrideCart || overrideCart.id === cartId) {
        clearActiveCart();
      }
      await fetchBidsAndCarts();
    } finally {
      setIsSavingCart(false);
    }
  };

  const handleUploadRevisionPdf = async (file: File) => {
    setIsParsingPdf(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/pricing/parse-quote-pdf', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(`Error: ${data.error || 'Failed to read PDF quote'}`);
        return;
      }
      const parsedItems: QuoteCartItem[] = Array.isArray(data.items) ? data.items : [];
      if (parsedItems.length === 0) {
        setStatusMessage('No line items were detected in that PDF quote.');
        return;
      }
      setCartId(null);
      setCartTitle(data.title || file.name.replace(/\.pdf$/i, '') || 'Revised Quote');
      setCartNotes(data.notes || '');
      setCartItems(parsedItems);
      if (data.bidNumber) {
        const matchedBid = bidsList.find(
          (b) => b.bid_number && b.bid_number.toLowerCase() === String(data.bidNumber).toLowerCase()
        );
        if (matchedBid) setLinkedBidId(matchedBid.id);
      }
      setCartTab('active');
      setStatusMessage(`Loaded ${parsedItems.length} line item(s) from PDF into the active cart for revision.`);
    } finally {
      setIsParsingPdf(false);
    }
  };

  const parentCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const g of equivGroups) {
      const pid = getParentCategoryId(g.group);
      counts[pid] = (counts[pid] || 0) + g.count;
    }
    return counts;
  }, [equivGroups]);

  const activeSubGroups = useMemo(() => {
    if (selectedParentCat === 'ALL' || selectedParentCat === 'untagged') return [];
    return equivGroups.filter((g) => getParentCategoryId(g.group) === selectedParentCat);
  }, [equivGroups, selectedParentCat]);

  const totalCartQty = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.quantity, 0),
    [cartItems]
  );

  const cartSubtotalCost = useMemo(
    () => cartItems.reduce((sum, it) => sum + it.unitCost * it.quantity, 0),
    [cartItems]
  );

  const groupedCartSections = useMemo(
    () => groupItemsBySection(cartItems, cartSections, Number(cartMarkup) || 0),
    [cartItems, cartSections, cartMarkup]
  );

  const cartGrandTotal = useMemo(
    () => groupedCartSections.reduce((sum, g) => sum + g.totals.sectionTotal, 0),
    [groupedCartSections]
  );

  const linkedBid = useMemo(
    () =>
      (linkedBidDirect &&
      (linkedBidDirect.id === linkedBidId ||
        (linkedContractId && linkedBidDirect.contract_id === linkedContractId))
        ? linkedBidDirect
        : null) || bidsList.find((b) => b.id === linkedBidId) || null,
    [bidsList, linkedBidId, linkedBidDirect, linkedContractId]
  );

  const filteredBidsForLink = useMemo(() => {
    const q = bidLinkSearch.trim().toLowerCase();
    if (!q) return bidsList.slice(0, 30);
    return bidsList
      .filter((b) => {
        const num = (b.bid_number || '').toLowerCase();
        const proj = (b.project_name || '').toLowerCase();
        const subj = (b.email_subject || '').toLowerCase();
        const gc = (b.client_company || '').toLowerCase();
        return num.includes(q) || proj.includes(q) || subj.includes(q) || gc.includes(q);
      })
      .slice(0, 40);
  }, [bidsList, bidLinkSearch]);

  const manufacturers = ['ALL', ...Array.from(new Set(books.map((b) => b.manufacturer)))];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="bg-slate-900 text-white px-4 sm:px-6 py-4 border-b border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
              title="Back to Dispatch & Calendar"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-lg font-bold flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-400" />
                <span>Manufacturer Price Book &amp; Cost Comparison</span>
              </h1>
              <p className="text-xs text-slate-400">
                Search SKUs &amp; specs across all uploaded manufacturer sheets sorted by cheapest net cost
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCartTab('active');
                setShowCustomItemForm(true);
                setShowCartDrawer(true);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
              title="Add a custom item (e.g. Toilet Partitions, Custom Mirrors) to the quote cart"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Custom Item</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCartDrawer(true)}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Quote Cart ({totalCartQty})</span>
            </button>
            <Link
              href="/pricing/books"
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Price Sheet</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
        {statusMessage && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900 flex items-center justify-between">
            <span>{statusMessage}</span>
            <button onClick={() => setStatusMessage(null)} className="text-blue-600 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Top Search Bar + Category Strip */}
        <section className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3.5">
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU, old SKU, or product (e.g. 'grab bar 36', 'baby changing', 'soap dispenser', '265')..."
              className="w-full pl-11 pr-10 py-3 text-sm bg-slate-50 border border-slate-300 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* All Categories listed below search */}
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">
              Categories:
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedStoreCat('ALL');
                setSelectedParentCat('ALL');
                setSelectedEquivGroup('');
                setSelectedAttributes({});
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                selectedStoreCat === 'ALL' && selectedParentCat === 'ALL' && !selectedEquivGroup
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              All Categories
            </button>
            {STORE_CATEGORIES.map((cat) => {
              const isSelected = selectedStoreCat === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedStoreCat(isSelected ? 'ALL' : cat.id);
                    setSelectedParentCat('ALL');
                    setSelectedEquivGroup('');
                    setSelectedAttributes({});
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Main 2-Column Storefront: Left Filter Sidebar + Right Results */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Filter By */}
          <aside className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-5 lg:sticky lg:top-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                Filter By
              </h2>
              {(selectedMfg !== 'ALL' ||
                selectedStoreCat !== 'ALL' ||
                selectedParentCat !== 'ALL' ||
                selectedEquivGroup ||
                Object.values(selectedAttributes).some(Boolean) ||
                searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMfg('ALL');
                    setSelectedStoreCat('ALL');
                    setSelectedParentCat('ALL');
                    setSelectedEquivGroup('');
                    setSelectedAttributes({});
                    setSearchQuery('');
                  }}
                  className="text-[11px] font-bold text-blue-600 hover:underline"
                >
                  Clear All
                </button>
              )}
            </div>

            {/* Category-Specific Attribute Filters (from filter-design-lab) */}
            {selectedStoreCat !== 'ALL' && attributeFacets.length > 0 && (
              <div className="space-y-4 pb-4 border-b border-slate-100">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-800">
                  {STORE_CATEGORIES.find((c) => c.id === selectedStoreCat)?.label} Filters
                </div>
                {attributeFacets.map((facet) => (
                  <div key={facet.field} className="space-y-1">
                    <div className="text-[11px] font-bold text-slate-700">{facet.field}</div>
                    <div className="space-y-0.5 max-h-40 overflow-y-auto pr-1">
                      {facet.options.map((opt) => {
                        const isActive = selectedAttributes[facet.field] === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              setSelectedAttributes((prev) => ({
                                ...prev,
                                [facet.field]: isActive ? '' : opt.value,
                              }))
                            }
                            className={`w-full text-left px-2.5 py-1 rounded-lg text-xs flex items-center justify-between transition-colors ${
                              isActive
                                ? 'bg-indigo-600 text-white font-bold'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="truncate">{opt.value}</span>
                            <span
                              className={`text-[10px] font-bold ml-2 ${
                                isActive ? 'text-indigo-100' : 'text-slate-400'
                              }`}
                            >
                              {opt.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Category-Specific Labels (legacy equivalent groups fallback) */}
            {activeSubGroups.length > 0 && (
              <div className="space-y-2 pb-4 border-b border-slate-100">
                <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-blue-800">
                  {PARENT_CATEGORIES.find((c) => c.id === selectedParentCat)?.label || 'Category'} Labels
                </h3>
                <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => setSelectedEquivGroup('')}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between transition-colors ${
                      !selectedEquivGroup
                        ? 'bg-blue-50 text-blue-700 font-bold border border-blue-200'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>All in Category</span>
                  </button>
                  {activeSubGroups.map((g) => {
                    const active = selectedEquivGroup === g.group;
                    return (
                      <button
                        key={g.group}
                        type="button"
                        onClick={() => setSelectedEquivGroup(active ? '' : g.group)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                          active
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">{getSubCategoryShortLabel(g.group)}</span>
                        <span
                          className={`text-[10px] font-bold ml-2 ${
                            active ? 'text-indigo-100' : 'text-slate-400'
                          }`}
                        >
                          {g.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Brands Filter */}
            <div className="space-y-2 pb-4 border-b border-slate-100">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Brands
              </h3>
              <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                {manufacturers.map((mfg) => {
                  const active = selectedMfg === mfg;
                  return (
                    <button
                      key={mfg}
                      type="button"
                      onClick={() => setSelectedMfg(mfg)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-2 transition-colors ${
                        active
                          ? 'bg-slate-900 text-white font-bold'
                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          active ? 'bg-emerald-400' : 'bg-slate-300'
                        }`}
                      />
                      <span className="truncate">
                        {mfg === 'ALL' ? 'All Brands' : mfg}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Categories Filter (repeated in sidebar) */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Categories
              </h3>
              <div className="space-y-1 max-h-64 overflow-y-auto pr-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStoreCat('ALL');
                    setSelectedParentCat('ALL');
                    setSelectedEquivGroup('');
                    setSelectedAttributes({});
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                    selectedStoreCat === 'ALL' && selectedParentCat === 'ALL'
                      ? 'bg-slate-900 text-white font-bold'
                      : 'text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span>All Categories</span>
                </button>
                {STORE_CATEGORIES.map((cat) => {
                  const active = selectedStoreCat === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedStoreCat(active ? 'ALL' : cat.id);
                        setSelectedParentCat('ALL');
                        setSelectedEquivGroup('');
                        setSelectedAttributes({});
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors ${
                        active
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Download Original Price Books */}
            {books.length > 0 && (
              <div className="space-y-2 pt-4 border-t border-slate-100">
                <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Download Price Books
                </h3>
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {books
                    .filter((b) => selectedMfg === 'ALL' || b.manufacturer === selectedMfg)
                    .map((b) => (
                      <a
                        key={b.id}
                        href={`/api/pricing/books/${encodeURIComponent(b.id)}/download`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-xs transition-colors group"
                        title={`Download ${b.book_name}`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 group-hover:text-blue-800 truncate">
                            {b.manufacturer}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{b.book_name}</div>
                        </div>
                        <Download className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0" />
                      </a>
                    ))}
                </div>
              </div>
            )}
          </aside>

          {/* Right Column: Results Table */}
          <div className="lg:col-span-9 space-y-3">
            <div className="bg-white px-4 py-2.5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="flex items-center gap-1 font-medium">
                  <TrendingDown className="w-3.5 h-3.5 text-emerald-600" />
                  Sorted by <strong>cheapest effective net cost</strong> first
                </span>
                {selectedEquivGroup && (
                  <button
                    type="button"
                    onClick={() => setSelectedEquivGroup('')}
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200"
                  >
                    {getSubCategoryShortLabel(selectedEquivGroup)} ✕
                  </button>
                )}
              </div>
              <span className="font-semibold text-slate-700">
                {isSearching ? 'Searching...' : `Showing ${items.length} matching items`}
              </span>
            </div>

            <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-600 uppercase text-[10px] font-bold tracking-wider border-b border-slate-200">
                  <th className="py-2.5 px-3">Mfg</th>
                  <th className="py-2.5 px-3">SKU</th>
                  <th className="py-2.5 px-3">Description &amp; Category</th>
                  <th className="py-2.5 px-3 text-right">List Price</th>
                  <th className="py-2.5 px-3 text-right">Mult / Source</th>
                  <th className="py-2.5 px-3 text-right">Net Cost</th>
                  <th className="py-2.5 px-3 text-right">MAP / Ship</th>
                  <th className="py-2.5 px-3">Equivalent Group</th>
                  <th className="py-2.5 px-3 text-right">Quote Cart</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      {books.length === 0
                        ? 'Upload a price sheet to start comparing prices.'
                        : 'No matching items found. Try another SKU or keyword.'}
                    </td>
                  </tr>
                ) : (
                  items.map((item, idx) => {
                    const isCheapest = idx === 0 && item.effective_net_price !== null;
                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-slate-50/80 ${isCheapest ? 'bg-emerald-50/50' : ''}`}
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              MFG_BADGES[item.manufacturer] || 'bg-slate-100 text-slate-800 border-slate-200'
                            }`}
                          >
                            {item.manufacturer}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                          <div>{item.sku}</div>
                          {item.alt_sku && (
                            <div className="text-[10px] text-slate-500 font-normal">
                              Old: {item.alt_sku}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 max-w-md">
                          <div className="font-medium text-slate-900">{item.description}</div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-1.5 flex-wrap mt-1">
                            {(item as any).store_category_label && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                                {(item as any).store_category_label}
                              </span>
                            )}
                            {Object.entries(((item as any).attributes || {}) as Record<string, string[]>)
                              .flatMap(([k, vals]) => vals.map((v) => ({ k, v })))
                              .slice(0, 6)
                              .map(({ k, v }) => (
                                <span
                                  key={`${k}:${v}`}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200"
                                  title={k}
                                >
                                  {v}
                                </span>
                              ))}
                            {item.availability && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                                {item.availability}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600 whitespace-nowrap">
                          {formatCurrency(item.list_price)}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {item.distributor_net_price !== null ? (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                              Direct Net
                            </span>
                          ) : (
                            <span className="font-mono text-slate-600">×{item.multiplier}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span
                            className={`font-mono font-black text-sm ${
                              isCheapest ? 'text-emerald-700' : 'text-slate-900'
                            }`}
                          >
                            {formatCurrency(item.effective_net_price)}
                          </span>
                          {isCheapest && (
                            <div className="text-[9px] font-bold text-emerald-700 uppercase">
                              Cheapest
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[11px] text-slate-500 whitespace-nowrap">
                          <div>MAP: {formatCurrency(item.map_price)}</div>
                          {item.shipping_flat_rate !== null && (
                            <div>Ship: {formatCurrency(item.shipping_flat_rate)}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {editingEquivItemId === item.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={equivInput}
                                onChange={(e) => setEquivInput(e.target.value)}
                                placeholder="e.g. 36in Grab Bar"
                                className="w-28 px-1.5 py-0.5 text-[11px] border border-blue-300 rounded"
                                autoFocus
                              />
                              <button
                                onClick={() => handleSaveEquivGroup(item.id)}
                                className="p-1 bg-blue-600 text-white rounded"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </div>
                          ) : item.equivalent_group ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => setSelectedEquivGroup(item.equivalent_group || '')}
                                className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold hover:bg-indigo-100"
                              >
                                {item.equivalent_group}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingEquivItemId(item.id);
                                  setEquivInput(item.equivalent_group || '');
                                }}
                                className="text-[10px] text-slate-400 hover:text-slate-700"
                              >
                                Edit
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setEditingEquivItemId(item.id);
                                setEquivInput('');
                              }}
                              className="text-[11px] text-slate-400 hover:text-blue-600 flex items-center gap-1"
                            >
                              <Tag className="w-3 h-3" />
                              <span>Tag Group</span>
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {(() => {
                            const inCart = cartItems.find((c) => c.priceItemId === item.id);
                            return (
                              <button
                                type="button"
                                onClick={() => addToCart(item)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors inline-flex items-center gap-1 ${
                                  inCart
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                    : 'bg-blue-600 text-white border-blue-600 hover:bg-blue-500'
                                }`}
                              >
                                <Plus className="w-3 h-3" />
                                <span>{inCart ? `In Cart (${inCart.quantity})` : 'Add'}</span>
                              </button>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
          </div>
        </div>
      </main>

      {/* Slide-Over Job Quote Cart Drawer */}
      {showCartDrawer && (
        <div
          onClick={() => setShowCartDrawer(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setShowCartDrawer(false);
          }}
          className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-xs flex justify-end"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col border-l border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-emerald-400" />
                <div>
                  <h2 className="text-sm font-bold">Job Quote Cart ({totalCartQty} items)</h2>
                  <p className="text-[11px] text-slate-400">
                    Link to a job, save draft, or print PDF quote
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCartDrawer(false)}
                className="px-2.5 py-1.5 rounded-lg text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 flex items-center gap-1 text-xs font-bold"
                title="Close Cart & Browse Catalog"
              >
                <X className="w-4 h-4" />
                <span>Close</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {/* Active Cart vs Saved Bids Tabs & PDF Revision Upload */}
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCartTab('active')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                      cartTab === 'active'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Active Cart ({cartItems.reduce((sum, it) => sum + it.quantity, 0)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCartTab('saved')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                      cartTab === 'saved'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Saved Bids ({draftCarts.length})
                  </button>
                </div>
                {cartTab === 'active' && (cartItems.length > 0 || cartId || linkedBidId) && (
                  <button
                    type="button"
                    onClick={clearActiveCart}
                    className="text-[11px] font-semibold text-rose-600 hover:text-rose-700"
                  >
                    Clear Cart
                  </button>
                )}
              </div>

              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer transition">
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                <span>{isParsingPdf ? 'Reading Printed PDF Quote...' : 'Upload Printed PDF Bid for Revision'}</span>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  disabled={isParsingPdf}
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) handleUploadRevisionPdf(file);
                  }}
                />
              </label>

              {cartTab === 'saved' ? (
                <div className="space-y-2.5">
                  {draftCarts.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 border border-dashed border-slate-300 rounded-xl">
                      No saved draft bids yet. Save an active cart to hold it here, or print a saved bid to mark it Bid Submitted and remove it from this list.
                    </div>
                  ) : (
                    draftCarts.map((c) => {
                      const itemsArr: QuoteCartItem[] = Array.isArray(c.items) ? c.items : [];
                      const bidObj = bidsList.find((b) => b.id === c.bid_request_id);
                      const costSum = itemsArr.reduce((sum, it) => sum + it.unitCost * it.quantity, 0);
                      const quoteSum = costSum * (1 + (Number(c.markup_percent ?? 0) || 0) / 100);
                      return (
                        <div
                          key={c.id}
                          className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{c.title}</div>
                              <div className="text-[11px] text-slate-500">
                                {itemsArr.length} lines • Quote Total: <strong>{formatCurrency(quoteSum)}</strong>
                              </div>
                              {bidObj && (
                                <div className="text-[11px] text-emerald-700 font-semibold truncate mt-0.5">
                                  Bid {bidObj.bid_number ? `#${bidObj.bid_number}` : ''} — {bidObj.project_name || bidObj.email_subject}
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCartId(c.id);
                                setLinkedBidId(c.bid_request_id || '');
                                setCartTitle(c.title || 'Job Material Quote');
                                const mk = Number(c.markup_percent ?? 0);
                                setCartMarkup(String(mk));
                                setCartNotes(c.notes || '');
                                setCartItems(itemsArr);
                                const loadedSections: QuoteSectionConfig[] =
                                  Array.isArray(c.sections) && c.sections.length > 0
                                    ? c.sections
                                    : [createDefaultSection(itemsArr[0]?.section || 'Toilet Accessories', mk)];
                                setCartSections(loadedSections);
                                setActiveSectionName(loadedSections[0].name);
                                setCartTab('active');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-[11px] font-bold"
                            >
                              Load into Cart
                            </button>
                            <button
                              type="button"
                              disabled={isSavingCart || itemsArr.length === 0}
                              onClick={() => saveOrPrintCart('quoted', c)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-50"
                            >
                              <Printer className="w-3 h-3" />
                              <span>Print / PDF</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                <>

              {/* Link to Job / Bid (Searchable by Bid # or Name) */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold uppercase text-slate-500">
                  Link to Bid / Job (Printing marks bid as Bid Submitted)
                </label>

                {linkedBid ? (
                  <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-300 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-blue-900 truncate">
                        {linkedBid.bid_number ? `[${linkedBid.bid_number}] ` : ''}
                        {linkedBid.project_name || linkedBid.email_subject}
                      </div>
                      {linkedBid.client_company && (
                        <div className="text-[11px] text-blue-700 truncate">
                          {linkedBid.client_company}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLinkedBidId('');
                        setLinkedContractId('');
                        setLinkedBidDirect(null);
                        setBidLinkSearch('');
                      }}
                      className="px-2 py-1 rounded-lg bg-white border border-blue-200 text-[11px] font-bold text-blue-800 hover:bg-blue-100 flex-shrink-0"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={bidLinkSearch}
                        onChange={(e) => setBidLinkSearch(e.target.value)}
                        placeholder="Search by Bid # (e.g. 2026-001) or bid/project name..."
                        className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      {bidLinkSearch && (
                        <button
                          type="button"
                          onClick={() => setBidLinkSearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                      {filteredBidsForLink.length === 0 ? (
                        <div className="p-2.5 text-center text-[11px] text-slate-400">
                          No matching bids found.
                        </div>
                      ) : (
                        filteredBidsForLink.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setLinkedBidId(b.id);
                              setLinkedContractId(b.contract_id || '');
                              setLinkedBidDirect(null);
                              setCartTitle(b.project_name || b.email_subject || 'Job Material Quote');
                              setBidLinkSearch('');
                            }}
                            className="w-full text-left px-2.5 py-1.5 hover:bg-blue-50 transition-colors"
                          >
                            <div className="font-semibold text-slate-900 truncate">
                              {b.bid_number ? (
                                <span className="font-mono text-blue-700 mr-1.5">[{b.bid_number}]</span>
                              ) : null}
                              {b.project_name || b.email_subject}
                            </div>
                            {b.client_company && (
                              <div className="text-[10px] text-slate-500 truncate">
                                {b.client_company}
                              </div>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Quote Title
                  </label>
                  <input
                    type="text"
                    value={cartTitle}
                    onChange={(e) => setCartTitle(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Default Markup %
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={cartMarkup}
                    onChange={(e) => setCartMarkup(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-right font-mono"
                  />
                </div>
              </div>

              {/* Scope Sections Selector & Quick-Add */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase text-slate-600">
                    Scope Sections (Active target for + Add)
                  </span>
                  <span className="text-[10px] font-semibold text-blue-700">
                    Adding to: <strong>{activeSectionName || 'None'}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {cartSections.length === 0 && (
                    <span className="text-[10px] text-slate-400 italic">
                      No scope selected — click a preset below or add a custom scope.
                    </span>
                  )}
                  {cartSections.map((sec) => {
                    const isActive = sec.name === activeSectionName;
                    const secCount = cartItems.filter(
                      (it) => (it.section || cartSections[0]?.name) === sec.name
                    ).length;
                    const canRemove = cartSections.length > 1 || secCount === 0;
                    return (
                      <div
                        key={sec.id}
                        className={`inline-flex items-center rounded-lg text-[11px] font-bold border transition ${
                          isActive
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveSectionName(sec.name)}
                          className="px-2.5 py-1 rounded-l-lg text-left"
                        >
                          {sec.name} ({secCount})
                        </button>
                        {canRemove && (
                          <button
                            type="button"
                            onClick={() => removeScopeSection(sec.name)}
                            className={`pr-2 pl-1 py-1 rounded-r-lg transition ${
                              isActive
                                ? 'text-blue-100 hover:text-white'
                                : 'text-slate-400 hover:text-rose-600'
                            }`}
                            title={`Remove ${sec.name} scope section`}
                            aria-label={`Remove ${sec.name} scope section`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                  {DEFAULT_SCOPE_PRESETS.filter(
                    (preset) => !cartSections.some((s) => s.name.toLowerCase() === preset.toLowerCase())
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => addScopeSection(preset)}
                      className="px-2 py-0.5 rounded-md border border-dashed border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-300 text-[10px] font-semibold text-slate-600"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newSectionName}
                    onChange={(e) => setNewSectionName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addScopeSection(newSectionName);
                      }
                    }}
                    placeholder="Custom scope name (e.g. Visual Display, Lockers)..."
                    className="flex-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => addScopeSection(newSectionName)}
                    disabled={!newSectionName.trim()}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-[11px] font-bold"
                  >
                    + Add Scope
                  </button>
                </div>
              </div>

              {/* Cart Items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Items in Quote ({cartItems.length} lines)
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCustomItemForm((prev) => !prev)}
                    className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{showCustomItemForm ? 'Close Custom Form' : 'Add Custom Item'}</span>
                  </button>
                </div>

                {showCustomItemForm && (
                  <form
                    onSubmit={addCustomItemToCart}
                    className="p-3 rounded-xl border border-amber-300 bg-amber-50/70 space-y-2.5"
                  >
                    <div className="text-[11px] font-bold text-amber-900">
                      Add Custom / Non-Catalog Item → <span className="underline">{activeSectionName}</span>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">
                        Item Description *
                      </label>
                      <input
                        type="text"
                        required
                        value={customItemDesc}
                        onChange={(e) => setCustomItemDesc(e.target.value)}
                        placeholder="e.g. Toilet Partitions, Custom Frameless Mirror 36x48..."
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">
                          Manufacturer / Supplier
                        </label>
                        <input
                          type="text"
                          list="custom-item-suppliers-list"
                          value={customItemMfg}
                          onChange={(e) => setCustomItemMfg(e.target.value)}
                          placeholder="Select supplier or type custom..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                        <datalist id="custom-item-suppliers-list">
                          {suppliersList.map((s) => (
                            <option key={s.id} value={s.name} />
                          ))}
                        </datalist>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">
                          SKU / Part #
                        </label>
                        <input
                          type="text"
                          value={customItemSku}
                          onChange={(e) => setCustomItemSku(e.target.value)}
                          placeholder="CUSTOM"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">
                          Quantity
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={customItemQty}
                          onChange={(e) => setCustomItemQty(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">
                          Unit Label
                        </label>
                        <input
                          type="text"
                          value={customItemUnitLabel}
                          onChange={(e) => setCustomItemUnitLabel(e.target.value)}
                          placeholder="e.g. Stalls"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-600 mb-0.5">
                          Unit Net Cost ($)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={customItemCost}
                          onChange={(e) => setCustomItemCost(e.target.value)}
                          placeholder="0.00"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowCustomItemForm(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!customItemDesc.trim()}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold"
                      >
                        Add to Quote
                      </button>
                    </div>
                  </form>
                )}

                {cartItems.length === 0 ? (
                  <div className="p-6 text-center text-slate-500 border border-dashed border-slate-300 rounded-xl space-y-3">
                    <p>
                      Click <strong>+ Add</strong> on any product in the price book or add a custom item to build this job&apos;s quote.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCartDrawer(false)}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Browse Price Book &amp; Add Items</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowCustomItemForm(true)}
                        className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Custom Item</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {groupedCartSections.map((group) => {
                      const { sectionName, config, items: secItems, totals } = group;
                      const isExpanded = expandedSectionId === config.id;
                      const secMarkupMult = 1 + (Number(config.markupPercent ?? cartMarkup) || 0) / 100;
                      const addonDraft = addonDrafts[sectionName] || { label: '', amount: '' };

                      return (
                        <div
                          key={sectionName}
                          className="rounded-xl border border-slate-300 bg-white overflow-hidden shadow-2xs"
                        >
                          {/* Section Header */}
                          <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                                <span>{sectionName}</span>
                                <span className="text-[10px] font-semibold text-slate-500">
                                  ({secItems.length} lines)
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-600">
                                {config.pricingMode === 'furnish_and_install' ? (
                                  <span>
                                    Furnish &amp; Install:{' '}
                                    <strong>{formatCurrency(totals.furnishSell + totals.installSell)}</strong>
                                  </span>
                                ) : (
                                  <span>
                                    Furnish: <strong>{formatCurrency(totals.furnishSell)}</strong>
                                    {totals.installSell > 0 && (
                                      <> • Install: <strong>{formatCurrency(totals.installSell)}</strong></>
                                    )}
                                  </span>
                                )}
                                {totals.addonsTotal > 0 && (
                                  <> • Add-ons: <strong>{formatCurrency(totals.addonsTotal)}</strong></>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSectionId(isExpanded ? null : config.id)
                                }
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                                  isExpanded
                                    ? 'bg-slate-800 text-white border-slate-800'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                {isExpanded ? 'Hide Options' : 'Notes & Pricing'}
                              </button>
                              {cartSections.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeScopeSection(sectionName)}
                                  className="p-1 text-slate-400 hover:text-rose-600"
                                  title="Remove scope section (moves items to first remaining section)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Collapsible Section Pricing & Notes */}
                          {isExpanded && (
                            <div className="p-3 bg-slate-50 border-b border-slate-200 space-y-2.5 text-[11px]">
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                                  Pricing Display Mode
                                </label>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSectionConfig(sectionName, {
                                        pricingMode: 'furnish_only_plus_install',
                                      })
                                    }
                                    className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold ${
                                      config.pricingMode === 'furnish_only_plus_install'
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-white text-slate-700 border-slate-300'
                                    }`}
                                  >
                                    Furnish Only + Add to Install
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSectionConfig(sectionName, {
                                        pricingMode: 'furnish_and_install',
                                      })
                                    }
                                    className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold ${
                                      config.pricingMode === 'furnish_and_install'
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-white text-slate-700 border-slate-300'
                                    }`}
                                  >
                                    Furnish &amp; Install Combined
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-4 gap-1.5">
                                <div>
                                  <label className="block text-[9px] font-bold uppercase text-slate-500 mb-0.5">
                                    Markup %
                                  </label>
                                  <input
                                    type="number"
                                    step="0.5"
                                    value={config.markupPercent}
                                    onChange={(e) =>
                                      updateSectionConfig(sectionName, {
                                        markupPercent: Number(e.target.value) || 0,
                                      })
                                    }
                                    className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white font-mono text-right"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[9px] font-bold uppercase text-slate-500 mb-0.5">
                                    Freight ($)
                                  </label>
                                  <input
                                    type="number"
                                    step="1"
                                    min={0}
                                    value={config.freight}
                                    onChange={(e) =>
                                      updateSectionConfig(sectionName, {
                                        freight: Number(e.target.value) || 0,
                                      })
                                    }
                                    className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white font-mono text-right"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[9px] font-bold uppercase text-slate-500 mb-0.5">
                                    Tax %
                                  </label>
                                  <input
                                    type="number"
                                    step="0.5"
                                    min={0}
                                    value={config.taxPercent}
                                    onChange={(e) =>
                                      updateSectionConfig(sectionName, {
                                        taxPercent: Number(e.target.value) || 0,
                                      })
                                    }
                                    className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white font-mono text-right"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[9px] font-bold uppercase text-slate-500 mb-0.5">
                                    Install ($)
                                  </label>
                                  <input
                                    type="number"
                                    step="1"
                                    min={0}
                                    value={config.installCost}
                                    onChange={(e) =>
                                      updateSectionConfig(sectionName, {
                                        installCost: Number(e.target.value) || 0,
                                      })
                                    }
                                    className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white font-mono text-right"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                                  Furnish Sell Override ($) — Calc: {formatCurrency(totals.calculatedMaterialSell)}
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  value={config.materialSellOverride ?? ''}
                                  onChange={(e) =>
                                    updateSectionConfig(sectionName, {
                                      materialSellOverride:
                                        e.target.value === '' ? null : Number(e.target.value),
                                    })
                                  }
                                  placeholder="Leave blank to use calculated Furnish Sell"
                                  className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-0.5">
                                  Section Notes (Printed bold inside this scope box)
                                </label>
                                <textarea
                                  rows={2}
                                  value={config.notes || ''}
                                  onChange={(e) =>
                                    updateSectionConfig(sectionName, { notes: e.target.value })
                                  }
                                  placeholder="e.g. As Manufactured by ASI and Bobrick as Specified..."
                                  className="w-full px-2 py-1 rounded border border-slate-300 bg-white"
                                />
                              </div>

                              {/* Optional Add-ons / Alternates */}
                              <div className="space-y-1.5">
                                <div className="text-[10px] font-bold uppercase text-slate-500">
                                  Section Add-Ons / Alternates
                                </div>
                                {(config.addons || []).map((ad) => (
                                  <div
                                    key={ad.id}
                                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white border border-slate-200"
                                  >
                                    <span className="truncate font-semibold">{ad.label}</span>
                                    <div className="flex items-center gap-1.5 flex-shrink-0">
                                      <span className="font-mono font-bold">
                                        {formatCurrency(ad.amount)}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => removeSectionAddon(sectionName, ad.id)}
                                        className="text-slate-400 hover:text-rose-600"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={addonDraft.label}
                                    onChange={(e) =>
                                      setAddonDrafts((prev) => ({
                                        ...prev,
                                        [sectionName]: { ...addonDraft, label: e.target.value },
                                      }))
                                    }
                                    placeholder="e.g. ADD FOR (8) SEMI RECESSED FIRE CABINETS"
                                    className="flex-1 px-2 py-1 rounded border border-slate-300 bg-white text-[11px]"
                                  />
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={addonDraft.amount}
                                    onChange={(e) =>
                                      setAddonDrafts((prev) => ({
                                        ...prev,
                                        [sectionName]: { ...addonDraft, amount: e.target.value },
                                      }))
                                    }
                                    placeholder="$"
                                    className="w-20 px-2 py-1 rounded border border-slate-300 bg-white text-[11px] font-mono"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => addSectionAddon(sectionName)}
                                    className="px-2 py-1 rounded bg-slate-800 text-white text-[10px] font-bold"
                                  >
                                    Add
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Section Line Items */}
                          <div className="divide-y divide-slate-100">
                            {secItems.length === 0 ? (
                              <div className="p-3 text-center text-[11px] text-slate-400">
                                No items in {sectionName} yet. Select this scope above and add items.
                              </div>
                            ) : (
                              secItems.map((it) => {
                                const sellUnit = it.unitCost * secMarkupMult;
                                const isCustom = it.priceItemId.startsWith('custom-');
                                return (
                                  <div
                                    key={`${sectionName}-${it.priceItemId}`}
                                    className="p-2.5 flex items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                        <span>
                                          {it.manufacturer} • <span className="font-mono">{it.sku}</span>
                                        </span>
                                        {isCustom && (
                                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold uppercase">
                                            Custom
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-600 truncate">
                                        {it.description}
                                      </div>
                                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                        {isCustom ? (
                                          <label className="inline-flex items-center gap-1">
                                            <span>Net: $</span>
                                            <input
                                              type="number"
                                              step="0.01"
                                              min={0}
                                              value={it.unitCost}
                                              onChange={(e) =>
                                                updateCartItemCost(
                                                  it.priceItemId,
                                                  Number(e.target.value)
                                                )
                                              }
                                              className="w-20 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px] text-slate-900"
                                            />
                                          </label>
                                        ) : (
                                          <span>Net: {formatCurrency(it.unitCost)}</span>
                                        )}
                                        <span>
                                          → Sell: <strong>{formatCurrency(sellUnit)}</strong>
                                        </span>
                                        {cartSections.length > 1 && (
                                          <select
                                            value={it.section || sectionName}
                                            onChange={(e) =>
                                              moveItemToSection(it.priceItemId, e.target.value)
                                            }
                                            className="px-1 py-0.5 rounded border border-slate-200 bg-slate-50 text-[10px] text-slate-700"
                                            title="Move item to another scope section"
                                          >
                                            {cartSections.map((s) => (
                                              <option key={s.id} value={s.name}>
                                                {s.name}
                                              </option>
                                            ))}
                                          </select>
                                        )}
                                        <input
                                          type="text"
                                          value={it.unitLabel || ''}
                                          onChange={(e) =>
                                            updateCartItemUnitLabel(it.priceItemId, e.target.value)
                                          }
                                          placeholder="unit (e.g. Stalls)"
                                          className="w-24 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 text-[10px] text-slate-700"
                                        />
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(it.priceItemId, it.quantity - 1)}
                                        className="p-1 rounded bg-white border border-slate-300 hover:bg-slate-100"
                                      >
                                        <Minus className="w-3 h-3" />
                                      </button>
                                      <input
                                        type="number"
                                        min={1}
                                        value={it.quantity}
                                        onChange={(e) =>
                                          updateCartQty(
                                            it.priceItemId,
                                            Number(e.target.value) || 1
                                          )
                                        }
                                        className="w-11 text-center font-bold py-0.5 border border-slate-300 rounded bg-white"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(it.priceItemId, it.quantity + 1)}
                                        className="p-1 rounded bg-white border border-slate-300 hover:bg-slate-100"
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => updateCartQty(it.priceItemId, 0)}
                                        className="p-1 text-slate-400 hover:text-rose-600 ml-1"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Quote Notes / Clarifications
                </label>
                <textarea
                  rows={2}
                  value={cartNotes}
                  onChange={(e) => setCartNotes(e.target.value)}
                  placeholder="e.g. Furnish Only — Freight Included, Lead time 2-3 weeks..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
                </>
              )}
            </div>

            {/* Cart Footer */}
            {cartTab === 'active' && (
              <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">Material Cost: {formatCurrency(cartSubtotalCost)}</span>
                  <span className="text-sm font-black text-slate-900">
                    Quote Total: {formatCurrency(cartGrandTotal)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCartDrawer(false)}
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Items</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSavingCart || cartItems.length === 0}
                    onClick={() => saveOrPrintCart('draft')}
                    className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Draft</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSavingCart || cartItems.length === 0}
                    onClick={() => saveOrPrintCart('quoted')}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print / PDF</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <QuotePrintModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        quoteTitle={printSnapshot?.quoteTitle ?? cartTitle}
        projectName={printSnapshot?.projectName ?? (linkedBid?.project_name || linkedBid?.email_subject)}
        contractorName={printSnapshot?.contractorName ?? linkedBid?.client_company}
        bidNumber={printSnapshot?.bidNumber ?? linkedBid?.bid_number}
        estimatorName={printSnapshot?.estimatorName ?? linkedBid?.assigned_estimator_name}
        markupPercent={printSnapshot?.markupPercent ?? (Number(cartMarkup) || 0)}
        notes={printSnapshot?.notes ?? cartNotes}
        items={printSnapshot?.items ?? cartItems}
        sections={printSnapshot?.sections ?? cartSections}
        bidSwitchedToQuoted={printSnapshot?.bidSwitchedToQuoted ?? bidSwitchedToQuoted}
      />
    </div>
  );
}
