import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../index';
import {
  categories,
  contests,
  eternalVotes,
  fraudFlags,
  participants,
  userDailyLog,
  userPreferenceSignals,
  userPrivateDemographics,
  userTrust,
  users,
  votes,
} from '../schema';
import { computeTrustLevel, wrapDbError } from './helpers';
import { syncContestPhasesDb } from './contests.repo';
import { getUserTrustDb } from './users.repo';

export async function listVotesByContestDb(contestId: string) {
  try {
    const rows = await db
      .select()
      .from(votes)
      .where(eq(votes.contestId, contestId))
      .orderBy(desc(votes.createdAt));

    return rows.map((v) => ({
      id: v.id,
      contest_id: v.contestId,
      stage_id: v.stageId,
      group_id: v.groupId,
      voter_id: v.voterUid,
      participant_id: v.participantId,
      trust_weight: Number(v.trustWeight),
      created_at: v.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listVotesByContestDb', error);
  }
}

export async function getContestVoteSummaryDb(
  contestId: string,
  viewerUid?: string | null
) {
  try {
    const [aggRows, myRows] = await Promise.all([
      db
        .select({
          participantId: votes.participantId,
          voteCount: sql<number>`count(*)::int`,
          weightedSum: sql<string>`coalesce(sum(${votes.trustWeight}::numeric), 0)::text`,
        })
        .from(votes)
        .where(eq(votes.contestId, contestId))
        .groupBy(votes.participantId),
      viewerUid
        ? db
            .select({ participantId: votes.participantId })
            .from(votes)
            .where(and(eq(votes.contestId, contestId), eq(votes.voterUid, viewerUid)))
            .limit(1)
        : Promise.resolve([]),
    ]);

    let totalVotes = 0;
    let totalWeight = 0;
    const rawEntries = aggRows.map((r) => {
      const count = Number(r.voteCount) || 0;
      const weight = Math.round((Number(r.weightedSum) || 0) * 100) / 100;
      totalVotes += count;
      totalWeight += weight;
      return { participantId: r.participantId, count, weight };
    });

    const byParticipant: Record<string, { count: number; weight: number; percent: number }> = {};
    for (const entry of rawEntries) {
      const percent =
        totalWeight > 0 ? Math.round((entry.weight / totalWeight) * 1000) / 10 : 0;
      byParticipant[entry.participantId] = {
        count: entry.count,
        weight: entry.weight,
        percent,
      };
    }

    return {
      contestId,
      totalVotes,
      totalWeight: Math.round(totalWeight * 100) / 100,
      byParticipant,
      myPickId: myRows[0]?.participantId ?? null,
    };
  } catch (error) {
    wrapDbError('getContestVoteSummaryDb', error);
  }
}

/**
 * Single aggregated query replacing the N+1 waterfall for the Battles feed.
 * Fetches public 1v1 battles, their approved participants, and SQL-aggregated vote totals in 3 flat queries.
 */
export async function listAggregatedBattlesDb(viewerUid?: string | null) {
  try {
    await syncContestPhasesDb();

    const [catRows, battleContests] = await Promise.all([
      db.select().from(categories),
      db
        .select()
        .from(contests)
        .where(
          and(
            eq(contests.visibility, 'public'),
            inArray(contests.status, ['active', 'registration', 'completed']),
            sql`(${contests.type} = 'battle' OR ${contests.groupSize} = 2)`
          )
        )
        .orderBy(desc(contests.isFeatured), desc(contests.createdAt))
        .limit(50),
    ]);

    if (battleContests.length === 0) return [];

    const contestIds = battleContests.map((c) => c.id);
    const catMap = new Map(catRows.map((c) => [c.id, c.name]));

    const [partRows, aggVoteRows, myVoteRows] = await Promise.all([
      db
        .select({
          participant: participants,
          author: {
            username: users.username,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
          },
        })
        .from(participants)
        .leftJoin(users, eq(participants.userUid, users.firebaseUid))
        .where(
          and(
            inArray(participants.contestId, contestIds),
            eq(participants.status, 'approved')
          )
        )
        .orderBy(participants.submittedAt),
      db
        .select({
          contestId: votes.contestId,
          participantId: votes.participantId,
          voteCount: sql<number>`count(*)::int`,
          weightedSum: sql<string>`coalesce(sum(${votes.trustWeight}::numeric), 0)::text`,
        })
        .from(votes)
        .where(inArray(votes.contestId, contestIds))
        .groupBy(votes.contestId, votes.participantId),
      viewerUid
        ? db
            .select({
              contestId: votes.contestId,
              participantId: votes.participantId,
            })
            .from(votes)
            .where(and(inArray(votes.contestId, contestIds), eq(votes.voterUid, viewerUid)))
        : Promise.resolve([]),
    ]);

    const partsByContest = new Map<string, typeof partRows>();
    for (const r of partRows) {
      const list = partsByContest.get(r.participant.contestId) || [];
      list.push(r);
      partsByContest.set(r.participant.contestId, list);
    }

    const weightByPart = new Map<string, number>();
    for (const v of aggVoteRows) {
      weightByPart.set(v.participantId, Math.round((Number(v.weightedSum) || 0) * 10) / 10);
    }

    const myVoteByContest = new Map<string, string>();
    for (const mv of myVoteRows) {
      myVoteByContest.set(mv.contestId, mv.participantId);
    }

    const results = [];
    for (const c of battleContests) {
      const entries = partsByContest.get(c.id) || [];
      if (entries.length < 2) continue;
      const p1 = entries[0];
      const p2 = entries[1];

      const p1Data = (p1.participant.submissionData || {}) as {
        name?: string;
        author?: string;
        description?: string;
        photos?: string[];
      };
      const p2Data = (p2.participant.submissionData || {}) as {
        name?: string;
        author?: string;
        description?: string;
        photos?: string[];
      };

      const p1Votes = weightByPart.get(p1.participant.id) ?? 0;
      const p2Votes = weightByPart.get(p2.participant.id) ?? 0;
      const total = p1Votes + p2Votes;
      const p1Percent = total > 0 ? Number(((p1Votes / total) * 100).toFixed(1)) : 50;
      const p2Percent = total > 0 ? Number((100 - p1Percent).toFixed(1)) : 50;

      const myPick = myVoteByContest.get(c.id) || null;
      const myCorner: 'red' | 'green' | null =
        myPick === p1.participant.id ? 'red' : myPick === p2.participant.id ? 'green' : null;

      const categoryName = (c.categoryId && catMap.get(c.categoryId)) || 'Showdown Duel';
      const customTags = Array.isArray(c.tags) ? c.tags : [];

      results.push({
        id: `battle-${c.id}`,
        contestId: c.id,
        title: c.title || '1v1 Battle',
        category: categoryName,
        status: c.status,
        votingEnd: c.votingEnd ? c.votingEnd.toISOString() : null,
        timeRemaining: c.status === 'active' ? 'Voting active' : c.status,
        tags: customTags.length > 0 ? customTags : ['Battle', categoryName].filter(Boolean),
        isPopular: Boolean(c.isFeatured),
        sponsorName: c.prize || 'Community Arena Duel',
        myCorner,
        totalVotes: total,
        red: {
          id: p1.participant.id,
          name: p1Data.name || p1.author?.displayName || p1.author?.username || 'Contender 1',
          author: p1Data.author?.trim() || p1.author?.username || '',
          authorAvatar: p1.author?.avatarUrl || '',
          authorBio: p1Data.description || '',
          photo: p1Data.photos?.[0] || c.coverUrl || '/img/contests/tennis_court.jpg',
          percent: p1Percent,
          votes: p1Votes,
        },
        green: {
          id: p2.participant.id,
          name: p2Data.name || p2.author?.displayName || p2.author?.username || 'Contender 2',
          author: p2Data.author?.trim() || p2.author?.username || '',
          authorAvatar: p2.author?.avatarUrl || '',
          authorBio: p2Data.description || '',
          photo: p2Data.photos?.[0] || c.coverUrl || '/img/contests/design_ideas.jpg',
          percent: p2Percent,
          votes: p2Votes,
        },
      });
    }

    return results;
  } catch (error) {
    wrapDbError('listAggregatedBattlesDb', error);
  }
}

export async function listVotesByUserDb(uid: string) {
  try {
    const rows = await db
      .select({
        vote: votes,
        contest: {
          id: contests.id,
          title: contests.title,
        },
      })
      .from(votes)
      .leftJoin(contests, eq(votes.contestId, contests.id))
      .where(eq(votes.voterUid, uid))
      .orderBy(desc(votes.createdAt))
      .limit(100);

    return rows.map(({ vote, contest }) => ({
      id: vote.id,
      contest_id: vote.contestId,
      stage_id: vote.stageId,
      group_id: vote.groupId,
      voter_id: vote.voterUid,
      participant_id: vote.participantId,
      trust_weight: Number(vote.trustWeight),
      created_at: vote.createdAt.toISOString(),
      contests: contest || undefined,
    }));
  } catch (error) {
    wrapDbError('listVotesByUserDb', error);
  }
}

export async function castVoteDb(params: {
  contestId: string;
  stageId: string;
  groupId: string;
  voterUid: string;
  participantId: string;
  ipHash: string;
}) {
  try {
    const trust = await getUserTrustDb(params.voterUid);
    const baseWeight = Math.max(1, Math.min(20, trust.score || 1));
    const resolvedGroupId = params.groupId || params.contestId;

    const sameIpVotes = await db
      .select({ voterUid: votes.voterUid })
      .from(votes)
      .where(
        and(
          eq(votes.groupId, resolvedGroupId),
          eq(votes.ipHash, params.ipHash)
        )
      );
    const distinctOtherAccounts = new Set(
      sameIpVotes.map((r) => r.voterUid).filter((uid) => uid !== params.voterUid)
    );
    const ipCollapsed = distinctOtherAccounts.size >= 2;
    const effectiveWeight = ipCollapsed
      ? Math.max(0.1, Math.round(baseWeight * 0.1 * 100) / 100)
      : baseWeight;
    const weightStr = effectiveWeight.toFixed(2);

    const now = new Date();
    const saved = await db
      .insert(votes)
      .values({
        contestId: params.contestId,
        stageId: params.stageId || params.contestId,
        groupId: resolvedGroupId,
        voterUid: params.voterUid,
        participantId: params.participantId,
        trustWeight: weightStr,
        ipHash: params.ipHash,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: [votes.voterUid, votes.groupId],
        set: {
          participantId: params.participantId,
          trustWeight: weightStr,
          ipHash: params.ipHash,
        },
      })
      .returning();

    const today = now.toISOString().split('T')[0];
    await db
      .insert(userDailyLog)
      .values({
        userUid: params.voterUid,
        logDate: today,
        votesCast: 1,
      })
      .onConflictDoUpdate({
        target: [userDailyLog.userUid, userDailyLog.logDate],
        set: {
          votesCast: sql`${userDailyLog.votesCast} + 1`,
        },
      });

    if (ipCollapsed) {
      const existingIpFlag = await db
        .select({ id: fraudFlags.id })
        .from(fraudFlags)
        .where(
          and(
            eq(fraudFlags.participantId, params.participantId),
            eq(fraudFlags.flagType, 'ip_cluster'),
            eq(fraudFlags.reviewed, false)
          )
        )
        .limit(1);
      if (existingIpFlag.length === 0) {
        await db.insert(fraudFlags).values({
          participantId: params.participantId,
          contestId: params.contestId,
          severity: 'high',
          flagType: 'ip_cluster',
          reason: `IP-collapse triggered: ${distinctOtherAccounts.size + 1} accounts voted from the same hashed network in group ${resolvedGroupId}.`,
          reviewed: false,
          createdAt: now,
        });
      }
    }

    const oneMinuteAgo = new Date(now.getTime() - 60_000);
    const recentUserVotes = await db
      .select({ id: votes.id })
      .from(votes)
      .where(
        and(
          eq(votes.voterUid, params.voterUid),
          sql`${votes.createdAt} >= ${oneMinuteAgo}`
        )
      );
    if (recentUserVotes.length >= 12) {
      const existingSpeedFlag = await db
        .select({ id: fraudFlags.id })
        .from(fraudFlags)
        .where(
          and(
            eq(fraudFlags.participantId, params.participantId),
            eq(fraudFlags.flagType, 'speed_voting'),
            eq(fraudFlags.reviewed, false)
          )
        )
        .limit(1);
      if (existingSpeedFlag.length === 0) {
        await db.insert(fraudFlags).values({
          participantId: params.participantId,
          contestId: params.contestId,
          severity: 'medium',
          flagType: 'speed_voting',
          reason: `Rapid voting burst detected (${recentUserVotes.length} votes within 60 seconds).`,
          reviewed: false,
          createdAt: now,
        });
      }
    }

    const [dailyRows, distinctContestRows] = await Promise.all([
      db
        .select({ logDate: userDailyLog.logDate })
        .from(userDailyLog)
        .where(eq(userDailyLog.userUid, params.voterUid)),
      db
        .selectDistinct({ contestId: votes.contestId })
        .from(votes)
        .where(eq(votes.voterUid, params.voterUid)),
    ]);

    const daysActive = Math.max(1, dailyRows.length);
    const contestsVoted = distinctContestRows.length;
    const diversity = Math.min(1, Number((contestsVoted / Math.max(1, contestsVoted + 3)).toFixed(3)));
    const targetRaw = Math.min(
      20,
      Math.max(1, 1 + daysActive * 0.45 + contestsVoted * 0.35 + diversity * 2)
    );
    const cappedNextScore = Math.min(20, Math.min(trust.score + 2.0, Math.max(trust.score, targetRaw)));
    const nextLevel = computeTrustLevel(cappedNextScore);

    await db
      .update(userTrust)
      .set({
        score: cappedNextScore.toFixed(2),
        level: nextLevel,
        daysActive,
        contestsVoted,
        voteDiversity: diversity.toFixed(3),
        lastUpdated: now,
      })
      .where(eq(userTrust.userUid, params.voterUid));

    const [contestRows, demoRows] = await Promise.all([
      db.select().from(contests).where(eq(contests.id, params.contestId)).limit(1),
      db
        .select()
        .from(userPrivateDemographics)
        .where(eq(userPrivateDemographics.userUid, params.voterUid))
        .limit(1),
    ]);

    const contest = contestRows[0];
    const demo = demoRows[0];

    if (
      contest &&
      contest.analyticsEnabled &&
      contest.analyticsDomain &&
      contest.signalDimension &&
      demo?.analyticsConsent
    ) {
      const contestParticipants = await db
        .select()
        .from(participants)
        .where(eq(participants.contestId, params.contestId))
        .orderBy(participants.submittedAt);

      const chosenIndex = contestParticipants.findIndex((p) => p.id === params.participantId);
      const chosenParticipant = contestParticipants[chosenIndex];
      const otherParticipant = contestParticipants.find((p) => p.id !== params.participantId);

      const chosenName = String(
        (chosenParticipant?.submissionData as { name?: string } | null)?.name ||
          params.participantId
      )
        .toLowerCase()
        .replace(/\s+/g, '_')
        .slice(0, 80);

      const otherName = otherParticipant
        ? String(
            (otherParticipant.submissionData as { name?: string } | null)?.name ||
              otherParticipant.id
          )
            .toLowerCase()
            .replace(/\s+/g, '_')
            .slice(0, 80)
        : null;

      const chosenTrait =
        chosenIndex === 0
          ? contest.sideATrait || chosenName
          : chosenIndex === 1
          ? contest.sideBTrait || chosenName
          : chosenName;

      const rejectedTrait =
        chosenIndex === 0
          ? contest.sideBTrait || otherName
          : chosenIndex === 1
          ? contest.sideATrait || otherName
          : otherName;

      await db
        .insert(userPreferenceSignals)
        .values({
          userUid: params.voterUid,
          contestId: params.contestId,
          domain: contest.analyticsDomain,
          dimension: contest.signalDimension,
          chosenTrait,
          rejectedTrait,
          trustWeight: weightStr,
          recordedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [userPreferenceSignals.userUid, userPreferenceSignals.contestId],
          set: {
            chosenTrait,
            rejectedTrait,
            trustWeight: weightStr,
            recordedAt: new Date(),
          },
        });
    }

    const v = saved[0];
    return {
      id: v.id,
      contest_id: v.contestId,
      stage_id: v.stageId,
      group_id: v.groupId,
      voter_id: v.voterUid,
      participant_id: v.participantId,
      trust_weight: Number(v.trustWeight),
      created_at: v.createdAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('castVoteDb', error);
  }
}

export async function cancelVoteDb(params: {
  contestId: string;
  groupId?: string;
  voterUid: string;
}): Promise<void> {
  try {
    if (params.groupId) {
      await db
        .delete(votes)
        .where(
          and(
            eq(votes.contestId, params.contestId),
            eq(votes.groupId, params.groupId),
            eq(votes.voterUid, params.voterUid)
          )
        );
    } else {
      await db
        .delete(votes)
        .where(
          and(
            eq(votes.contestId, params.contestId),
            eq(votes.voterUid, params.voterUid)
          )
        );
    }

    await db
      .delete(userPreferenceSignals)
      .where(
        and(
          eq(userPreferenceSignals.userUid, params.voterUid),
          eq(userPreferenceSignals.contestId, params.contestId)
        )
      );
  } catch (error) {
    wrapDbError('cancelVoteDb', error);
  }
}

export async function castEternalVoteDb(params: {
  contestId: string;
  voterUid: string;
  participantId: string;
}) {
  try {
    const trust = await getUserTrustDb(params.voterUid);
    const weightStr = Math.max(1, Math.min(20, trust.score || 1)).toFixed(2);
    const now = new Date();

    const saved = await db
      .insert(eternalVotes)
      .values({
        contestId: params.contestId,
        voterUid: params.voterUid,
        participantId: params.participantId,
        trustWeight: weightStr,
        votedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [eternalVotes.voterUid, eternalVotes.contestId],
        set: {
          participantId: params.participantId,
          trustWeight: weightStr,
          updatedAt: now,
        },
      })
      .returning();

    const row = saved[0];
    return {
      id: row.id,
      contest_id: row.contestId,
      voter_id: row.voterUid,
      participant_id: row.participantId,
      trust_weight: Number(row.trustWeight),
      voted_at: row.votedAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('castEternalVoteDb', error);
  }
}

export async function listEternalVotesByUserDb(uid: string) {
  try {
    const rows = await db
      .select()
      .from(eternalVotes)
      .where(eq(eternalVotes.voterUid, uid))
      .orderBy(desc(eternalVotes.updatedAt));
    return rows.map((row) => ({
      id: row.id,
      contest_id: row.contestId,
      voter_id: row.voterUid,
      participant_id: row.participantId,
      trust_weight: Number(row.trustWeight),
      voted_at: row.votedAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listEternalVotesByUserDb', error);
  }
}
