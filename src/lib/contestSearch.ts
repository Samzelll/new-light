import type { Contest } from '@/services/contestService';

export interface ContestSuggestion {
  id: string;
  title: string;
  coverUrl: string | null;
  category: string;
  statusLabel: string;
  matchedTag?: string;
  score: number;
}

export interface SearchSuggestionsResult {
  tags: string[];
  contests: ContestSuggestion[];
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[#_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Bounded Levenshtein edit distance check (true if edit distance <= 1).
 * Fast O(n) check for forgiving typo matching on tokens >= 4 chars.
 */
function isWithinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a === b) return true;

  let i = 0;
  let j = 0;
  let edits = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) {
        i += 1;
      } else if (b.length > a.length) {
        j += 1;
      } else {
        i += 1;
        j += 1;
      }
    }
  }

  if (i < a.length || j < b.length) {
    edits += 1;
  }

  return edits <= 1;
}

/**
 * Checks whether characters of `needle` appear in order inside `haystack`
 * (e.g. "mgl" -> "miss glamour"), only for needles >= 3 chars.
 */
function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 3) return false;
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi += 1) {
    if (haystack[hi] === needle[ni]) {
      ni += 1;
    }
  }
  return ni === needle.length;
}

function getStatusLabel(status: string): string {
  if (status === 'active' || status === 'voting') return 'Voting';
  if (status === 'registration') return 'Registration';
  if (status === 'completed' || status === 'finished') return 'Finished';
  return 'Live';
}

function collectContestTags(contest: Contest): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushTag = (raw?: string | null) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  };

  if (Array.isArray(contest.tags)) {
    contest.tags.forEach((t) => pushTag(t));
  }
  if (contest.categories?.name) {
    pushTag(contest.categories.name);
  }

  return result;
}

function scoreTokenAgainstWords(token: string, words: string[]): number {
  let best = 0;
  for (const word of words) {
    if (!word) continue;
    if (word === token) {
      best = Math.max(best, 100);
    } else if (word.startsWith(token)) {
      best = Math.max(best, 85);
    } else if (word.includes(token)) {
      best = Math.max(best, 65);
    } else if (token.length >= 4 && word.length >= 4) {
      const prefixSlice = word.slice(0, Math.min(word.length, token.length + 1));
      if (isWithinOneEdit(token, word) || isWithinOneEdit(token, prefixSlice)) {
        best = Math.max(best, 48);
      }
    }
  }
  return best;
}

/**
 * Computes relevance score for a contest against a user search query.
 * Searches forgivingly across contest title, tags, category name, and description.
 * Returns 0 if no meaningful match is found.
 */
export function scoreContestMatch(
  contest: Contest,
  rawQuery: string
): { score: number; matchedTag?: string } {
  const trimmed = rawQuery.trim();
  if (!trimmed) return { score: 1 };

  const isTagQuery = trimmed.startsWith('#');
  const normalized = normalizeText(trimmed);
  if (!normalized) return { score: 1 };

  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 0) return { score: 1 };

  const titleNorm = normalizeText(contest.title || '');
  const titleWords = titleNorm.split(' ').filter(Boolean);
  const categoryNorm = normalizeText(contest.categories?.name || '');
  const descNorm = normalizeText(contest.description || '');
  const contestTags = collectContestTags(contest);

  let totalScore = 0;
  let matchedTag: string | undefined;

  // Full phrase bonuses
  if (!isTagQuery) {
    if (titleNorm === normalized) {
      totalScore += 180;
    } else if (titleNorm.startsWith(normalized)) {
      totalScore += 130;
    } else if (titleNorm.includes(normalized)) {
      totalScore += 95;
    }
  }

  // Evaluate each token — every token must match somewhere for multi-word accuracy
  for (const token of tokens) {
    let tokenBest = 0;

    // 1. Tags match (boosted when user types #tag)
    for (const tag of contestTags) {
      const tagNorm = normalizeText(tag);
      const tagWords = tagNorm.split(' ').filter(Boolean);
      const rawTagScore =
        tagNorm === token
          ? 110
          : tagNorm.startsWith(token)
          ? 90
          : scoreTokenAgainstWords(token, tagWords);

      const weightedTagScore = isTagQuery
        ? Math.round(rawTagScore * 1.25)
        : Math.round(rawTagScore * 0.9);

      if (weightedTagScore > tokenBest) {
        tokenBest = weightedTagScore;
        matchedTag = tag;
      }
    }

    // 2. Title match
    if (!isTagQuery) {
      const titleWordScore = scoreTokenAgainstWords(token, titleWords);
      if (titleWordScore > tokenBest) {
        tokenBest = titleWordScore;
      }
    }

    // 3. Category match
    if (categoryNorm) {
      const catWords = categoryNorm.split(' ').filter(Boolean);
      const catScore = Math.round(scoreTokenAgainstWords(token, catWords) * 0.85);
      if (catScore > tokenBest) {
        tokenBest = catScore;
        if (!matchedTag && contest.categories?.name) {
          matchedTag = contest.categories.name;
        }
      }
    }

    // 4. Lower-priority description substring match (only for >= 3 chars)
    if (!isTagQuery && tokenBest === 0 && token.length >= 3 && descNorm.includes(token)) {
      tokenBest = 24;
    }

    // 5. Subsequence fallback on title (e.g. "mgl" -> "miss glamour")
    if (
      !isTagQuery &&
      tokenBest === 0 &&
      token.length >= 3 &&
      isSubsequence(token, titleNorm.replace(/\s+/g, ''))
    ) {
      tokenBest = 30;
    }

    if (tokenBest === 0) {
      return { score: 0 };
    }

    totalScore += tokenBest;
  }

  return { score: totalScore, matchedTag };
}

