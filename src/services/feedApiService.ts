import { apiFetch } from '@/lib/apiClient';
import type { Group } from '@/services/types';

export async function getLiveFeedGroups(contestId?: string): Promise<Group[]> {
  const qs = contestId ? `?contestId=${encodeURIComponent(contestId)}` : '';
  const res = await apiFetch<Group[]>(`/api/feed${qs}`);
  if (res.error || !Array.isArray(res.data)) {
    return [];
  }
  return res.data;
}
