import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import {
  listAllUsersForAdmin,
  recordAdminAuditLogDb,
  updateUserRoleAndTierDb,
} from '@/db/repositories';
import {
  ALL_ASSIGNABLE_ROLES,
  ALL_SUBSCRIPTION_TIERS,
  canAssignRole,
  isPlatformAdmin,
  type SubscriptionTier,
  type UserRole,
} from '@/constants/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!isPlatformAdmin(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Platform admin access required' },
        { status: 403 }
      );
    }

    const profiles = await listAllUsersForAdmin();
    return NextResponse.json({ profiles });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[GET /api/admin/users]', err);
    return NextResponse.json({ error: 'Failed to load users' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!isPlatformAdmin(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Platform admin access required' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      targetUid?: string;
      role?: UserRole;
      subscriptionTier?: SubscriptionTier;
    };

    const targetUid = body.targetUid?.trim();
    if (!targetUid) {
      return NextResponse.json({ error: 'Missing targetUid' }, { status: 400 });
    }

    const updates: { role?: UserRole; subscriptionTier?: SubscriptionTier } = {};

    if (body.role !== undefined) {
      const assignable = ALL_ASSIGNABLE_ROLES as readonly string[];
      if (!assignable.includes(body.role)) {
        return NextResponse.json({ error: 'Invalid role specified' }, { status: 400 });
      }
      if (!canAssignRole(authCtx.role, body.role)) {
        return NextResponse.json(
          { error: 'Forbidden: Your role cannot assign the requested role' },
          { status: 403 }
        );
      }
      updates.role = body.role;
    }

    if (body.subscriptionTier !== undefined) {
      if (!ALL_SUBSCRIPTION_TIERS.includes(body.subscriptionTier)) {
        return NextResponse.json({ error: 'Invalid subscription tier' }, { status: 400 });
      }
      updates.subscriptionTier = body.subscriptionTier;
    }

    if (!updates.role && !updates.subscriptionTier) {
      return NextResponse.json({ error: 'No valid updates provided' }, { status: 400 });
    }

    const updated = await updateUserRoleAndTierDb(targetUid, updates);
    if (!updated) {
      return NextResponse.json({ error: 'Target user not found' }, { status: 404 });
    }

    await recordAdminAuditLogDb({
      actorUid: authCtx.uid,
      actorRole: authCtx.role,
      action: updates.role ? 'assign_user_role' : 'update_subscription_tier',
      targetType: 'user',
      targetId: targetUid,
      details: updates,
    });

    return NextResponse.json({ profile: updated });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[PATCH /api/admin/users]', err);
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }
}
