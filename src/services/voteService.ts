import { getActiveAuthUser } from '@/lib/firebase';
import { apiFetch } from '@/lib/apiClient';

export interface CastVotePayload {
  contestId: string;
  stageId: string;
  groupId: string;
  participantId: string;
  trustWeight: number;
}

export interface Vote {
  id: string;
  contest_id: string;
  stage_id: string;
  group_id: string;
  voter_id: string;
  participant_id: string;
  trust_weight: number;
  created_at: string;
  contests?: { id: string; title: string };
  participants?: { id: string; submission_data?: { photos?: string[] } };
}

export interface StageResult {
  id: string;
  stage_id: string;
  group_id: string;
  participant_id: string;
  vote_percentage: number;
  rank_in_group: number;
  passed: boolean;
}

export interface EternalVote {
  id: string;
  contest_id: string;
  voter_id: string;
  participant_id: string;
  trust_weight: number;
  voted_at: string;
  updated_at: string;
}

export interface ContestVoteSummary {
  contestId: string;
  totalVotes: number;
  totalWeight: number;
  byParticipant: Record<string, { count: number; weight: number; percent: number }>;
  myPickId: string | null;
}

export async function getContestVoteSummary(
  contestId: string
): Promise<{ data: ContestVoteSummary | null; error: string | null }> {
  if (!contestId) return { data: null, error: null };
  const res = await apiFetch<ContestVoteSummary>(
    `/api/votes?contestId=${encodeURIComponent(contestId)}&summary=true`
  );
  if (res.error) return { data: null, error: res.error };
  return { data: res.data ?? null, error: null };
}

export async function getContestVotes(
  contestId: string
): Promise<{ data: Vote[]; error: string | null }> {
  if (!contestId) return { data: [], error: null };
  const res = await apiFetch<Vote[]>(
    `/api/votes?contestId=${encodeURIComponent(contestId)}`
  );
  if (res.error) return { data: [], error: res.error };
  return { data: Array.isArray(res.data) ? res.data : [], error: null };
}

export async function castVote(
  payload: CastVotePayload
): Promise<{ error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { error: 'Authentication required. Please sign in to vote.' };

  // Server computes authoritative trust_weight from user_trust table
  const res = await apiFetch('/api/votes', {
    method: 'POST',
    body: {
      contestId: payload.contestId,
      stageId: payload.stageId || payload.contestId,
      groupId: payload.groupId || payload.contestId,
      participantId: payload.participantId,
    },
    requireAuth: true,
  });

  return { error: res.error };
}

export async function cancelVote(payload: {
  contestId: string;
  stageId?: string;
  groupId?: string;
}): Promise<{ error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { error: null };

  const params = new URLSearchParams({ contestId: payload.contestId });
  if (payload.groupId) params.set('groupId', payload.groupId);

  const res = await apiFetch(`/api/votes?${params.toString()}`, {
    method: 'DELETE',
    requireAuth: true,
  });

  return { error: res.error };
}

export async function castEternalVote(
  contestId: string,
  participantId: string,
  _trustWeight: number
): Promise<{ error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { error: 'Authentication required' };

  const res = await apiFetch('/api/votes', {
    method: 'POST',
    body: {
      contestId,
      participantId,
      eternal: true,
    },
    requireAuth: true,
  });

  return { error: res.error };
}

export async function getMyVoteForGroup(
  stageId: string,
  groupId: string
): Promise<{ participantId: string | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { participantId: null, error: null };

  const { data, error } = await getMyVoteHistory();
  if (error) return { participantId: null, error };
  const match = data.find((v) => v.stage_id === stageId && v.group_id === groupId);
  return { participantId: match?.participant_id ?? null, error: null };
}

export async function getStageResults(
  _stageId: string
): Promise<{ data: StageResult[]; error: string | null }> {
  return { data: [], error: null };
}

export async function getMyVoteHistory(): Promise<{
  data: Vote[];
  error: string | null;
}> {
  const user = getActiveAuthUser();
  if (!user) return { data: [], error: null };

  const res = await apiFetch<Vote[]>('/api/votes?mine=true', { requireAuth: true });
  if (res.error) return { data: [], error: res.error };
  return { data: Array.isArray(res.data) ? res.data : [], error: null };
}

export async function getMyEternalVotes(): Promise<{
  data: EternalVote[];
  error: string | null;
}> {
  const user = getActiveAuthUser();
  if (!user) return { data: [], error: null };

  const res = await apiFetch<EternalVote[]>('/api/votes?mine=true&eternal=true', {
    requireAuth: true,
  });
  if (res.error) return { data: [], error: res.error };
  return { data: Array.isArray(res.data) ? res.data : [], error: null };
}
