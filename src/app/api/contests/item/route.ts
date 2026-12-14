import { NextResponse } from 'next/server';
import { AuthError, verifyOptionalAuth, verifyRequestAuth } from '@/lib/server-auth';
import {
  deleteContestDb,
  getContestByIdDb,
  recordAdminAuditLogDb,
  updateContestDb,
} from '@/db/repositories';
import {
  canManageContest,
  canViewHiddenAnalyticsTags,
  isPlatformAdmin,
} from '@/constants/permissions';
import type { ContestStatus } from '@/constants/contestTypes';

export const dynamic = 'force-dynamic';

const ALLOWED_STATUSES: ContestStatus[] = [
  'draft',
  'registration',
  'active',
  'completed',
  'paused',
  'blocked',
];

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Missing contest id' }, { status: 400 });
    }

    const authCtx = await verifyOptionalAuth(req);
    const contest = await getContestByIdDb(id, authCtx?.role);

    if (!contest) {
      return NextResponse.json({ error: 'Contest not found' }, { status: 404 });
    }

    // Enforce visibility boundary for private contests
    const visibility = contest.visibility as string | undefined;
    const createdBy = contest.created_by as string | null | undefined;
    if (
      visibility === 'private' &&
      !isPlatformAdmin(authCtx?.role) &&
      (!authCtx || createdBy !== authCtx.uid)
    ) {
      return NextResponse.json({ error: 'Contest not found' }, { status: 404 });
    }

    return NextResponse.json({ contest });
  } catch (err) {
    console.error('[GET /api/contests/item]', err);
    return NextResponse.json({ error: 'Failed to load contest' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const url = new URL(req.url);
    const id = url.searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Missing contest id' }, { status: 400 });
    }

    const existing = await getContestByIdDb(id, authCtx.role);
    if (!existing) {
      return NextResponse.json({ error: 'Contest not found' }, { status: 404 });
    }

    const ownerId = (existing.created_by as string | null) ?? null;
    if (!canManageContest(authCtx.role, ownerId, authCtx.uid)) {
      return NextResponse.json(
        { error: 'Forbidden: You do not have permission to edit this contest' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as Record<string, unknown>;
    const updates: Record<string, unknown> = {};
    const admin = isPlatformAdmin(authCtx.role);
    const allowHidden = canViewHiddenAnalyticsTags(authCtx.role);

    if (typeof body.title === 'string') updates.title = body.title;
    if (body.description !== undefined) updates.description = body.description;
    if (body.rules !== undefined) updates.rules = body.rules;
    if (body.prize !== undefined) updates.prize = body.prize;
    if (Array.isArray(body.tags)) updates.tags = body.tags;
    if (typeof body.type === 'string' && admin) updates.type = body.type;
    if (body.category_id !== undefined) updates.category_id = body.category_id;
    if (body.cover_url !== undefined) updates.cover_url = body.cover_url;
    if (body.max_participants === null || typeof body.max_participants === 'number') {
      updates.max_participants = body.max_participants;
    }
    if (typeof body.group_size === 'number') updates.group_size = body.group_size;
    if (typeof body.swiss_enabled === 'boolean') updates.swiss_enabled = body.swiss_enabled;
    if (typeof body.swiss_rounds_total === 'number') {
      updates.swiss_rounds_total = body.swiss_rounds_total;
    }
    if (typeof body.current_round === 'number' && admin) {
      updates.current_round = body.current_round;
    }
    if (body.registration_start === null || typeof body.registration_start === 'string') {
      updates.registration_start = body.registration_start;
    }
    if (body.registration_end === null || typeof body.registration_end === 'string') {
      updates.registration_end = body.registration_end;
    }
    if (body.voting_start === null || typeof body.voting_start === 'string') {
      updates.voting_start = body.voting_start;
    }
    if (body.voting_end === null || typeof body.voting_end === 'string') {
      updates.voting_end = body.voting_end;
    }
    if (typeof body.is_featured === 'boolean' && admin) {
      updates.is_featured = body.is_featured;
    }

    if (typeof body.status === 'string') {
      if (!ALLOWED_STATUSES.includes(body.status as ContestStatus)) {
        return NextResponse.json({ error: 'Invalid contest status' }, { status: 400 });
      }
      if ((body.status === 'paused' || body.status === 'blocked') && !admin) {
        return NextResponse.json(
          { error: 'Forbidden: Only platform admins can pause or block contests' },
          { status: 403 }
        );
      }
      updates.status = body.status;
    }

    if (body.visibility === 'public' || body.visibility === 'private') {
      if (!admin) {
        return NextResponse.json(
          { error: 'Forbidden: Only platform admins can change visibility' },
          { status: 403 }
        );
      }
      updates.visibility = body.visibility;
    }

    if (allowHidden) {
      if (body.purpose !== undefined) updates.purpose = body.purpose;
      if (body.analytics_enabled !== undefined) updates.analytics_enabled = body.analytics_enabled;
      if (body.analytics_domain !== undefined) updates.analytics_domain = body.analytics_domain;
      if (body.signal_dimension !== undefined) updates.signal_dimension = body.signal_dimension;
      if (body.hidden_dev_tags !== undefined) updates.hidden_dev_tags = body.hidden_dev_tags;
      if (body.side_a_trait !== undefined) updates.side_a_trait = body.side_a_trait;
      if (body.side_b_trait !== undefined) updates.side_b_trait = body.side_b_trait;
    }

    const updated = await updateContestDb(id, updates, allowHidden);
    if (!updated) {
      return NextResponse.json({ error: 'Contest not found' }, { status: 404 });
    }

    await recordAdminAuditLogDb({
      actorUid: authCtx.uid,
      actorRole: authCtx.role,
      action: 'update_contest',
      targetType: 'contest',
      targetId: id,
      details: { updatedFields: Object.keys(updates) },
    });

    return NextResponse.json({ contest: updated });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[PATCH /api/contests/item]', err);
    return NextResponse.json({ error: 'Failed to update contest' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const url = new URL(req.url);
    const id = url.searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Missing contest id' }, { status: 400 });
    }

    const existing = await getContestByIdDb(id, authCtx.role);
    if (!existing) {
      return NextResponse.json({ error: 'Contest not found' }, { status: 404 });
    }

    const ownerId = (existing.created_by as string | null) ?? null;
    if (!isPlatformAdmin(authCtx.role) && ownerId !== authCtx.uid) {
      return NextResponse.json(
        { error: 'Forbidden: Only admins or the contest owner can delete this contest' },
        { status: 403 }
      );
    }

    const deleted = await deleteContestDb(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Contest not found' }, { status: 404 });
    }

    await recordAdminAuditLogDb({
      actorUid: authCtx.uid,
      actorRole: authCtx.role,
      action: 'delete_contest',
      targetType: 'contest',
      targetId: id,
      details: { title: existing.title },
    });

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[DELETE /api/contests/item]', err);
    return NextResponse.json({ error: 'Failed to delete contest' }, { status: 500 });
  }
}
