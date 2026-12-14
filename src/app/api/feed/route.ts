import { NextResponse } from 'next/server';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '@/db/index';
import { contests, participants, votes } from '@/db/schema';
import { syncContestPhasesDb } from '@/db/repositories';
import { verifyOptionalAuth } from '@/lib/server-auth';
import type { Group, GroupMember } from '@/services/types';

export const dynamic = 'force-dynamic';

/**
 * GET /api/feed
 * Builds real 4-card voting groups strictly from active Cloud SQL PostgreSQL
 * contests, approved participants, and SQL-aggregated votes. Zero mock data.
 */
export async function GET(req: Request) {
  try {
    await syncContestPhasesDb();

    const viewer = await verifyOptionalAuth(req);
    const { searchParams } = new URL(req.url);
    const contestFilterId = searchParams.get('contestId');

    const contestConditions = [
      ne(contests.type, 'battle'),
      eq(contests.visibility, 'public'),
      inArray(contests.status, ['active', 'registration']),
    ];
    if (contestFilterId) {
      contestConditions.push(eq(contests.id, contestFilterId));
    }

    const activeContests = await db
      .select()
      .from(contests)
      .where(and(...contestConditions))
      .orderBy(desc(contests.isFeatured), desc(contests.createdAt));

    if (activeContests.length === 0) {
      return NextResponse.json(
        { data: [] },
        {
          headers: {
            'Cache-Control': viewer
              ? 'private, max-age=10'
              : 'public, s-maxage=15, stale-while-revalidate=60',
          },
        }
      );
    }

    const contestIds = activeContests.map((c) => c.id);

    const [approvedParticipants, aggGroupVotes, viewerVotes] = await Promise.all([
      db
        .select()
        .from(participants)
        .where(
          and(
            inArray(participants.contestId, contestIds),
            eq(participants.status, 'approved')
          )
        )
        .orderBy(desc(participants.submittedAt)),
      db
        .select({
          contestId: votes.contestId,
          groupId: votes.groupId,
          participantId: votes.participantId,
          weightedSum: sql<string>`coalesce(sum(${votes.trustWeight}::numeric), 0)::text`,
        })
        .from(votes)
        .where(inArray(votes.contestId, contestIds))
        .groupBy(votes.contestId, votes.groupId, votes.participantId),
      viewer
        ? db
            .select({
              groupId: votes.groupId,
              participantId: votes.participantId,
            })
            .from(votes)
            .where(and(inArray(votes.contestId, contestIds), eq(votes.voterUid, viewer.uid)))
        : Promise.resolve([]),
    ]);

    const participantsByContest = new Map<string, typeof approvedParticipants>();
    for (const p of approvedParticipants) {
      const list = participantsByContest.get(p.contestId) || [];
      list.push(p);
      participantsByContest.set(p.contestId, list);
    }

    const voteWeightsByGroupParticipant = new Map<string, number>();
    const voteWeightsByContestParticipant = new Map<string, number>();

    for (const row of aggGroupVotes) {
      const weight = Number(row.weightedSum) || 0;
      const gpKey = `${row.groupId}::${row.participantId}`;
      voteWeightsByGroupParticipant.set(
        gpKey,
        (voteWeightsByGroupParticipant.get(gpKey) || 0) + weight
      );
      const cpKey = `${row.contestId}::${row.participantId}`;
      voteWeightsByContestParticipant.set(
        cpKey,
        (voteWeightsByContestParticipant.get(cpKey) || 0) + weight
      );
    }

    const viewerPickByGroup = new Map<string, string>();
    for (const mv of viewerVotes) {
      viewerPickByGroup.set(mv.groupId, mv.participantId);
    }

    const groups: Group[] = [];

    for (const contest of activeContests) {
      const entries = participantsByContest.get(contest.id) || [];
      if (entries.length < 2) continue;

      const groupSize = Math.max(2, Math.min(4, contest.groupSize || 4));
      const roundNumber = Math.max(1, contest.currentRound || 1);
      const totalGroups = Math.ceil(entries.length / groupSize);

      for (let gIdx = 0; gIdx < totalGroups; gIdx++) {
        const chunk = entries.slice(gIdx * groupSize, (gIdx + 1) * groupSize);
        if (chunk.length < 2) continue;

        const groupNumber = gIdx + 1;
        const groupId = `${contest.id}-r${roundNumber}-g${groupNumber}`;

        const rawScores = chunk.map((entry) => {
          const groupScore =
            voteWeightsByGroupParticipant.get(`${groupId}::${entry.id}`) || 0;
          const contestScore =
            voteWeightsByContestParticipant.get(`${contest.id}::${entry.id}`) || 0;
          return groupScore > 0 ? groupScore : contestScore;
        });
        const totalScore = rawScores.reduce((acc, n) => acc + n, 0);

        const members: GroupMember[] = chunk.map((entry, idx) => {
          const data = (entry.submissionData || {}) as {
            name?: string;
            photos?: string[];
          };
          const photo = data.photos?.[0] || contest.coverUrl || '';
          const score = rawScores[idx];
          const sharePercent =
            totalScore > 0
              ? Math.round((score / totalScore) * 100)
              : Math.round(100 / chunk.length);

          return {
            participantId: entry.id,
            title: data.name || `${contest.title} #${gIdx * groupSize + idx + 1}`,
            photo,
            rankInGroup: idx + 1,
            sharePercent,
            result: null,
          };
        });

        const rankedOrder = [...members]
          .sort((a, b) => (b.sharePercent ?? 0) - (a.sharePercent ?? 0))
          .map((m) => m.participantId);
        members.forEach((m) => {
          m.rankInGroup = rankedOrder.indexOf(m.participantId) + 1;
        });

        groups.push({
          id: groupId,
          contestId: contest.id,
          contestTitle: contest.title,
          stageType: contest.swissEnabled ? 'swiss_stage' : 'group_stage',
          roundNumber,
          groupNumber,
          status: 'active',
          startsAt: (contest.votingStart || contest.createdAt).toISOString(),
          endsAt: contest.votingEnd
            ? contest.votingEnd.toISOString()
            : new Date(Date.now() + 72 * 3600_000).toISOString(),
          members,
          myPickId: viewerPickByGroup.get(groupId) || null,
        });
      }
    }

    return NextResponse.json(
      { data: groups },
      {
        headers: {
          'Cache-Control': viewer
            ? 'private, max-age=10'
            : 'public, s-maxage=15, stale-while-revalidate=60',
        },
      }
    );
  } catch (err) {
    console.error('GET /api/feed error:', err);
    return NextResponse.json(
      { error: 'Unable to load voting feed from database.' },
      { status: 500 }
    );
  }
}
