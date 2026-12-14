import { getActiveAuthUser } from '@/lib/firebase';
import { apiFetch } from '@/lib/apiClient';
import type { ContestStatus, ContestType } from '@/constants/contestTypes';
import type { ContestAnalyticsMeta } from '@/types/analytics';
import { getContestSwissConfig, saveContestSwissConfig } from './analyticsService';

export interface ContestRuleSection {
  title: string;
  body: string;
}

export interface ContestSponsorProduct {
  label: string;
  url: string;
}

export interface ContestSponsor {
  name: string;
  tagline?: string;
  website?: string;
  products?: ContestSponsorProduct[];
}

export interface ContestStage {
  name: string;
  dateRange: string;
  status?: 'done' | 'active' | 'upcoming';
}

export interface Contest {
  id: string;
  title: string;
  description: string | null;
  rules: string | null;
  prize?: string | null;
  quickRules?: string[];
  rulesSections?: ContestRuleSection[];
  gallery_photos?: string[];
  tags?: string[];
  sponsors?: ContestSponsor[];
  stages?: ContestStage[];
  type: ContestType;
  status: ContestStatus;
  visibility?: 'public' | 'private';
  feed_listing_status?: 'none' | 'pending' | 'approved' | 'rejected';
  category_id: string | null;
  cover_url: string | null;
  max_participants: number | null;
  group_size: number;
  registration_start: string | null;
  registration_end: string | null;
  voting_start: string | null;
  voting_end: string | null;
  created_by: string;
  is_featured: boolean;
  swiss_enabled?: boolean;
  swiss_rounds_total?: number;
  current_round?: number;
  created_at: string;
  updated_at: string;
  participants_count?: number;
  votes_count?: number;
  categories?: { name: string; slug: string; icon_url: string | null } | null;
}

export interface ContestFilters {
  status?: ContestStatus | 'all';
  type?: ContestType | 'all';
  category_id?: string;
  featured?: boolean;
  includePausedOrBlocked?: boolean;
}

export interface CreateContestPayload {
  title: string;
  description?: string;
  rules?: string;
  prize?: string;
  tags?: string[];
  type: ContestType;
  status?: ContestStatus;
  category_id?: string;
  cover_url?: string;
  max_participants?: number | null;
  group_size?: number;
  swiss_enabled?: boolean;
  swiss_rounds_total?: number;
  registration_start?: string;
  registration_end?: string;
  voting_start?: string;
  voting_end?: string;
  is_featured?: boolean;
  analytics_meta?: Partial<ContestAnalyticsMeta>;
}

function enrichContestMetadata(c: Contest): Contest {
  const swissCfg = getContestSwissConfig(c.id);

  return {
    ...c,
    swiss_enabled:
      c.swiss_enabled !== undefined
        ? c.swiss_enabled
        : swissCfg
        ? swissCfg.swiss_enabled
        : c.type === 'standard',
    swiss_rounds_total:
      c.swiss_rounds_total !== undefined
        ? c.swiss_rounds_total
        : swissCfg
        ? swissCfg.swiss_rounds_total
        : 3,
    current_round:
      c.current_round !== undefined
        ? c.current_round
        : swissCfg
        ? swissCfg.current_round
        : 1,
    categories: c.categories ?? null,
  };
}

const CONTEST_CACHE_TTL_MS = 2 * 60 * 1000;
const contestMemoryCache = new Map<string, { data: Contest; ts: number }>();
const inflightContestPrefetch = new Map<string, Promise<Contest | null>>();

function setCachedContest(contest: Contest | null) {
  if (!contest?.id) return;
  contestMemoryCache.set(contest.id, { data: contest, ts: Date.now() });
}

export function getCachedContest(id: string): Contest | null {
  if (!id) return null;
  const hit = contestMemoryCache.get(id);
  if (hit && Date.now() - hit.ts < CONTEST_CACHE_TTL_MS) {
    return enrichContestMetadata(hit.data);
  }
  return null;
}

export function invalidateContestCache(id?: string): void {
  if (id) {
    contestMemoryCache.delete(id);
  } else {
    contestMemoryCache.clear();
  }
}

export async function prefetchContestById(id: string): Promise<Contest | null> {
  if (!id) return null;
  const hit = contestMemoryCache.get(id);
  if (hit && Date.now() - hit.ts < CONTEST_CACHE_TTL_MS) {
    return hit.data;
  }
  const existing = inflightContestPrefetch.get(id);
  if (existing) return existing;

  const task = getContestById(id)
    .then((res) => res.data)
    .catch(() => null)
    .finally(() => {
      inflightContestPrefetch.delete(id);
    });

  inflightContestPrefetch.set(id, task);
  return task;
}

