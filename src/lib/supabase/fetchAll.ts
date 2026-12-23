export interface FetchAllOptions {
  pageSize?: number;
  maxRows?: number;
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
