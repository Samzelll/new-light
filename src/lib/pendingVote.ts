export interface PendingVote {
  contestId: string;
  stageId: string;
  groupId: string;
  participantId: string;
  label?: string;
  corner?: 'red' | 'green';
  battleId?: string;
  eternal?: boolean;
  returnPath: string;
  createdAt: number;
}

const STORAGE_KEY = 'opinion_net_pending_vote_v1';
const TTL_MS = 15 * 60 * 1000;

export function savePendingVote(input: Omit<PendingVote, 'createdAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PendingVote = {
      ...input,
      createdAt: Date.now(),
    };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors in private browsing modes
  }
}

export function peekPendingVote(): PendingVote | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingVote;
    if (
      !parsed ||
      typeof parsed.contestId !== 'string' ||
      typeof parsed.participantId !== 'string' ||
      !parsed.createdAt ||
      Date.now() - parsed.createdAt > TTL_MS
    ) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function consumePendingVote(): PendingVote | null {
  const vote = peekPendingVote();
  if (vote) {
    clearPendingVote();
  }
  return vote;
}

export function clearPendingVote(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {}
}