/**
 * Fetches contests exclusively from Cloud SQL PostgreSQL via /api/contests.
 * No local seed or mock records are merged.
 */
export async function getContests(
  filters: ContestFilters = {}
): Promise<{ data: Contest[]; error: string | null }> {
  const qs = filters.includePausedOrBlocked ? '?includePausedOrBlocked=true' : '';
  const res = await apiFetch<Contest[]>(`/api/contests${qs}`);
  if (res.error) {
    return { data: [], error: res.error };
  }

  const sqlContests = Array.isArray(res.data)
    ? res.data.map((row) => enrichContestMetadata(row))
    : [];

  for (const item of sqlContests) {
    setCachedContest(item);
  }

  let list = sqlContests.filter((c) => c.status !== 'draft');

  if (filters.status && filters.status !== 'all') {
    list = list.filter((c) => c.status === filters.status);
  } else if (!filters.includePausedOrBlocked) {
    list = list.filter((c) => c.status !== 'paused' && (c.status as string) !== 'blocked');
  }

  if (filters.type && filters.type !== 'all') {
    list = list.filter((c) => c.type === filters.type);
  }
  if (filters.category_id && filters.category_id !== 'cat-all') {
    list = list.filter((c) => c.category_id === filters.category_id);
  }
  if (filters.featured) {
    list = list.filter((c) => c.is_featured);
  }

  list.sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  return { data: list, error: null };
}

export async function getContestById(
  id: string,
  options: { forceRefresh?: boolean } = {}
): Promise<{ data: Contest | null; error: string | null }> {
  if (!id) return { data: null, error: 'Contest ID is required' };

  if (!options.forceRefresh) {
    const hit = contestMemoryCache.get(id);
    if (hit && Date.now() - hit.ts < CONTEST_CACHE_TTL_MS) {
      return { data: enrichContestMetadata(hit.data), error: null };
    }
  }

  const res = await apiFetch<{ contest: Contest }>(
    `/api/contests/item?id=${encodeURIComponent(id)}`
  );
  if (!res.error && res.data?.contest) {
    const enriched = enrichContestMetadata(res.data.contest);
    setCachedContest(enriched);
    return { data: enriched, error: null };
  }

  return { data: null, error: res.error || 'Contest not found' };
}

export async function createContest(
  payload: CreateContestPayload
): Promise<{ data: Contest | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: 'Authentication required. Please sign in.' };

  const res = await apiFetch<Contest>('/api/contests', {
    method: 'POST',
    body: payload,
    requireAuth: true,
  });

  if (res.error || !res.data) {
    return { data: null, error: res.error || 'Failed to create contest' };
  }

  if (payload.type === 'standard') {
    saveContestSwissConfig(res.data.id, {
      swiss_enabled: payload.swiss_enabled ?? true,
      swiss_rounds_total: payload.swiss_rounds_total ?? 3,
      current_round: 0,
    });
  }

  const enriched = enrichContestMetadata(res.data);
  setCachedContest(enriched);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('contests:updated'));
  }
  return { data: enriched, error: null };
}

export async function duplicateContest(
  sourceId: string
): Promise<{ data: Contest | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: 'Authentication required. Please sign in.' };

  const res = await apiFetch<Contest>('/api/contests', {
    method: 'POST',
    body: { action: 'duplicate', sourceId },
    requireAuth: true,
  });

  if (res.error || !res.data) {
    return { data: null, error: res.error || 'Failed to duplicate contest' };
  }

  const enriched = enrichContestMetadata(res.data);
  setCachedContest(enriched);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('contests:updated'));
  }
  return { data: enriched, error: null };
}

export async function updateContestStatus(
  id: string,
  status: ContestStatus
): Promise<{ error: string | null }> {
  const res = await apiFetch<{ contest: Contest }>(
    `/api/contests/item?id=${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: { status },
      requireAuth: true,
    }
  );
  if (res.error) return { error: res.error };
  invalidateContestCache(id);
  return { error: null };
}

export async function updateContest(
  id: string,
  updates: Partial<Contest>
): Promise<{ data: Contest | null; error: string | null }> {
  if (
    updates.swiss_enabled !== undefined ||
    updates.swiss_rounds_total !== undefined ||
    updates.current_round !== undefined
  ) {
    const existingCfg = getContestSwissConfig(id);
    saveContestSwissConfig(id, {
      swiss_enabled: updates.swiss_enabled ?? existingCfg?.swiss_enabled ?? true,
      swiss_rounds_total: updates.swiss_rounds_total ?? existingCfg?.swiss_rounds_total ?? 3,
      current_round: updates.current_round ?? existingCfg?.current_round ?? 1,
    });
  }

  const res = await apiFetch<{ contest: Contest }>(
    `/api/contests/item?id=${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: updates,
      requireAuth: true,
    }
  );

  invalidateContestCache(id);
  if (!res.error && res.data?.contest) {
    const enriched = enrichContestMetadata(res.data.contest);
    setCachedContest(enriched);
    return { data: enriched, error: null };
  }

  return getContestById(id, { forceRefresh: true });
}

