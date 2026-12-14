import { getActiveAuthUser } from '@/lib/firebase';
import { apiFetch } from '@/lib/apiClient';

export interface UserTrust {
  user_id: string;
  score: number;
  days_active: number;
  contests_voted: number;
  vote_diversity: number;
  last_updated: string;
  level: 'new' | 'regular' | 'trusted' | 'senior';
}

export async function getTrustData(
  userId: string
): Promise<{ data: UserTrust | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (user && user.uid === userId) {
    const res = await apiFetch<UserTrust>('/api/profile/trust', { requireAuth: true });
    if (!res.error && res.data) {
      return { data: res.data, error: null };
    }
  }

  return {
    data: {
      user_id: userId,
      score: 1.0,
      level: 'new',
      days_active: 1,
      contests_voted: 0,
      vote_diversity: 0,
      last_updated: new Date().toISOString(),
    },
    error: null,
  };
}

export async function getMyTrust(): Promise<{ data: UserTrust | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: null };
  return getTrustData(user.uid);
}
