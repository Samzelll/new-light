import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import {
  listUnreviewedFraudFlagsDb,
  recordAdminAuditLogDb,
  resolveFraudFlagDb,
  updateParticipantDb,
} from '@/db/repositories';
import { canModerateContests } from '@/constants/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!canModerateContests(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Moderator or admin access required' },
        { status: 403 }
      );
    }

    const flags = await listUnreviewedFraudFlagsDb();
    return NextResponse.json({ flags });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[GET /api/admin/flags]', err);
    return NextResponse.json({ error: 'Failed to load fraud flags' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!canModerateContests(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Moderator or admin access required' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      flagId?: string;
      action?: 'dismissed' | 'disqualified';
    };

    const flagId = body.flagId?.trim();
    const action = body.action;

    if (!flagId || (action !== 'dismissed' && action !== 'disqualified')) {
      return NextResponse.json(
        { error: 'Invalid flagId or action (expected dismissed or disqualified)' },
        { status: 400 }
      );
    }

    const resolved = await resolveFraudFlagDb(flagId, action, authCtx.uid);
    if (!resolved) {
      return NextResponse.json({ error: 'Fraud flag not found' }, { status: 404 });
    }

    if (action === 'disqualified' && resolved.participantId) {
      await updateParticipantDb(resolved.participantId, {
        status: 'rejected',
        adminNote: 'Disqualified after anti-fraud review',
      });
    }

    await recordAdminAuditLogDb({
      actorUid: authCtx.uid,
      actorRole: authCtx.role,
      action: `fraud_flag_${action}`,
      targetType: 'fraud_flag',
      targetId: flagId,
      details: {
        participantId: resolved.participantId,
        contestId: resolved.contestId,
      },
    });

    return NextResponse.json({ flag: resolved });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[PATCH /api/admin/flags]', err);
    return NextResponse.json({ error: 'Failed to resolve fraud flag' }, { status: 500 });
  }
}
