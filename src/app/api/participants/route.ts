import { NextResponse } from 'next/server';
import { AuthError, verifyOptionalAuth, verifyRequestAuth } from '@/lib/server-auth';
import {
  adjustUserTrustDb,
  createNotificationDb,
  createParticipantDb,
  deleteParticipantDb,
  getContestByIdDb,
  getParticipantByIdDb,
  listParticipantsByContestDb,
  listParticipantsByUserDb,
  listPendingParticipantsDb,
  recordAdminAuditLogDb,
  resetParticipantVotesDb,
  updateParticipantDb,
} from '@/db/repositories';
import {
  canManageContest,
  canModerateContests,
  isPlatformAdmin,
} from '@/constants/permissions';

export const dynamic = 'force-dynamic';

type ParticipantStatusFilter =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'eliminated'
  | 'waitlisted'
  | 'all';
const VALID_STATUS_FILTERS: ParticipantStatusFilter[] = [
  'pending',
  'approved',
  'rejected',
  'eliminated',
  'waitlisted',
  'all',
];

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get('id')?.trim();
    const contestId = url.searchParams.get('contestId')?.trim();
    const mine = url.searchParams.get('mine') === 'true';
    const pending = url.searchParams.get('pending') === 'true';
    const statusParam = (url.searchParams.get('status') || 'approved') as ParticipantStatusFilter;

    if (id) {
      const participant = await getParticipantByIdDb(id);
      if (!participant) {
        return NextResponse.json({ error: 'Participant not found' }, { status: 404 });
      }
      return NextResponse.json({ participant });
    }

    if (mine) {
      const authCtx = await verifyRequestAuth(req);
      const list = await listParticipantsByUserDb(authCtx.uid);
      return NextResponse.json({ participants: list });
    }

    if (pending) {
      const authCtx = await verifyRequestAuth(req);
      if (!canModerateContests(authCtx.role)) {
        return NextResponse.json(
          { error: 'Forbidden: Moderation privileges required' },
          { status: 403 }
        );
      }
      const includeWaitlisted = url.searchParams.get('includeWaitlisted') === 'true';
      const list = await listPendingParticipantsDb(includeWaitlisted);
      return NextResponse.json({ participants: list });
    }

    if (!contestId) {
      return NextResponse.json(
        { error: 'Missing required query parameter (contestId, id, mine, or pending)' },
        { status: 400 }
      );
    }

    const safeStatus: ParticipantStatusFilter = VALID_STATUS_FILTERS.includes(statusParam)
      ? statusParam
      : 'approved';

    // Non-moderators can only query approved entries publicly
    let effectiveStatus: ParticipantStatusFilter = safeStatus;
    if (safeStatus !== 'approved') {
      const authCtx = await verifyOptionalAuth(req);
      if (!authCtx || !canModerateContests(authCtx.role)) {
        effectiveStatus = 'approved';
      }
    }

    const list = await listParticipantsByContestDb(contestId, effectiveStatus);
    return NextResponse.json({ participants: list });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[GET /api/participants]', err);
    return NextResponse.json({ error: 'Failed to load participants' }, { status: 500 });
  }
}

