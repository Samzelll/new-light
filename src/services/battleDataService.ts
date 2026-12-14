/**
 * Battle Data Service
 *
 * Modular data layer for 1v1 Battle contests backed exclusively by Cloud SQL PostgreSQL.
 * Uses SQL-aggregated endpoints (/api/battles and /api/votes?summary=true) to avoid N+1 waterfalls.
 */

import { apiFetch } from '@/lib/apiClient';
import { getContests, getContestById } from '@/services/contestService';
import { getParticipants } from '@/services/participantService';
import { castVote as castVoteService, getContestVoteSummary } from '@/services/voteService';
import { resolveImageUrl } from '@/services/storageService';
import type { BattleItem } from '@/types/battle';

export interface BattleCompetitor {
  id: string;
  name: string;
  photoUrl: string;
  photos?: string[];
  votes: number;
  percentage: number;
  corner: 'red' | 'blue';
  isUserPick?: boolean;
  author?: string;
  authorAvatar?: string;
  authorBio?: string;
}

export interface BattleContest {
  id: string;
  title: string;
  description: string;
  category: string;
  format: string;
  rules: string;
  status: string;
  totalVotes: number;
  competitors: [BattleCompetitor, BattleCompetitor];
  userVotedId: string | null;
  votingStart?: string | null;
  votingEnd?: string | null;
  createdAt?: string | null;
}

const BATTLE_CACHE_TTL_MS = 90 * 1000;
const battleMemoryCache = new Map<string, { data: BattleContest; ts: number }>();

export function getCachedBattle(contestId?: string): BattleContest | null {
  if (!contestId) return null;
  const hit = battleMemoryCache.get(contestId);
  if (hit && Date.now() - hit.ts < BATTLE_CACHE_TTL_MS) {
    return hit.data;
  }
  return null;
}

export function invalidateBattleCache(contestId?: string): void {
  if (contestId) {
    battleMemoryCache.delete(contestId);
  } else {
    battleMemoryCache.clear();
  }
}

/**
 * Fetch a single battle contest and its 1v1 competitors using SQL-aggregated vote totals.
 * Returns null if the contest does not exist or has fewer than 2 approved participants.
 */
export async function getBattle(
  contestId?: string,
  options: { forceRefresh?: boolean } = {}
): Promise<BattleContest | null> {
  try {
    let targetId = contestId;

    if (!targetId) {
      const { data: allContests } = await getContests({ includePausedOrBlocked: false });
      const firstBattle = allContests?.find((c) => c.type === 'battle');
      if (firstBattle) targetId = firstBattle.id;
    }

    if (!targetId) return null;

    if (!options.forceRefresh) {
      const cached = getCachedBattle(targetId);
      if (cached) return cached;
    }

    const [contestRes, participantsRes, summaryRes] = await Promise.all([
      getContestById(targetId, { forceRefresh: options.forceRefresh }),
      getParticipants(targetId, 'approved'),
      getContestVoteSummary(targetId).catch(() => ({ data: null, error: null })),
    ]);

    const contest = contestRes.data;
    if (!contest) return null;

    const participants = participantsRes.data || [];
    if (participants.length < 2) return null;

    const summary = summaryRes.data;
    const userVotedId = summary?.myPickId ?? null;

    const p1 = participants[0];
    const p2 = participants[1];

    const p1Name =
      p1.submission_data?.name ||
      p1.profiles?.display_name ||
      p1.profiles?.username ||
      'Contender 1';
    const rawP1Author = p1.submission_data?.author?.trim() || p1.profiles?.username || undefined;
    const p1Author =
      rawP1Author && !rawP1Author.startsWith('@challenger') ? rawP1Author : undefined;
    const p1Photo = resolveImageUrl(
      p1.submission_data?.photos?.[0] || contest.cover_url || '',
      'submissions'
    );
    const p1Votes = Math.round((summary?.byParticipant[p1.id]?.weight ?? 0) * 10) / 10;

    const p2Name =
      p2.submission_data?.name ||
      p2.profiles?.display_name ||
      p2.profiles?.username ||
      'Contender 2';
    const rawP2Author = p2.submission_data?.author?.trim() || p2.profiles?.username || undefined;
    const p2Author =
      rawP2Author && !rawP2Author.startsWith('@challenger') ? rawP2Author : undefined;
    const p2Photo = resolveImageUrl(
      p2.submission_data?.photos?.[0] || contest.cover_url || '',
      'submissions'
    );
    const p2Votes = Math.round((summary?.byParticipant[p2.id]?.weight ?? 0) * 10) / 10;

    let p1Percent = 50;
    let p2Percent = 50;
    const effectiveTotal = p1Votes + p2Votes;
    if (effectiveTotal > 0) {
      p1Percent = Number(((p1Votes / effectiveTotal) * 100).toFixed(1));
      p2Percent = Number((100 - p1Percent).toFixed(1));
    }

    const competitor1: BattleCompetitor = {
      id: p1.id,
      name: p1Name,
      author: p1Author,
      authorAvatar: p1.profiles?.avatar_url
        ? resolveImageUrl(p1.profiles.avatar_url, 'avatars') || undefined
        : undefined,
      authorBio: p1.submission_data?.description || `Contender representing ${p1Name}.`,
      photoUrl: p1Photo,
      photos:
        p1.submission_data?.photos && p1.submission_data.photos.length > 0
          ? p1.submission_data.photos
          : [p1Photo],
      votes: p1Votes,
      percentage: p1Percent,
      corner: 'red',
      isUserPick: userVotedId === p1.id,
    };

    const competitor2: BattleCompetitor = {
      id: p2.id,
      name: p2Name,
      author: p2Author,
      authorAvatar: p2.profiles?.avatar_url
        ? resolveImageUrl(p2.profiles.avatar_url, 'avatars') || undefined
        : undefined,
      authorBio: p2.submission_data?.description || `Contender representing ${p2Name}.`,
      photoUrl: p2Photo,
      photos:
        p2.submission_data?.photos && p2.submission_data.photos.length > 0
          ? p2.submission_data.photos
          : [p2Photo],
      votes: p2Votes,
      percentage: p2Percent,
      corner: 'blue',
      isUserPick: userVotedId === p2.id,
    };

    const battleResult: BattleContest = {
      id: contest.id,
      title: contest.title || 'Battle Arena',
      description:
        contest.description ||
        'Head-to-head community battle. Vote for your favorite contender.',
      category: contest.categories?.name || 'Battle Arena',
      format: '1 vs 1 battle',
      rules:
        contest.rules ||
        'One vote per user. Trust-weighted ranking verified on the server.',
      status: contest.status,
      totalVotes: summary?.totalVotes ?? Math.round(effectiveTotal),
      competitors: [competitor1, competitor2],
      userVotedId,
      votingStart: contest.voting_start ?? null,
      votingEnd: contest.voting_end ?? null,
      createdAt: contest.created_at ?? null,
    };

    battleMemoryCache.set(targetId, { data: battleResult, ts: Date.now() });
    if (contest.id !== targetId) {
      battleMemoryCache.set(contest.id, { data: battleResult, ts: Date.now() });
    }
    return battleResult;
  } catch (err) {
    console.error('Error fetching battle contest:', err);
    return null;
  }
}