export async function deleteContest(id: string): Promise<{ error: string | null }> {
  const res = await apiFetch<{ deleted: boolean }>(
    `/api/contests/item?id=${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
      requireAuth: true,
    }
  );
  if (res.error) return { error: res.error };
  invalidateContestCache(id);
  return { error: null };
}

export async function toggleFreezeContest(
  id: string,
  currentlyFrozen: boolean,
  previousStatus: ContestStatus = 'active'
): Promise<{ error: string | null; newStatus: ContestStatus }> {
  const newStatus: ContestStatus = currentlyFrozen
    ? previousStatus === 'paused'
      ? 'active'
      : previousStatus
    : 'paused';
  const { error } = await updateContestStatus(id, newStatus);
  return { error, newStatus };
}

export async function toggleHideContest(
  id: string,
  currentlyHidden: boolean
): Promise<{ error: string | null; newVisibility: 'public' | 'private' }> {
  const newVisibility = currentlyHidden ? 'public' : 'private';
  const res = await apiFetch<{ contest: Contest }>(
    `/api/contests/item?id=${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: { visibility: newVisibility },
      requireAuth: true,
    }
  );
  if (res.error) return { error: res.error, newVisibility };
  invalidateContestCache(id);
  return { error: null, newVisibility };
}

export async function extendContestDeadline(
  id: string,
  daysToAdd: number
): Promise<{ error: string | null; newEnd: string }> {
  const { data: contest } = await getContestById(id);
  const currentEnd = contest?.voting_end ? new Date(contest.voting_end) : new Date();
  currentEnd.setDate(currentEnd.getDate() + daysToAdd);
  const newEndIso = currentEnd.toISOString();

  const res = await apiFetch<{ contest: Contest }>(
    `/api/contests/item?id=${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: { voting_end: newEndIso },
      requireAuth: true,
    }
  );
  if (res.error) return { error: res.error, newEnd: newEndIso };
  invalidateContestCache(id);
  return { error: null, newEnd: newEndIso };
}

const SAVED_CONTESTS_STORAGE_KEY = 'opinion_net_saved_contests';

export function getLocalSavedContestIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_CONTESTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function setLocalSavedContestIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SAVED_CONTESTS_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {}
}

export function isContestSavedLocally(contestId: string): boolean {
  return getLocalSavedContestIds().includes(contestId);
}

export async function subscribeToContest(
  contestId: string
): Promise<{ error: string | null }> {
  setLocalSavedContestIds([...getLocalSavedContestIds(), contestId]);

  const user = getActiveAuthUser();
  if (!user) return { error: null };

  const res = await apiFetch('/api/subscriptions', {
    method: 'POST',
    body: { contestId },
    requireAuth: true,
  });
  return { error: res.error };
}

export async function unsubscribeFromContest(
  contestId: string
): Promise<{ error: string | null }> {
  setLocalSavedContestIds(getLocalSavedContestIds().filter((id) => id !== contestId));

  const user = getActiveAuthUser();
  if (!user) return { error: null };

  const res = await apiFetch(
    `/api/subscriptions?contestId=${encodeURIComponent(contestId)}`,
    {
      method: 'DELETE',
      requireAuth: true,
    }
  );
  return { error: res.error };
}

export async function getMySubscriptions(): Promise<{
  data: string[];
  error: string | null;
}> {
  const localIds = getLocalSavedContestIds();
  const user = getActiveAuthUser();
  if (!user) return { data: localIds, error: null };

  const res = await apiFetch<string[]>('/api/subscriptions', { requireAuth: true });
  if (!res.error && Array.isArray(res.data)) {
    const merged = Array.from(new Set([...res.data, ...localIds]));
    return { data: merged, error: null };
  }
  return { data: localIds, error: null };
}

export async function getCategories(): Promise<{
  data: { id: string; name: string; slug: string; icon_url: string | null }[];
  error: string | null;
}> {
  const res = await apiFetch<
    Array<{ id: string; name: string; slug: string; icon_url: string | null; sort_order: number }>
  >('/api/categories');

  if (res.error) {
    return { data: [], error: res.error };
  }
  return { data: Array.isArray(res.data) ? res.data : [], error: null };
}