function sanitizeSubmissionPhotos(raw: Record<string, unknown>): {
  error?: string;
  sanitized: Record<string, unknown>;
} {
  const photosRaw = Array.isArray(raw.photos) ? raw.photos : [];
  if (photosRaw.length > 4) {
    return {
      error: 'Each entry may include at most 4 photos.',
      sanitized: raw,
    };
  }

  const cleanPhotos: string[] = [];
  for (const item of photosRaw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > 320_000) {
      return {
        error: 'One of the uploaded photos exceeds the 220 KB limit.',
        sanitized: raw,
      };
    }
    const isSafeRelative = trimmed.startsWith('/') && !trimmed.startsWith('//');
    const isSafeData = trimmed.startsWith('data:image/');
    let isSafeHttp = false;
    if (!isSafeRelative && !isSafeData) {
      try {
        const parsed = new URL(trimmed);
        isSafeHttp = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        isSafeHttp = false;
      }
    }
    if (!isSafeRelative && !isSafeData && !isSafeHttp) {
      return {
        error: 'Invalid photo URL scheme detected.',
        sanitized: raw,
      };
    }
    cleanPhotos.push(trimmed);
  }

  return {
    sanitized: {
      ...raw,
      photos: cleanPhotos,
    },
  };
}

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const body = (await req.json()) as {
      contestId?: string;
      submissionData?: Record<string, unknown>;
      competitors?: Array<Record<string, unknown>>;
      allowMultiple?: boolean;
      autoApprove?: boolean;
    };

    const contestId = body.contestId?.trim();
    if (!contestId) {
      return NextResponse.json({ error: 'Missing contestId' }, { status: 400 });
    }

    const contest = await getContestByIdDb(contestId, authCtx.role);
    if (!contest) {
      return NextResponse.json({ error: 'Contest not found' }, { status: 404 });
    }

    const ownerId = (contest.created_by as string | null) ?? null;
    const isManager = canManageContest(authCtx.role, ownerId, authCtx.uid);

    // Batch creation for battle/contest managers
    if (Array.isArray(body.competitors) && body.competitors.length > 0) {
      if (!isManager && !canModerateContests(authCtx.role)) {
        return NextResponse.json(
          { error: 'Forbidden: Only contest managers can batch-add contenders' },
          { status: 403 }
        );
      }

      const created = [];
      for (const comp of body.competitors.slice(0, 20)) {
        const checked = sanitizeSubmissionPhotos(comp);
        if (checked.error) {
          return NextResponse.json({ error: checked.error }, { status: 400 });
        }
        const res = await createParticipantDb({
          contestId,
          userUid: authCtx.uid,
          submissionData: checked.sanitized,
          status: 'approved',
          allowMultiple: true,
        });
        if (res.participant) created.push(res.participant);
      }
      return NextResponse.json({ participants: created }, { status: 201 });
    }

    if (!body.submissionData || typeof body.submissionData !== 'object') {
      return NextResponse.json({ error: 'Missing submissionData' }, { status: 400 });
    }

    const checked = sanitizeSubmissionPhotos(body.submissionData);
    if (checked.error) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }

    // Enforce contest capacity for regular entrants (queue overflow into priority waitlist during registration)
    const maxCap = typeof contest.max_participants === 'number' ? contest.max_participants : null;
    let initialStatus: 'pending' | 'approved' | 'waitlisted' =
      body.autoApprove && (isManager || canModerateContests(authCtx.role))
        ? 'approved'
        : 'pending';
    let initialAdminNote: string | null = null;

    if (!isManager && !canModerateContests(authCtx.role)) {
      if (contest.status !== 'registration' && contest.status !== 'active') {
        return NextResponse.json(
          { error: 'This contest is no longer accepting new entries.' },
          { status: 409 }
        );
      }
      if (maxCap && maxCap > 0) {
        const existingList = await listParticipantsByContestDb(contestId, 'all');
        const activeCount = existingList.filter(
          (p) => p.status === 'approved' || p.status === 'pending'
        ).length;
        if (activeCount >= maxCap) {
          if (contest.status === 'registration') {
            initialStatus = 'waitlisted';
            initialAdminNote =
              'Priority waitlist: all main slots are filled; eligible for automatic promotion if a spot opens or this contest repeats.';
          } else {
            return NextResponse.json(
              { error: `This contest has reached its maximum capacity (${maxCap} entries).` },
              { status: 409 }
            );
          }
        }
      }
    }

    const allowMultiple = Boolean(
      body.allowMultiple && (isManager || canModerateContests(authCtx.role))
    );

    const result = await createParticipantDb({
      contestId,
      userUid: authCtx.uid,
      submissionData: checked.sanitized,
      status: initialStatus,
      adminNote: initialAdminNote,
      allowMultiple,
    });

    if (result.duplicate) {
      return NextResponse.json(
        { error: 'You have already submitted an entry to this contest' },
        { status: 409 }
      );
    }

    return NextResponse.json({ participant: result.participant }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[POST /api/participants]', err);
    return NextResponse.json({ error: 'Failed to submit participant' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const body = (await req.json()) as {
      id?: string;
      action?: 'reset_votes';
      status?: 'pending' | 'approved' | 'rejected' | 'eliminated' | 'waitlisted';
      adminNote?: string | null;
      submissionData?: Record<string, unknown>;
      trustDelta?: number;
      notify?: {
        type?: string;
        title?: string;
        body?: string;
        metadata?: Record<string, unknown>;
      } | null;
    };

    const id = body.id?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Missing participant id' }, { status: 400 });
    }

    const existing = await getParticipantByIdDb(id);
    if (!existing) {
      return NextResponse.json({ error: 'Participant not found' }, { status: 404 });
    }

    if (body.action === 'reset_votes') {
      if (!isPlatformAdmin(authCtx.role)) {
        return NextResponse.json(
          { error: 'Forbidden: Only admins can reset participant votes' },
          { status: 403 }
        );
      }
      await resetParticipantVotesDb(id);
      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: 'reset_participant_votes',
        targetType: 'participant',
        targetId: id,
        details: { contestId: existing.contest_id },
      });
      return NextResponse.json({ ok: true, id });
    }

    const isMod = canModerateContests(authCtx.role);
    const isOwner = existing.user_id === authCtx.uid;

    if (!isMod && !isOwner) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (
      (body.status !== undefined ||
        body.adminNote !== undefined ||
        body.trustDelta !== undefined ||
        body.notify !== undefined) &&
      !isMod
    ) {
      return NextResponse.json(
        { error: 'Forbidden: Only moderators or admins can change entry status' },
        { status: 403 }
      );
    }

    const mergedSubmission =
      body.submissionData && typeof body.submissionData === 'object'
        ? {
            ...(existing.submission_data as Record<string, unknown>),
            ...body.submissionData,
          }
        : undefined;

    const updated = await updateParticipantDb(id, {
      status: body.status,
      adminNote: body.adminNote,
      submissionData: mergedSubmission,
    });

    let trustAdjustmentResult: { previousScore: number; newScore: number } | null = null;
    if (
      isMod &&
      typeof body.trustDelta === 'number' &&
      Number.isFinite(body.trustDelta) &&
      body.trustDelta !== 0
    ) {
      const clampedDelta = Math.max(-5, Math.min(5, body.trustDelta));
      trustAdjustmentResult = await adjustUserTrustDb(existing.user_id, clampedDelta);
    }

    if (isMod && body.notify && body.notify.title?.trim() && body.notify.body?.trim()) {
      await createNotificationDb({
        userUid: existing.user_id,
        type: body.notify.type || `entry_${body.status || 'updated'}`,
        title: body.notify.title.trim(),
        body: body.notify.body.trim(),
        contestId: existing.contest_id,
        participantId: id,
        metadata: {
          ...(body.notify.metadata || {}),
          ...(trustAdjustmentResult
            ? {
                trustDelta: body.trustDelta,
                newTrustScore: trustAdjustmentResult.newScore,
              }
            : {}),
        },
        createdBy: authCtx.uid,
      });
    }

    if (isMod && (body.status || body.adminNote !== undefined || trustAdjustmentResult)) {
      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: `participant_${body.status || 'updated'}`,
        targetType: 'participant',
        targetId: id,
        details: {
          contestId: existing.contest_id,
          status: body.status,
          adminNote: body.adminNote ?? null,
          trustDelta: body.trustDelta ?? 0,
          notified: Boolean(body.notify?.title && body.notify?.body),
        },
      });
    }

    return NextResponse.json({ participant: updated });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[PATCH /api/participants]', err);
    return NextResponse.json({ error: 'Failed to update participant' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const url = new URL(req.url);
    const id = url.searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Missing participant id' }, { status: 400 });
    }

    const existing = await getParticipantByIdDb(id);
    if (!existing) {
      return NextResponse.json({ error: 'Participant not found' }, { status: 404 });
    }

    if (!isPlatformAdmin(authCtx.role) && existing.user_id !== authCtx.uid) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await deleteParticipantDb(id);
    await recordAdminAuditLogDb({
      actorUid: authCtx.uid,
      actorRole: authCtx.role,
      action: 'delete_participant',
      targetType: 'participant',
      targetId: id,
      details: { contestId: existing.contest_id },
    });

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[DELETE /api/participants]', err);
    return NextResponse.json({ error: 'Failed to delete participant' }, { status: 500 });
  }
}
