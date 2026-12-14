import { getActiveAuthUser } from '@/lib/firebase';
import { apiFetch } from '@/lib/apiClient';

export interface Participant {
  id: string;
  contest_id: string;
  user_id: string;
  submission_data: {
    name?: string;
    author?: string;
    photos?: string[];
    description?: string;
    social_links?: { instagram?: string; tiktok?: string; website?: string };
    sponsor?: { name: string; url: string; product_name?: string; buy_link?: string } | null;
    tags?: string[];
    votes?: number;
  };
  status: 'pending' | 'approved' | 'rejected' | 'eliminated' | 'waitlisted';
  admin_note: string | null;
  submitted_at: string;
  profiles?: {
    username: string | null;
    display_name: string | null;
    avatar_url: string | null;
    trust_score?: number;
    trust_level?: 'new' | 'regular' | 'trusted' | 'senior';
  };
  contests?: {
    id: string;
    title: string;
    status: string;
    type?: string;
    max_participants?: number | null;
  };
}

export interface SubmitApplicationPayload {
  contestId: string;
  photos: string[];
  description: string;
  socialLinks?: { instagram?: string; tiktok?: string; website?: string };
  sponsor?: { name: string; url: string; product_name?: string; buy_link?: string };
  tags?: string[];
}

export interface AddBattleParticipantPayload {
  contestId: string;
  name: string;
  photoUrl: string;
  description?: string;
}

const PARTICIPANTS_CACHE_TTL_MS = 2 * 60 * 1000;
const participantsMemoryCache = new Map<string, { data: Participant[]; ts: number }>();

export function getCachedParticipants(
  contestId: string,
  status: Participant['status'] | 'all' = 'approved'
): Participant[] | null {
  if (!contestId) return null;
  const hit = participantsMemoryCache.get(`${contestId}:${status}`);
  if (hit && Date.now() - hit.ts < PARTICIPANTS_CACHE_TTL_MS) {
    return hit.data;
  }
  return null;
}

export function invalidateParticipantsCache(contestId?: string): void {
  if (!contestId) {
    participantsMemoryCache.clear();
    return;
  }
  for (const key of participantsMemoryCache.keys()) {
    if (key.startsWith(`${contestId}:`)) {
      participantsMemoryCache.delete(key);
    }
  }
}

/**
 * Fetches participants exclusively from Cloud SQL PostgreSQL via /api/participants.
 * No local seed or mock participants are merged.
 */
export async function getParticipants(
  contestId: string,
  status: Participant['status'] | 'all' = 'approved',
  options: { forceRefresh?: boolean } = {}
): Promise<{ data: Participant[]; error: string | null }> {
  const cacheKey = `${contestId}:${status}`;
  if (!options.forceRefresh) {
    const hit = participantsMemoryCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < PARTICIPANTS_CACHE_TTL_MS) {
      return { data: hit.data, error: null };
    }
  }

  const res = await apiFetch<{ participants: Participant[] }>(
    `/api/participants?contestId=${encodeURIComponent(contestId)}&status=${encodeURIComponent(status)}`
  );
  if (res.error) {
    return { data: [], error: res.error };
  }

  const sqlRows = Array.isArray(res.data?.participants) ? res.data.participants : [];
  const sorted = [...sqlRows].sort(
    (a, b) => new Date(b.submitted_at || 0).getTime() - new Date(a.submitted_at || 0).getTime()
  );

  participantsMemoryCache.set(cacheKey, { data: sorted, ts: Date.now() });
  return { data: sorted, error: null };
}

export async function getParticipantById(
  id: string
): Promise<{ data: Participant | null; error: string | null }> {
  if (!id) return { data: null, error: 'Participant ID is required' };

  const res = await apiFetch<{ participant: Participant }>(
    `/api/participants?id=${encodeURIComponent(id)}`
  );
  if (!res.error && res.data?.participant) {
    return { data: res.data.participant, error: null };
  }

  return { data: null, error: res.error || 'Participant not found' };
}

export async function addBattleParticipant(
  payload: AddBattleParticipantPayload
): Promise<{ data: Participant | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: 'Authentication required. Please sign in.' };

  const res = await apiFetch<{ participant: Participant }>('/api/participants', {
    method: 'POST',
    body: {
      contestId: payload.contestId,
      allowMultiple: true,
      autoApprove: true,
      submissionData: {
        name: payload.name.trim(),
        photos: [payload.photoUrl.trim()],
        description: payload.description?.trim() || '',
      },
    },
    requireAuth: true,
  });

  if (res.error || !res.data?.participant) {
    return { data: null, error: res.error || 'Failed to add contender' };
  }

  invalidateParticipantsCache(payload.contestId);
  return { data: res.data.participant, error: null };
}

