import { NextResponse } from 'next/server';
import {
  AuthError,
  verifyOptionalAuth,
  verifyRequestAuth,
} from '@/lib/server-auth';
import {
  createContestDb,
  duplicateContestDb,
  getContestByIdDb,
  listContestsDb,
  recordAdminAuditLogDb,
} from '@/db/repositories';
import {
  canCreateContest,
  canManageContest,
  canViewHiddenAnalyticsTags,
} from '@/constants/permissions';
import type { ContestStatus, ContestType } from '@/constants/contestTypes';
import type { ContestAnalyticsMeta } from '@/types/analytics';

export const dynamic = 'force-dynamic';

const VALID_TYPES = new Set<string>(['battle', 'race', 'standard', 'eternal']);
const VALID_STATUSES = new Set<string>([
  'draft',
  'registration',
  'active',
  'paused',
  'completed',
  'blocked',
]);

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const includePausedOrBlocked =
      url.searchParams.get('includePausedOrBlocked') === 'true';

    const authCtx = await verifyOptionalAuth(req);
    const rows = await listContestsDb({
      includePausedOrBlocked,
      viewerRole: authCtx?.role ?? null,
      viewerUid: authCtx?.uid ?? null,
    });

    return NextResponse.json(
      { data: rows },
      {
        headers: {
          'Cache-Control': authCtx
            ? 'private, max-age=10'
            : 'public, s-maxage=15, stale-while-revalidate=60',
        },
      }
    );
  } catch (err) {
    console.error('GET /api/contests error:', err);
    return NextResponse.json({ error: 'Failed to load contests.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const body = (await req.json()) as Record<string, unknown>;

    // 1-click contest duplication into a private draft
    if (body.action === 'duplicate' && typeof body.sourceId === 'string') {
      const sourceId = body.sourceId.trim().slice(0, 128);
      const source = await getContestByIdDb(sourceId, authCtx.role);
      if (!source) {
        return NextResponse.json({ error: 'Source contest not found.' }, { status: 404 });
      }
      const ownerId = (source.created_by as string | null) ?? null;
      if (!canManageContest(authCtx.role, ownerId, authCtx.uid)) {
        return NextResponse.json(
          { error: 'Forbidden: Only managers or admins can duplicate this contest.' },
          { status: 403 }
        );
      }

      const allowHidden = canViewHiddenAnalyticsTags(authCtx.role);
      const cloned = await duplicateContestDb(sourceId, authCtx.uid, allowHidden);
      if (!cloned) {
        return NextResponse.json({ error: 'Unable to duplicate contest.' }, { status: 500 });
      }

      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: 'duplicate_contest',
        targetType: 'contest',
        targetId: String(cloned.id),
        details: { sourceId, title: cloned.title },
      });

      return NextResponse.json({ data: cloned }, { status: 201 });
    }

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return NextResponse.json({ error: 'Contest title is required.' }, { status: 400 });
    }

    const type: ContestType =
      typeof body.type === 'string' && VALID_TYPES.has(body.type)
        ? (body.type as ContestType)
        : 'standard';

    if (type !== 'battle' && !canCreateContest(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Organizer, Partner, or Admin role required for multi-stage contests.' },
        { status: 403 }
      );
    }

    const status: ContestStatus | undefined =
      typeof body.status === 'string' && VALID_STATUSES.has(body.status)
        ? (body.status as ContestStatus)
        : undefined;

    const allowHiddenAnalytics = canViewHiddenAnalyticsTags(authCtx.role);
    const analyticsMeta =
      allowHiddenAnalytics && body.analytics_meta && typeof body.analytics_meta === 'object'
        ? (body.analytics_meta as Partial<ContestAnalyticsMeta>)
        : undefined;

    const tags = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
      : undefined;

    const created = await createContestDb({
      title,
      description: typeof body.description === 'string' ? body.description : null,
      rules: typeof body.rules === 'string' ? body.rules : null,
      prize: typeof body.prize === 'string' ? body.prize : null,
      tags,
      type,
      status,
      category_id: typeof body.category_id === 'string' ? body.category_id : null,
      cover_url: typeof body.cover_url === 'string' ? body.cover_url : null,
      max_participants:
        typeof body.max_participants === 'number' ? body.max_participants : null,
      group_size: typeof body.group_size === 'number' ? body.group_size : undefined,
      swiss_enabled:
        typeof body.swiss_enabled === 'boolean' ? body.swiss_enabled : undefined,
      swiss_rounds_total:
        typeof body.swiss_rounds_total === 'number'
          ? body.swiss_rounds_total
          : undefined,
      registration_start:
        typeof body.registration_start === 'string' ? body.registration_start : null,
      registration_end:
        typeof body.registration_end === 'string' ? body.registration_end : null,
      voting_start: typeof body.voting_start === 'string' ? body.voting_start : null,
      voting_end: typeof body.voting_end === 'string' ? body.voting_end : null,
      is_featured: typeof body.is_featured === 'boolean' ? body.is_featured : true,
      createdBy: authCtx.uid,
      analyticsMeta,
      allowHiddenAnalytics,
    });

    if (allowHiddenAnalytics) {
      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: analyticsMeta?.analytics_enabled
          ? 'create_contest_with_analytics'
          : 'create_contest',
        targetType: 'contest',
        targetId: String(created.id),
        details: { title: created.title, type: created.type },
      });
    }

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/contests error:', err);
    return NextResponse.json({ error: 'Failed to create contest.' }, { status: 500 });
  }
}
