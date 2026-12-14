import { apiFetch } from '@/lib/apiClient';

export interface ContestGroup {
  id: string;
  stage_id: string;
  contest_id: string;
  group_number: number;
  status: 'pending' | 'active' | 'completed';
}

export interface GroupMember {
  id: string;
  group_id: string;
  stage_id: string;
  participant_id: string;
  contest_id: string;
}

export interface ContestStage {
  id: string;
  contest_id: string;
  stage_number: number;
  title?: string;
  status: 'pending' | 'active' | 'completed';
}

export interface FraudFlag {
  id: string;
  participant_id: string;
  reason: string;
  reviewed: boolean;
  admin_action?: string | null;
  created_at: string;
  severity?: string;
  flag_type?: string;
  participants?: {
    id: string;
    profiles?: { username?: string | null };
  };
}

export async function getGroups(
  _stageId: string
): Promise<{ data: ContestGroup[] | null; error: string | null }> {
  return { data: [], error: null };
}

export async function getGroupMembers(
  _groupId: string
): Promise<{ data: unknown[] | null; error: string | null }> {
  return { data: [], error: null };
}

export async function saveStageGroupsAndMembers(
  _contestId: string,
  _stageId: string,
  _groupedParticipants: string[][]
): Promise<{ error: string | null }> {
  return { error: null };
}

export async function getActiveStageForContest(
  _contestId: string
): Promise<{ data: ContestStage | null; error: string | null }> {
  return { data: null, error: null };
}

export async function getStageResultsForParticipant(
  _participantId: string
): Promise<{ data: unknown[]; error: string | null }> {
  return { data: [], error: null };
}

export async function getUnreviewedFraudFlags(): Promise<{
  data: FraudFlag[];
  error: string | null;
}> {
  const res = await apiFetch<{ flags: FraudFlag[] }>('/api/admin/flags', {
    requireAuth: true,
  });
  if (res.error) return { data: [], error: res.error };
  return { data: res.data?.flags ?? [], error: null };
}

export async function resolveFraudFlag(
  flagId: string,
  action: 'dismissed' | 'disqualified'
): Promise<{ error: string | null }> {
  const res = await apiFetch('/api/admin/flags', {
    method: 'PATCH',
    body: { flagId, action },
    requireAuth: true,
  });
  return { error: res.error };
}
