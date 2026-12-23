export interface FetchAllOptions {
  pageSize?: number;
  maxRows?: number;
}

export interface FetchAllParallelOptions extends FetchAllOptions {
  concurrency?: number;
}

export interface FetchAllResult<T> {
  data: T[];
  error: { message: string } | null;
  truncated: boolean;
}

/**
 * Paginates a Supabase PostgREST query using `.range(from, to)` so results
 * never silently truncate at PostgREST's default 1,000-row response cap.
 *
 * Callers should include a deterministic `.order('id', { ascending: true })`
 * inside `buildQuery` so pages never overlap or skip rows.
 */
export async function fetchAllRows<T = any>(
  buildQuery: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  options: FetchAllOptions = {}
): Promise<FetchAllResult<T>> {
  const pageSize = Math.max(1, Math.min(1000, options.pageSize ?? 1000));
  const maxRows = Math.max(pageSize, options.maxRows ?? 50000);

  const all: T[] = [];
  let from = 0;

  while (all.length < maxRows) {
    const remaining = maxRows - all.length;
    const step = Math.min(pageSize, remaining);
    const to = from + step - 1;

    const { data, error } = await buildQuery(from, to);
    if (error) {
      return { data: [], error, truncated: false };
    }

    const chunk = Array.isArray(data) ? data : [];
    if (chunk.length === 0) {
      return { data: all, error: null, truncated: false };
    }

    all.push(...chunk);

    if (chunk.length < step) {
      return { data: all, error: null, truncated: false };
    }

    from += chunk.length;
  }

  return { data: all, error: null, truncated: true };
}

/**
 * Fetches page 0 with `{ count: 'exact' }` and then dispatches all remaining
 * pages in parallel batches so large tables load in 2–3 round-trips instead
 * of N sequential round-trips.
 */
export async function fetchAllRowsParallel<T = any>(
  buildQuery: (
    from: number,
    to: number,
    withCount: boolean
  ) => PromiseLike<{ data: T[] | null; count?: number | null; error: { message: string } | null }>,
  options: FetchAllParallelOptions = {}
): Promise<FetchAllResult<T>> {
  const pageSize = Math.max(1, Math.min(1000, options.pageSize ?? 1000));
  const maxRows = Math.max(pageSize, options.maxRows ?? 50000);
  const concurrency = Math.max(1, Math.min(10, options.concurrency ?? 6));

  const first = await buildQuery(0, pageSize - 1, true);
  if (first.error) {
    return { data: [], error: first.error, truncated: false };
  }

  const firstChunk = Array.isArray(first.data) ? first.data : [];
  if (firstChunk.length < pageSize) {
    return { data: firstChunk, error: null, truncated: false };
  }

  const rawCount = typeof first.count === 'number' && Number.isFinite(first.count) ? first.count : null;
  if (rawCount === null) {
    // Fallback to sequential tail if count was not returned
    const rest = await fetchAllRows(
      (from, to) => buildQuery(from, to, false),
      { pageSize, maxRows: maxRows - firstChunk.length }
    );
    if (rest.error) return { data: [], error: rest.error, truncated: false };
    return {
      data: firstChunk.concat(rest.data),
      error: null,
      truncated: rest.truncated,
    };
  }

  const targetTotal = Math.min(rawCount, maxRows);
  const truncated = rawCount > maxRows;

  const ranges: Array<[number, number]> = [];
  for (let from = firstChunk.length; from < targetTotal; from += pageSize) {
    const to = Math.min(targetTotal - 1, from + pageSize - 1);
    ranges.push([from, to]);
  }

  const all: T[] = [...firstChunk];
  for (let i = 0; i < ranges.length; i += concurrency) {
    const batch = ranges.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(([from, to]) => buildQuery(from, to, false))
    );
    for (const r of results) {
      if (r.error) {
        return { data: [], error: r.error, truncated: false };
      }
      if (Array.isArray(r.data) && r.data.length > 0) {
        all.push(...r.data);
      }
    }
  }

  return { data: all, error: null, truncated };
}
