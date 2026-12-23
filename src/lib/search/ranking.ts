export type SearchEntityType = 'bid' | 'job' | 'bill' | 'po' | 'customer';

export interface SearchResultItem {
  id: string;
  type: SearchEntityType;
  title: string;
  subtitle: string;
  badge?: string | null;
  meta?: string | null;
  href: string;
  score?: number;
}

export interface RankableSearchItem extends SearchResultItem {
  /** Primary identifiers / names checked before subtitle/haystack (e.g. customer name, job #, project name). */
  matchKeys?: Array<string | null | undefined>;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function scoreSearchItem(query: string, item: RankableSearchItem): number {
  const rawQ = query.trim().toLowerCase();
  const normQ = normalize(query);
  if (!rawQ) return 0;

  const tokens = normQ.split(' ').filter((t) => t.length > 0);
  const primaries = (item.matchKeys && item.matchKeys.length > 0 ? item.matchKeys : [item.title])
    .map((k) => String(k || '').trim())
    .filter(Boolean);

  let bestScore = 0;
  let bestPrimaryLen = Number.POSITIVE_INFINITY;

  for (const p of primaries) {
    const pLower = p.toLowerCase();
    const pNorm = normalize(p);
    let score = 0;

    if (pLower === rawQ || (normQ && pNorm === normQ)) {
      score = 1000;
    } else if (pLower.startsWith(rawQ) || (normQ && pNorm.startsWith(normQ))) {
      score = 800;
    } else if (normQ && ` ${pNorm} `.includes(` ${normQ} `)) {
      score = 680;
    } else if (pLower.includes(rawQ) || (normQ && pNorm.includes(normQ))) {
      score = 560;
    } else if (tokens.length > 0) {
      const matched = tokens.filter((t) => pNorm.includes(t)).length;
      if (matched === tokens.length) {
        score = 440;
      } else if (matched > 0) {
        score = 220 * (matched / tokens.length);
      }
    }

    if (
      score > bestScore ||
      (score === bestScore && p.length < bestPrimaryLen)
    ) {
      bestScore = score;
      bestPrimaryLen = p.length;
    }
  }

  // Fallback check against full title + subtitle
  const titleLower = item.title.toLowerCase();
  const titleNorm = normalize(item.title);
  const subNorm = normalize(item.subtitle);
  const fullNorm = `${titleNorm} ${subNorm}`.trim();

  if (bestScore < 560 && (titleLower.includes(rawQ) || (normQ && titleNorm.includes(normQ)))) {
    bestScore = 520;
  }
  if (bestScore < 320 && normQ && subNorm.includes(normQ)) {
    bestScore = 320;
  }
  if (bestScore < 260 && tokens.length > 0) {
    const matchedAll = tokens.filter((t) => fullNorm.includes(t)).length;
    if (matchedAll === tokens.length) {
      bestScore = Math.max(bestScore, 300);
    } else if (matchedAll > 0) {
      bestScore = Math.max(bestScore, Math.round(150 * (matchedAll / tokens.length)));
    }
  }

  // Slight tie-break bonus for tighter / more concise match (max +49 so it never jumps tiers)
  if (bestPrimaryLen < Number.POSITIVE_INFINITY) {
    const closenessBonus = Math.max(0, 49 - Math.min(49, Math.floor(bestPrimaryLen / 2)));
    bestScore += closenessBonus;
  }

  return bestScore;
}

export function rankSearchItems(query: string, items: RankableSearchItem[]): SearchResultItem[] {
  return items
    .map((item) => ({
      item,
      score: scoreSearchItem(query, item),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.item.title.localeCompare(b.item.title);
    })
    .map(({ item, score }) => {
      const { matchKeys: _unused, ...clean } = item;
      return { ...clean, score };
    });
}
