import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import {
  adjustUserTrustDb,
  createNotificationDb,
  getUserByUsernameDb,
  listNotificationsByUserDb,
  listRecentSystemNotificationsDb,
  markNotificationsReadDb,
  recordAdminAuditLogDb,
} from '@/db/repositories';
import { canModerateContests } from '@/constants/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const url = new URL(req.url);
    const scope = url.searchParams.get('scope');
    const limitParam = Number(url.searchParams.get('limit') || '50');
    const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(100, limitParam)) : 50;

    if (scope === 'all') {
      if (!canModerateContests(authCtx.role)) {
        return NextResponse.json(
          { error: 'Forbidden: Moderation privileges required' },
          { status: 403 }
        );
      }
      const list = await listRecentSystemNotificationsDb(limit);
      return NextResponse.json({ notifications: list });
    }

    const list = await listNotificationsByUserDb(authCtx.uid, limit);
    const unreadCount = list.filter((n) => !n.is_read).length;
    return NextResponse.json({ notifications: list, unreadCount });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[GET /api/notifications]', err);
    return NextResponse.json({ error: 'Failed to load notifications' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!canModerateContests(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Only moderators or administrators can send system notices' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      recipientUid?: string;
      recipientUsername?: string;
      type?: string;
      title?: string;
      body?: string;
      contestId?: string | null;
      participantId?: string | null;
      trustDelta?: number;
      metadata?: Record<string, unknown>;
    };

    let targetUid = body.recipientUid?.trim() || '';
    if (!targetUid && body.recipientUsername) {
      const targetUser = await getUserByUsernameDb(body.recipientUsername);
      if (!targetUser) {
        return NextResponse.json(
          { error: `Member @${body.recipientUsername.replace(/^@/, '')} not found` },
          { status: 404 }
        );
      }
      targetUid = targetUser.id;
    }

    if (!targetUid) {
      return NextResponse.json({ error: 'Missing recipient' }, { status: 400 });
    }

    const title = body.title?.trim() || '';
    const messageBody = body.body?.trim() || '';
    if (!title || !messageBody) {
      return NextResponse.json(
        { error: 'Notification title and message body are required' },
        { status: 400 }
      );
    }

    const metadata: Record<string, unknown> = { ...(body.metadata || {}) };
    if (
      typeof body.trustDelta === 'number' &&
      Number.isFinite(body.trustDelta) &&
      body.trustDelta !== 0
    ) {
      const clampedDelta = Math.max(-5, Math.min(5, body.trustDelta));
      const trustRes = await adjustUserTrustDb(targetUid, clampedDelta);
      metadata.trustDelta = clampedDelta;
      metadata.newTrustScore = trustRes.newScore;
    }

    const notification = await createNotificationDb({
      userUid: targetUid,
      type: body.type || 'system',
      title,
      body: messageBody,
      contestId: body.contestId || null,
      participantId: body.participantId || null,
      metadata,
      createdBy: authCtx.uid,
    });

    await recordAdminAuditLogDb({
      actorUid: authCtx.uid,
      actorRole: authCtx.role,
      action: 'send_system_notification',
      targetType: 'user',
      targetId: targetUid,
      details: {
        notificationId: notification.id,
        type: notification.type,
        contestId: body.contestId || null,
        trustDelta: metadata.trustDelta ?? 0,
      },
    });

    return NextResponse.json({ notification }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[POST /api/notifications]', err);
    return NextResponse.json({ error: 'Failed to send system notification' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const body = (await req.json()) as {
      notificationId?: string;
      markAll?: boolean;
    };

    if (body.markAll) {
      await markNotificationsReadDb(authCtx.uid);
      return NextResponse.json({ ok: true });
    }

    const notificationId = body.notificationId?.trim();
    if (!notificationId) {
      return NextResponse.json({ error: 'Missing notificationId' }, { status: 400 });
    }

    await markNotificationsReadDb(authCtx.uid, notificationId);
    return NextResponse.json({ ok: true, id: notificationId });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[PATCH /api/notifications]', err);
    return NextResponse.json({ error: 'Failed to update notification' }, { status: 500 });
  }
}
