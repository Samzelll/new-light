import { and, desc, eq } from 'drizzle-orm';
import { db } from '../index';
import { contests, notifications, users } from '../schema';
import { wrapDbError } from './helpers';

export async function createNotificationDb(params: {
  userUid: string;
  type: string;
  title: string;
  body: string;
  contestId?: string | null;
  participantId?: string | null;
  metadata?: Record<string, unknown>;
  createdBy?: string | null;
}) {
  try {
    const inserted = await db
      .insert(notifications)
      .values({
        userUid: params.userUid,
        type: params.type.trim().slice(0, 40) || 'system',
        title: params.title.trim().slice(0, 160),
        body: params.body.trim().slice(0, 2000),
        contestId: params.contestId ?? null,
        participantId: params.participantId ?? null,
        metadata: params.metadata ?? {},
        isRead: false,
        createdBy: params.createdBy ?? 'system',
        createdAt: new Date(),
      })
      .returning();

    const row = inserted[0];
    return {
      id: row.id,
      user_id: row.userUid,
      type: row.type,
      title: row.title,
      body: row.body,
      contest_id: row.contestId,
      participant_id: row.participantId,
      metadata: row.metadata,
      is_read: row.isRead,
      created_by: row.createdBy,
      created_at: row.createdAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('createNotificationDb', error);
  }
}

export async function listNotificationsByUserDb(uid: string, limit = 50) {
  try {
    const safeLimit = Math.max(1, Math.min(100, limit));
    const rows = await db
      .select({
        notification: notifications,
        contestTitle: contests.title,
      })
      .from(notifications)
      .leftJoin(contests, eq(notifications.contestId, contests.id))
      .where(eq(notifications.userUid, uid))
      .orderBy(desc(notifications.createdAt))
      .limit(safeLimit);

    return rows.map(({ notification, contestTitle }) => ({
      id: notification.id,
      user_id: notification.userUid,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      contest_id: notification.contestId,
      contest_title: contestTitle ?? null,
      participant_id: notification.participantId,
      metadata: notification.metadata,
      is_read: notification.isRead,
      created_by: notification.createdBy,
      created_at: notification.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listNotificationsByUserDb', error);
  }
}

export async function listRecentSystemNotificationsDb(limit = 60) {
  try {
    const safeLimit = Math.max(1, Math.min(120, limit));
    const rows = await db
      .select({
        notification: notifications,
        recipient: {
          username: users.username,
          displayName: users.displayName,
        },
        contestTitle: contests.title,
      })
      .from(notifications)
      .leftJoin(users, eq(notifications.userUid, users.firebaseUid))
      .leftJoin(contests, eq(notifications.contestId, contests.id))
      .orderBy(desc(notifications.createdAt))
      .limit(safeLimit);

    return rows.map(({ notification, recipient, contestTitle }) => ({
      id: notification.id,
      user_id: notification.userUid,
      recipient_username: recipient?.username ?? null,
      recipient_display_name: recipient?.displayName ?? null,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      contest_id: notification.contestId,
      contest_title: contestTitle ?? null,
      participant_id: notification.participantId,
      metadata: notification.metadata,
      is_read: notification.isRead,
      created_by: notification.createdBy,
      created_at: notification.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listRecentSystemNotificationsDb', error);
  }
}

export async function markNotificationsReadDb(uid: string, notificationId?: string) {
  try {
    if (notificationId) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, notificationId), eq(notifications.userUid, uid)));
    } else {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.userUid, uid), eq(notifications.isRead, false)));
    }
    return true;
  } catch (error) {
    wrapDbError('markNotificationsReadDb', error);
  }
}
