import { apiFetch } from '@/lib/apiClient';
import { getActiveAuthUser } from '@/lib/firebase';

export interface SystemNotification {
  id: string;
  user_id: string;
  recipient_username?: string | null;
  recipient_display_name?: string | null;
  type:
    | 'entry_approved'
    | 'entry_rejected'
    | 'entry_waitlisted'
    | 'waitlist_promoted'
    | 'contest_winner'
    | 'trust_adjusted'
    | 'system'
    | string;
  title: string;
  body: string;
  contest_id: string | null;
  contest_title?: string | null;
  participant_id: string | null;
  metadata: {
    trustDelta?: number;
    newTrustScore?: number;
    priorityRepeat?: boolean;
    reasonCode?: string;
    rank?: number;
    [key: string]: unknown;
  };
  is_read: boolean;
  created_by: string | null;
  created_at: string;
}

export async function getMyNotifications(limit = 50): Promise<{
  notifications: SystemNotification[];
  unreadCount: number;
  error: string | null;
}> {
  const user = getActiveAuthUser();
  if (!user) {
    return { notifications: [], unreadCount: 0, error: null };
  }

  const res = await apiFetch<{
    notifications: SystemNotification[];
    unreadCount: number;
  }>(`/api/notifications?limit=${encodeURIComponent(String(limit))}`, {
    requireAuth: true,
  });

  if (res.error || !res.data) {
    return { notifications: [], unreadCount: 0, error: res.error };
  }

  return {
    notifications: Array.isArray(res.data.notifications) ? res.data.notifications : [],
    unreadCount: Number(res.data.unreadCount) || 0,
    error: null,
  };
}

export async function getAdminSystemNotifications(limit = 60): Promise<{
  notifications: SystemNotification[];
  error: string | null;
}> {
  const res = await apiFetch<{ notifications: SystemNotification[] }>(
    `/api/notifications?scope=all&limit=${encodeURIComponent(String(limit))}`,
    { requireAuth: true }
  );

  if (res.error || !res.data) {
    return { notifications: [], error: res.error };
  }

  return {
    notifications: Array.isArray(res.data.notifications) ? res.data.notifications : [],
    error: null,
  };
}

export async function sendSystemNotification(payload: {
  recipientUid?: string;
  recipientUsername?: string;
  type?: string;
  title: string;
  body: string;
  contestId?: string | null;
  participantId?: string | null;
  trustDelta?: number;
  metadata?: Record<string, unknown>;
}): Promise<{ notification: SystemNotification | null; error: string | null }> {
  const res = await apiFetch<{ notification: SystemNotification }>('/api/notifications', {
    method: 'POST',
    body: payload,
    requireAuth: true,
  });

  if (res.error || !res.data?.notification) {
    return { notification: null, error: res.error || 'Failed to send notification' };
  }

  return { notification: res.data.notification, error: null };
}

export async function markNotificationRead(
  notificationId: string
): Promise<{ error: string | null }> {
  const res = await apiFetch('/api/notifications', {
    method: 'PATCH',
    body: { notificationId },
    requireAuth: true,
  });
  return { error: res.error };
}

export async function markAllNotificationsRead(): Promise<{ error: string | null }> {
  const res = await apiFetch('/api/notifications', {
    method: 'PATCH',
    body: { markAll: true },
    requireAuth: true,
  });
  return { error: res.error };
}