const BATTLE_VOTES_STORAGE_KEY = 'opinion_net_battle_votes';

export function getPersistedBattleVotes(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(BATTLE_VOTES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function persistBattleVote(battleOrContestId: string, participantId: string) {
  if (typeof window === 'undefined') return;
  try {
    const existing = getPersistedBattleVotes();
    existing[battleOrContestId] = participantId;
    localStorage.setItem(BATTLE_VOTES_STORAGE_KEY, JSON.stringify(existing));
  } catch {}
}

export function removePersistedBattleVote(battleOrContestId: string) {
  if (typeof window === 'undefined') return;
  try {
    const existing = getPersistedBattleVotes();
    delete existing[battleOrContestId];
    localStorage.setItem(BATTLE_VOTES_STORAGE_KEY, JSON.stringify(existing));
  } catch {}
}

/**
 * Cast a vote for a competitor in a battle contest with PostgreSQL persistence.
 * Server computes authoritative trust_weight automatically (no extra client trust fetch).
 */
export async function castVote(
  contestId: string,
  participantId: string
): Promise<{ success: boolean; error?: string }> {
  persistBattleVote(contestId, participantId);
  invalidateBattleCache(contestId);

  try {
    const { error } = await castVoteService({
      contestId,
      stageId: contestId,
      groupId: contestId,
      participantId,
      trustWeight: 1,
    });

    if (error) {
      return { success: false, error };
    }
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to save vote';
    return { success: false, error: message };
  }
}

export const castBattleVote = castVote;

/**
 * Cancel an existing vote in a battle contest.
 */
export async function cancelBattleVote(
  contestId: string
): Promise<{ success: boolean; error?: string }> {
  removePersistedBattleVote(contestId);
  invalidateBattleCache(contestId);
  try {
    const { cancelVote } = await import('@/services/voteService');
    const { error } = await cancelVote({ contestId });
    return error ? { success: false, error } : { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to cancel vote';
    return { success: false, error: message };
  }
}

/**
 * Get the next battle in PostgreSQL for exploring.
 */
export async function getNextBattle(currentContestId: string): Promise<BattleContest | null> {
  try {
    const { data: allContests } = await getContests({ includePausedOrBlocked: false });
    const battles = (allContests || []).filter((c) => c.type === 'battle');
    if (battles.length === 0) return null;

    const currentIndex = battles.findIndex((b) => b.id === currentContestId);
    const nextIndex = (currentIndex + 1) % battles.length;
    const nextContest = battles[nextIndex];

    if (!nextContest) return null;
    return await getBattle(nextContest.id);
  } catch (err) {
    console.error('Error fetching next battle:', err);
    return null;
  }
}

/**
 * Fetch all live 1v1 battle items in ONE aggregated HTTP request (/api/battles).
 * Eliminates the legacy N+1 per-battle waterfall and reduces DB/serverless usage by >90%.
 */
export async function getAllBattleItems(): Promise<BattleItem[]> {
  try {
    const res = await apiFetch<BattleItem[]>('/api/battles');
    if (res.error || !Array.isArray(res.data)) {
      return [];
    }
    return res.data.map((item) => ({
      ...item,
      red: {
        ...item.red,
        photo: resolveImageUrl(item.red.photo, 'submissions'),
        authorAvatar: item.red.authorAvatar
          ? resolveImageUrl(item.red.authorAvatar, 'avatars')
          : '',
      },
      green: {
        ...item.green,
        photo: resolveImageUrl(item.green.photo, 'submissions'),
        authorAvatar: item.green.authorAvatar
          ? resolveImageUrl(item.green.authorAvatar, 'avatars')
          : '',
      },
    }));
  } catch (err) {
    console.error('Error fetching live battle items:', err);
    return [];
  }
}