export async function addBattleParticipants(
  contestId: string,
  competitors: Array<{ name: string; photoUrl: string; description?: string; author?: string }>
): Promise<{ data: Participant[] | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: 'Authentication required.' };

  const validCompetitors = competitors.filter((c) => c.name.trim() || c.photoUrl.trim());
  if (validCompetitors.length === 0) return { data: [], error: null };

  const formatted = validCompetitors.map((comp, idx) => ({
    name: comp.name.trim() || `Competitor ${idx + 1}`,
    author: comp.author?.trim() || '',
    photos: [
      comp.photoUrl.trim() ||
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500',
    ],
    description: comp.description?.trim() || '',
  }));

  const res = await apiFetch<{ participants: Participant[] }>('/api/participants', {
    method: 'POST',
    body: {
      contestId,
      competitors: formatted,
    },
    requireAuth: true,
  });

  if (res.error) {
    return { data: null, error: res.error };
  }

  invalidateParticipantsCache(contestId);
  return { data: res.data?.participants ?? [], error: null };
}

export async function deleteParticipant(
  participantId: string
): Promise<{ success: boolean; error: string | null }> {
  const res = await apiFetch<{ deleted: boolean }>(
    `/api/participants?id=${encodeURIComponent(participantId)}`,
    {
      method: 'DELETE',
      requireAuth: true,
    }
  );
  if (res.error) {
    return { success: false, error: res.error };
  }
  invalidateParticipantsCache();
  return { success: true, error: null };
}

export async function submitApplication(
  payload: SubmitApplicationPayload
): Promise<{ data: Participant | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: 'Authentication required. Please sign in.' };

  const res = await apiFetch<{ participant: Participant }>('/api/participants', {
    method: 'POST',
    body: {
      contestId: payload.contestId,
      allowMultiple: false,
      autoApprove: true,
      submissionData: {
        photos: payload.photos,
        description: payload.description,
        social_links: payload.socialLinks ?? {},
        sponsor: payload.sponsor ?? null,
        tags: payload.tags ?? [],
      },
    },
    requireAuth: true,
  });

  if (res.error || !res.data?.participant) {
    return { data: null, error: res.error || 'Failed to submit application' };
  }

  invalidateParticipantsCache(payload.contestId);
  return { data: res.data.participant, error: null };
}

export interface ModerateParticipantPayload {
  id: string;
  status: Participant['status'];
  adminNote?: string | null;
  trustDelta?: number;
  notify?: {
    type?: string;
    title: string;
    body: string;
    metadata?: Record<string, unknown>;
  } | null;
}

export async function moderateParticipant(
  payload: ModerateParticipantPayload
): Promise<{ error: string | null }> {
  const res = await apiFetch('/api/participants', {
    method: 'PATCH',
    body: {
      id: payload.id,
      status: payload.status,
      adminNote: payload.adminNote ?? null,
      trustDelta: typeof payload.trustDelta === 'number' ? payload.trustDelta : undefined,
      notify: payload.notify ?? undefined,
    },
    requireAuth: true,
  });
  if (!res.error) invalidateParticipantsCache();
  return { error: res.error };
}

export async function updateParticipantStatus(
  participantId: string,
  status: Participant['status'],
  adminNote?: string
): Promise<{ error: string | null }> {
  return moderateParticipant({
    id: participantId,
    status,
    adminNote: adminNote ?? null,
  });
}

export async function updateParticipantDetails(
  participantId: string,
  updates: {
    name?: string;
    photoUrl?: string;
    description?: string;
    status?: Participant['status'];
    adminNote?: string;
  }
): Promise<{ error: string | null }> {
  const submissionData: Record<string, unknown> = {};
  if (updates.name !== undefined) submissionData.name = updates.name.trim();
  if (updates.photoUrl !== undefined) submissionData.photos = [updates.photoUrl.trim()];
  if (updates.description !== undefined) submissionData.description = updates.description.trim();

  const res = await apiFetch('/api/participants', {
    method: 'PATCH',
    body: {
      id: participantId,
      status: updates.status,
      adminNote: updates.adminNote,
      submissionData: Object.keys(submissionData).length > 0 ? submissionData : undefined,
    },
    requireAuth: true,
  });
  if (!res.error) invalidateParticipantsCache();
  return { error: res.error };
}

export async function resetParticipantVotes(
  participantId: string
): Promise<{ error: string | null }> {
  const res = await apiFetch('/api/participants', {
    method: 'PATCH',
    body: {
      id: participantId,
      action: 'reset_votes',
    },
    requireAuth: true,
  });
  return { error: res.error };
}

export async function getMyApplications(): Promise<{
  data: Participant[];
  error: string | null;
}> {
  const user = getActiveAuthUser();
  if (!user) return { data: [], error: null };

  const res = await apiFetch<{ participants: Participant[] }>('/api/participants?mine=true', {
    requireAuth: true,
  });
  if (res.error) return { data: [], error: res.error };
  return { data: res.data?.participants ?? [], error: null };
}

export async function getPendingParticipantsForAdmin(
  includeWaitlisted = false
): Promise<{
  data: Participant[];
  error: string | null;
}> {
  const query = includeWaitlisted
    ? '/api/participants?pending=true&includeWaitlisted=true'
    : '/api/participants?pending=true';
  const res = await apiFetch<{ participants: Participant[] }>(query, {
    requireAuth: true,
  });
  if (res.error) return { data: [], error: res.error };
  return { data: res.data?.participants ?? [], error: null };
}