/**
 * Filters and ranks contests matching the query (highest relevance first).
 */
export function filterAndRankContests(contests: Contest[], rawQuery: string): Contest[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return contests;

  const scored: Array<{ contest: Contest; score: number }> = [];
  for (const contest of contests) {
    const { score } = scoreContestMatch(contest, trimmed);
    if (score > 0) {
      scored.push({ contest, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((item) => item.contest);
}

/**
 * Returns live autocomplete suggestions: matching tags and matching contests.
 */
export function getSearchSuggestions(
  contests: Contest[],
  rawQuery: string,
  limits: { maxTags?: number; maxContests?: number } = {}
): SearchSuggestionsResult {
  const { maxTags = 4, maxContests = 5 } = limits;
  const trimmed = rawQuery.trim();
  const normalized = normalizeText(trimmed);

  if (!normalized) {
    return { tags: [], contests: [] };
  }

  // 1. Gather & score unique tags across all contests
  const tagMap = new Map<string, { label: string; score: number; count: number }>();

  for (const contest of contests) {
    for (const tag of collectContestTags(contest)) {
      const key = tag.toLowerCase();
      const existing = tagMap.get(key);
      if (existing) {
        existing.count += 1;
        continue;
      }

      const tagNorm = normalizeText(tag);
      const tagWords = tagNorm.split(' ').filter(Boolean);
      let tagScore = 0;

      if (tagNorm === normalized) {
        tagScore = 130;
      } else if (tagNorm.startsWith(normalized)) {
        tagScore = 100;
      } else if (tagNorm.includes(normalized)) {
        tagScore = 75;
      } else {
        tagScore = scoreTokenAgainstWords(normalized, tagWords);
      }

      if (tagScore > 0) {
        tagMap.set(key, { label: tag, score: tagScore, count: 1 });
      }
    }
  }

  const tags = Array.from(tagMap.values())
    .sort((a, b) => b.score - a.score || b.count - a.count)
    .slice(0, maxTags)
    .map((t) => t.label);

  // 2. Score & sort matching contests
  const contestSuggestions: ContestSuggestion[] = [];
  for (const contest of contests) {
    const { score, matchedTag } = scoreContestMatch(contest, trimmed);
    if (score > 0) {
      contestSuggestions.push({
        id: contest.id,
        title: contest.title,
        coverUrl: contest.cover_url,
        category: contest.categories?.name || 'Contest',
        statusLabel: getStatusLabel(contest.status),
        matchedTag,
        score,
      });
    }
  }

  contestSuggestions.sort((a, b) => b.score - a.score);

  return {
    tags,
    contests: contestSuggestions.slice(0, maxContests),
  };
}
