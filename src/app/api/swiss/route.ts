import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import { canRunSwissRounds } from '@/constants/permissions';
import { recordAdminAuditLogDb } from '@/db/repositories';
import {
  generateNextSwissRoundDb,
  getSwissStateDb,
  resetSwissTournamentDb,
  scoreSwissCurrentRoundDb,
  selectSwissAdvancersDb,
  startSwissRound1Db,
} from '@/db/swissRepository';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const contestId = url.searchParams.get('contestId')?.trim();
    if (!contestId) {
      return NextResponse.json({ error: 'Missing contestId' }, { status: 400 });
    }

    const state = await getSwissStateDb(contestId);
    if (!state) {
      return NextResponse.json({ error: 'Contest not found' }, { status: 404 });
    }

    return NextResponse.json({ state });
  } catch (err) {
    console.error('[GET /api/swiss]', err);
    return NextResponse.json({ error: 'Failed to load Swiss tournament state' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!canRunSwissRounds(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Only administrators or developers can manage Swiss rounds' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      contestId?: string;
      action?:
        | 'generate_round_1'
        | 'score_round'
        | 'generate_next_round'
        | 'select_advancers'
        | 'reset';
      totalRounds?: number;
      topCut?: number;
    };

    const contestId = body.contestId?.trim();
    const action = body.action;

    if (!contestId || !action) {
      return NextResponse.json(
        { error: 'Missing required fields: contestId and action' },
        { status: 400 }
      );
    }

    if (action === 'generate_round_1') {
      const totalRounds =
        typeof body.totalRounds === 'number'
          ? Math.max(1, Math.min(10, Math.round(body.totalRounds)))
          : 3;
      const result = await startSwissRound1Db(contestId, totalRounds);
      if (result.error) {
        return NextResponse.json({ error: result.error, state: result.state }, { status: 400 });
      }
      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: 'swiss_generate_round_1',
        targetType: 'swiss_round',
        targetId: contestId,
        details: {
          totalRounds,
          groupsCount: result.state.groups.length,
          entrants: result.state.standings.length,
        },
      });
      return NextResponse.json({ state: result.state });
    }

    if (action === 'score_round') {
      const state = await scoreSwissCurrentRoundDb(contestId);
      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: `swiss_score_round_${state.currentRound}`,
        targetType: 'swiss_round',
        targetId: contestId,
        details: {
          round: state.currentRound,
          leader: state.standings[0]?.name || state.standings[0]?.participantId || null,
        },
      });
      return NextResponse.json({ state });
    }

    if (action === 'generate_next_round') {
      const state = await generateNextSwissRoundDb(contestId);
      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: `swiss_pair_round_${state.currentRound}`,
        targetType: 'swiss_round',
        targetId: contestId,
        details: {
          round: state.currentRound,
          groupsCount: state.groups.length,
          repeatPairsCount: state.repeatPairsCount,
        },
      });
      return NextResponse.json({ state });
    }

    if (action === 'select_advancers') {
      const topCut =
        typeof body.topCut === 'number' ? Math.max(1, Math.min(32, Math.round(body.topCut))) : 4;
      const state = await selectSwissAdvancersDb(contestId, topCut);
      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: 'swiss_select_advancers',
        targetType: 'swiss_round',
        targetId: contestId,
        details: {
          topCut,
          advancingCount: state.advancers?.length ?? 0,
        },
      });
      return NextResponse.json({ state });
    }

    if (action === 'reset') {
      const state = await resetSwissTournamentDb(contestId);
      await recordAdminAuditLogDb({
        actorUid: authCtx.uid,
        actorRole: authCtx.role,
        action: 'swiss_reset',
        targetType: 'swiss_round',
        targetId: contestId,
        details: {},
      });
      return NextResponse.json({ state });
    }

    return NextResponse.json({ error: 'Unsupported Swiss action' }, { status: 400 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[POST /api/swiss]', err);
    return NextResponse.json({ error: 'Swiss tournament operation failed' }, { status: 500 });
  }
}
