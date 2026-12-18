import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  extractProductAttributes,
  STORE_CATEGORY_MAP,
} from '@/lib/pricing/product-attributes';

export async function GET(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator', 'pm']);
  if (errorResponse) return errorResponse;
  try {
    const q = (request.nextUrl.searchParams.get('q') || '').trim();
    const manufacturer = (request.nextUrl.searchParams.get('manufacturer') || '').trim();
    const equivalentGroup = (request.nextUrl.searchParams.get('equivalentGroup') || '').trim();
    const equivalentGroupsParam = (request.nextUrl.searchParams.get('equivalentGroups') || '').trim();
    const storeCategory = (request.nextUrl.searchParams.get('storeCategory') || '').trim();
    const attributesParam = (request.nextUrl.searchParams.get('attributes') || '').trim();
    let selectedAttributes: Record<string, string> = {};
    if (attributesParam) {
      try {
        const parsed = JSON.parse(attributesParam);
        if (parsed && typeof parsed === 'object') {
          selectedAttributes = parsed;
        }
      } catch {
        // ignore invalid JSON
      }
    }
    const hasAttrFiltering =
      Boolean(storeCategory && storeCategory !== 'ALL') ||
      Object.keys(selectedAttributes).length > 0;
    const limit = Math.min(200, Math.max(10, Number(request.nextUrl.searchParams.get('limit') || '100')));

    const supabase = createServerSupabaseClient();

    const buildBaseQuery = () => {
      let query = supabase
        .from('manufacturer_price_items')
        .select('*')
        .order('effective_net_price', { ascending: true, nullsFirst: false });

      if (manufacturer && manufacturer !== 'ALL') {
        query = query.eq('manufacturer', manufacturer);
      }

      if (equivalentGroup === '__UNTAGGED__') {
        query = query.is('equivalent_group', null);
      } else if (equivalentGroup) {
        query = query.eq('equivalent_group', equivalentGroup);
      } else if (equivalentGroupsParam) {
        const list = equivalentGroupsParam.split('||').map((s) => s.trim()).filter(Boolean);
        if (list.length > 0) {
          query = query.in('equivalent_group', list);
        }
      }

      if (q) {
        // Support multi-word search by matching each token against sku/alt_sku/description/equivalent_group
        const tokens = q.split(/\s+/).filter(Boolean).slice(0, 4);
        for (const token of tokens) {
          const escaped = token.replace(/[%_]/g, '');
          query = query.or(
            `sku.ilike.%${escaped}%,alt_sku.ilike.%${escaped}%,description.ilike.%${escaped}%,equivalent_group.ilike.%${escaped}%,category.ilike.%${escaped}%`
          );
        }
      }
      return query;
    };

    const allRows: any[] = [];
    if (hasAttrFiltering) {
      // Page through all matching items in 1000-row chunks so higher-priced categories (like Mirrors) across all brands are never cut off
      const pageSize = 1000;
      let from = 0;
      while (from < 15000) {
        const { data: pageRows, error } = await buildBaseQuery().range(from, from + pageSize - 1);
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        if (!pageRows || pageRows.length === 0) break;
        allRows.push(...pageRows);
        if (pageRows.length < pageSize) break;
        from += pageSize;
      }
    } else {
      const { data, error } = await buildBaseQuery().limit(limit);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (data) allRows.push(...data);
    }

    const enriched = allRows.map((row: any) => {
      const extracted = extractProductAttributes(row);
      return {
        ...row,
        store_category: extracted.categoryId,
        store_category_label: extracted.categoryLabel,
        attributes: extracted.attributes,
      };
    });

    const catFiltered =
      storeCategory && storeCategory !== 'ALL'
        ? enriched.filter((it: any) => it.store_category === storeCategory)
        : enriched;

    // Build available facets for the active category (ordered by filter-design-lab field order)
    const facetCounts = new Map<string, Map<string, number>>();
    for (const it of catFiltered) {
      for (const [k, vals] of Object.entries(it.attributes || {})) {
        if (!Array.isArray(vals)) continue;
        if (!facetCounts.has(k)) facetCounts.set(k, new Map());
        const m = facetCounts.get(k)!;
        for (const v of vals) {
          m.set(v, (m.get(v) || 0) + 1);
        }
      }
    }

    const catDef = storeCategory ? STORE_CATEGORY_MAP.get(storeCategory) : null;
    const orderedKeys = catDef
      ? catDef.filterFields.filter((f) => facetCounts.has(f))
      : Array.from(facetCounts.keys());

    const attributeFacets = orderedKeys.map((field) => ({
      field,
      options: Array.from(facetCounts.get(field)!.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count),
    }));

    const activeAttrEntries = Object.entries(selectedAttributes).filter(([, v]) => Boolean(v));
    const finalItems =
      activeAttrEntries.length > 0
        ? catFiltered.filter((it: any) =>
            activeAttrEntries.every(([k, v]) => {
              const vals = it.attributes?.[k];
              return Array.isArray(vals) && vals.includes(v);
            })
          )
        : catFiltered;

    return NextResponse.json({
      items: finalItems.slice(0, limit),
      totalMatched: finalItems.length,
      attributeFacets,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to search pricing' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator']);
  if (errorResponse) return errorResponse;
  try {
    const body = await request.json();
    const { id, equivalentGroup, multiplier } = body;
    if (!id) {
      return NextResponse.json({ error: 'Item id is required' }, { status: 400 });
    }

    const updates: Record<string, any> = {};
    if (equivalentGroup !== undefined) {
      updates.equivalent_group = equivalentGroup ? String(equivalentGroup).trim() : null;
    }
    if (multiplier !== undefined) {
      const mult = Number(multiplier);
      if (!Number.isFinite(mult) || mult <= 0 || mult > 5) {
        return NextResponse.json({ error: 'Invalid multiplier' }, { status: 400 });
      }
      updates.multiplier = mult;
    }

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from('manufacturer_price_items')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ item: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update price item' },
      { status: 500 }
    );
  }
}
