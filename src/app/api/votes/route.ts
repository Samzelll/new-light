import { NextResponse } from 'next/server';
import { AuthError, hashClientIp, verifyOptionalAuth, verifyRequestAuth } from '@/lib/server-auth';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  cancelVoteDb,
  castEternalVoteDb,
  castVoteDb,
  getContestByIdDb,
  getContestVoteSummaryDb,
  listEternalVotesByUserDb,
  listVotesByContestDb,
  listVotesByUserDb,
} from '@/db/repositories';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const contestId = url.searchParams.get('contestId');
    const mine = url.searchParams.get('mine') === 'true';
    const eternal = url.searchParams.get('eternal') === 'true';
    const summary = url.searchParams.get('summary') === 'true';

    if (mine) {
      const authCtx = await verifyRequestAuth(req);
      const data = eternal
        ? await listEternalVotesByUserDb(authCtx.uid)
        : await listVotesByUserDb(authCtx.uid);
      return NextResponse.json({ data });
    }

    if (contestId) {
      const cleanContestId = contestId.trim().slice(0, 128);
      if (summary) {
        const viewer = await verifyOptionalAuth(req);
        const agg = await getContestVoteSummaryDb(cleanContestId, viewer?.uid ?? null);
        return NextResponse.json(
          { data: agg },
          {
            headers: {
              'Cache-Control': viewer
                ? 'private, max-age=10'
                : 'public, s-maxage=15, stale-while-revalidate=60',
            },
          }
        );
      }

      const data = await listVotesByContestDb(cleanContestId);
      return NextResponse.json({ data });
    }

    return NextResponse.json({ data: [] });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('GET /api/votes error:', err);
    return NextResponse.json({ error: 'Failed to load votes.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);

    const limit = checkRateLimit(`vote:${authCtx.uid}`, 35, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `Voting too fast. Please wait ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json()) as Record<string, unknown>;

    const contestId =
      typeof body.contestId === 'string' ? body.contestId.trim().slice(0, 128) : '';
    const participantId =
      typeof body.participantId === 'string'
        ? body.participantId.trim().slice(0, 128)
        : '';

    if (!contestId || !participantId) {
      return NextResponse.json(
        { error: 'contestId and participantId are required.' },
        { status: 400 }
      );
    }

    const contest = await getContestByIdDb(contestId, authCtx.role);
    if (!contest) {
      return NextResponse.json({ error: 'Contest not found.' }, { status: 404 });
    }
    const status = String(contest.status || '');
    if (status === 'paused' || status === 'blocked' || status === 'completed' || status === 'draft') {
      return NextResponse.json(
        { error: `Voting is closed for this contest (${status}).` },
        { status: 409 }
      );
    }

    if (body.eternal === true) {
      const saved = await castEternalVoteDb({
        contestId,
        voterUid: authCtx.uid,
        participantId,
      });
      return NextResponse.json({ data: saved }, { status: 201 });
    }

    const stageId =
      typeof body.stageId === 'string' && body.stageId.trim()
        ? body.stageId.trim().slice(0, 128)
        : contestId;
    const groupId =
      typeof body.groupId === 'string' && body.groupId.trim()
        ? body.groupId.trim().slice(0, 128)
        : contestId;

    const ipHash = hashClientIp(req);
    const saved = await castVoteDb({
      contestId,
      stageId,
      groupId,
      voterUid: authCtx.uid,
      participantId,
      ipHash,
    });

    return NextResponse.json({ data: saved }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/votes error:', err);
    return NextResponse.json({ error: 'Failed to record vote.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);

    const limit = checkRateLimit(`vote:${authCtx.uid}`, 35, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `Please wait ${limit.retryAfterSec}s before updating your vote.` },
        { status: 429 }
      );
    }

    const url = new URL(req.url);
    const contestId = url.searchParams.get('contestId')?.trim().slice(0, 128) || '';
    const groupId = url.searchParams.get('groupId')?.trim().slice(0, 128) || undefined;

    if (!contestId) {
      return NextResponse.json({ error: 'contestId is required.' }, { status: 400 });
    }

    await cancelVoteDb({
      contestId,
      groupId,
      voterUid: authCtx.uid,
    });

    return NextResponse.json({ data: { cancelled: true } });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('DELETE /api/votes error:', err);
    return NextResponse.json({ error: 'Failed to cancel vote.' }, { status: 500 });
  }
}
