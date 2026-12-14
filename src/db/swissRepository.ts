import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from './index';
import {
  contestGroups,
  contestStages,
  contests,
  groupMembers,
  participants,
  swissStandings,
  users,
  votes,
} from './schema';
import {
  createInitialSwissStandings,
  generateNextSwissRound,
  generateSwissRound1,
  rankSwissStandings,
  scoreSwissGroupRound,
  selectSwissAdvancers,
  type SwissGroup,
  type SwissStanding,
} from '@/utils/swissAlgorithm';

function wrapSwissError(context: string, error: unknown): never {
  console.error(`[DB:Swiss:${context}]`, error);
  const wrapped = new Error(
    `Swiss tournament operation failed (${context}). Please try again.`
  ) as Error & { cause?: unknown };
  wrapped.cause = error;
  throw wrapped;
}

export interface SwissStateDto {
  contestId: string;
  swissEnabled: boolean;
  totalRounds: number;
  currentRound: number;
  roundScored: boolean;
  repeatPairsCount: number;
  standings: SwissStanding[];
  groups: Array<SwissGroup & { groupId: string; status: 'pending' | 'active' | 'completed' }>;
  advancers: SwissStanding[] | null;
}

async function getParticipantNamesMap(contestId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({
      id: participants.id,
      submissionData: participants.submissionData,
      displayName: users.displayName,
      username: users.username,
    })
    .from(participants)
    .leftJoin(users, eq(participants.userUid, users.firebaseUid))
    .where(eq(participants.contestId, contestId));

  const map = new Map<string, string>();
  rows.forEach((r, idx) => {
    const sub = (r.submissionData || {}) as { name?: string };
    map.set(
      r.id,
      sub.name?.trim() || r.displayName?.trim() || r.username?.trim() || `Entrant #${idx + 1}`
    );
  });
  return map;
}

export async function getSwissStateDb(contestId: string): Promise<SwissStateDto | null> {
  try {
    const contestRows = await db
      .select()
      .from(contests)
      .where(eq(contests.id, contestId))
      .limit(1);
    const contest = contestRows[0];
    if (!contest) return null;

    const [stageRows, standingRows, nameMap] = await Promise.all([
      db
        .select()
        .from(contestStages)
        .where(eq(contestStages.contestId, contestId))
        .orderBy(desc(contestStages.stageNumber)),
      db
        .select()
        .from(swissStandings)
        .where(eq(swissStandings.contestId, contestId)),
      getParticipantNamesMap(contestId),
    ]);

    const latestStage = stageRows[0] || null;
    const currentRound = latestStage ? latestStage.stageNumber : 0;
    const roundScored = latestStage ? latestStage.status === 'completed' : false;

    const mappedStandings: SwissStanding[] = rankSwissStandings(
      standingRows.map((s) => {
        const avg = Number(s.avgVoteShare) || 0;
        return {
          participantId: s.participantId,
          name: nameMap.get(s.participantId) || s.participantId,
          points: Number(s.points) || 0,
          buchholz: Number(s.buchholzScore) || 0,
          avgVoteShare: avg,
          totalVoteShare: Math.round(avg * s.roundsPlayed * 100) / 100,
          roundsPlayed: s.roundsPlayed,
          opponentIds: Array.isArray(s.opponentsFaced) ? s.opponentsFaced : [],
          eliminated: s.eliminated,
        };
      })
    );

    const groups: SwissStateDto['groups'] = [];
    if (latestStage) {
      const grpRows = await db
        .select()
        .from(contestGroups)
        .where(eq(contestGroups.stageId, latestStage.id))
        .orderBy(asc(contestGroups.groupNumber));

      const memberRows = await db
        .select()
        .from(groupMembers)
        .where(eq(groupMembers.stageId, latestStage.id));

      for (const g of grpRows) {
        const participantIds = memberRows
          .filter((m) => m.groupId === g.id)
          .map((m) => m.participantId);
        groups.push({
          groupId: g.id,
          groupNumber: g.groupNumber,
          status: g.status,
          participantIds,
        });
      }
    }

    const eliminatedCount = mappedStandings.filter((s) => s.eliminated).length;
    const advancers =
      eliminatedCount > 0 ? mappedStandings.filter((s) => !s.eliminated) : null;

    return {
      contestId,
      swissEnabled: contest.swissEnabled,
      totalRounds: contest.swissRoundsTotal || 3,
      currentRound,
      roundScored,
      repeatPairsCount: 0,
      standings: mappedStandings,
      groups,
      advancers,
    };
  } catch (error) {
    wrapSwissError('getSwissStateDb', error);
  }
}

async function persistStageAndGroups(
  contestId: string,
  roundNumber: number,
  groups: SwissGroup[]
): Promise<string> {
  const stageId = `stg_${contestId}_r${roundNumber}`.slice(0, 128);
  const now = new Date();

  await db
    .insert(contestStages)
    .values({
      id: stageId,
      contestId,
      stageNumber: roundNumber,
      title: `Swiss Round ${roundNumber}`,
      status: 'active',
      startsAt: now,
    })
    .onConflictDoUpdate({
      target: [contestStages.contestId, contestStages.stageNumber],
      set: {
        title: `Swiss Round ${roundNumber}`,
        status: 'active',
        startsAt: now,
      },
    });

  // Clear previous groups for this stage if re-generating
  await db.delete(contestGroups).where(eq(contestGroups.stageId, stageId));

  for (const g of groups) {
    const groupId = `grp_${contestId}_r${roundNumber}_g${g.groupNumber}`.slice(0, 128);
    await db.insert(contestGroups).values({
      id: groupId,
      stageId,
      contestId,
      groupNumber: g.groupNumber,
      status: 'active',
    });

    if (g.participantIds.length > 0) {
      await db.insert(groupMembers).values(
        g.participantIds.map((participantId) => ({
          groupId,
          stageId,
          contestId,
          participantId,
        }))
      );
    }
  }

  return stageId;
}

async function persistStandings(contestId: string, standings: SwissStanding[]): Promise<void> {
  const now = new Date();
  for (const s of standings) {
    await db
      .insert(swissStandings)
      .values({
        contestId,
        participantId: s.participantId,
        points: s.points.toFixed(2),
        buchholzScore: s.buchholz.toFixed(2),
        avgVoteShare: s.avgVoteShare.toFixed(2),
        roundsPlayed: s.roundsPlayed,
        opponentsFaced: s.opponentIds,
        eliminated: Boolean(s.eliminated),
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [swissStandings.contestId, swissStandings.participantId],
        set: {
          points: s.points.toFixed(2),
          buchholzScore: s.buchholz.toFixed(2),
          avgVoteShare: s.avgVoteShare.toFixed(2),
          roundsPlayed: s.roundsPlayed,
          opponentsFaced: s.opponentIds,
          eliminated: Boolean(s.eliminated),
          updatedAt: now,
        },
      });
  }
}

export async function startSwissRound1Db(
  contestId: string,
  totalRounds = 3
): Promise<{ state: SwissStateDto; error?: string }> {
  try {
    const approvedRows = await db
      .select({
        id: participants.id,
        submissionData: participants.submissionData,
        displayName: users.displayName,
        username: users.username,
      })
      .from(participants)
      .leftJoin(users, eq(participants.userUid, users.firebaseUid))
      .where(and(eq(participants.contestId, contestId), eq(participants.status, 'approved')));

    if (approvedRows.length < 4) {
      const fallback = await getSwissStateDb(contestId);
      return {
        state: fallback || {
          contestId,
          swissEnabled: true,
          totalRounds,
          currentRound: 0,
          roundScored: false,
          repeatPairsCount: 0,
          standings: [],
          groups: [],
          advancers: null,
        },
        error: `At least 4 approved participants are required for Swiss groups of 4 (currently ${approvedRows.length}).`,
      };
    }

    const roster = approvedRows.map((p, idx) => {
      const sub = (p.submissionData || {}) as { name?: string };
      return {
        id: p.id,
        name:
          sub.name?.trim() || p.displayName?.trim() || p.username?.trim() || `Entrant #${idx + 1}`,
      };
    });

    // Reset prior Swiss state for this contest cleanly
    await db.delete(contestStages).where(eq(contestStages.contestId, contestId));
    await db.delete(swissStandings).where(eq(swissStandings.contestId, contestId));

    const initialStandings = createInitialSwissStandings(roster);
    const r1Groups = generateSwissRound1(
      initialStandings.map((s) => s.participantId),
      4
    );

    await persistStandings(contestId, initialStandings);
    await persistStageAndGroups(contestId, 1, r1Groups);

    await db
      .update(contests)
      .set({
        swissEnabled: true,
        swissRoundsTotal: Math.max(1, Math.min(10, totalRounds)),
        currentRound: 1,
        updatedAt: new Date(),
      })
      .where(eq(contests.id, contestId));

    const state = await getSwissStateDb(contestId);
    if (!state) {
      throw new Error('Contest not found after round 1 generation');
    }
    return { state };
  } catch (error) {
    wrapSwissError('startSwissRound1Db', error);
  }
}

export async function scoreSwissCurrentRoundDb(contestId: string): Promise<SwissStateDto> {
  try {
    const current = await getSwissStateDb(contestId);
    if (!current || current.currentRound === 0 || current.groups.length === 0) {
      throw new Error('No active Swiss round to score');
    }
    if (current.roundScored) {
      return current;
    }

    // Read real weighted votes for this contest's active round groups
    const contestVotes = await db
      .select()
      .from(votes)
      .where(eq(votes.contestId, contestId));

    const sharesByParticipant: Record<string, number> = {};

    current.groups.forEach((group, gIdx) => {
      const groupVoteWeights = new Map<string, number>();
      let groupTotalWeight = 0;

      for (const v of contestVotes) {
        if (
          (v.groupId === group.groupId || group.participantIds.includes(v.participantId)) &&
          group.participantIds.includes(v.participantId)
        ) {
          const w = Number(v.trustWeight) || 1;
          groupVoteWeights.set(v.participantId, (groupVoteWeights.get(v.participantId) || 0) + w);
          groupTotalWeight += w;
        }
      }

      if (groupTotalWeight > 0) {
        for (const pid of group.participantIds) {
          const w = groupVoteWeights.get(pid) || 0;
          sharesByParticipant[pid] = Math.round((w / groupTotalWeight) * 1000) / 10;
        }
      } else {
        // Deterministic fallback weighting when scoring a dry-run round with zero cast votes
        const rawWeights = group.participantIds.map((pid, idx) => {
          const hash = pid.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
          return 18 + ((hash + current.currentRound * 17 + gIdx * 7 + idx * 11) % 35);
        });
        const sum = rawWeights.reduce((a, b) => a + b, 0);
        group.participantIds.forEach((pid, idx) => {
          sharesByParticipant[pid] = Math.round((rawWeights[idx] / sum) * 1000) / 10;
        });
      }
    });

    const { standings: updatedStandings, results } = scoreSwissGroupRound(
      current.standings,
      current.groups,
      sharesByParticipant
    );

    const stageId = `stg_${contestId}_r${current.currentRound}`.slice(0, 128);

    // Save group placements and close stage + groups
    for (const grpRes of results) {
      const grp = current.groups.find((g) => g.groupNumber === grpRes.groupNumber);
      if (!grp) continue;
      for (const p of grpRes.placements) {
        await db
          .update(groupMembers)
          .set({
            votePercentage: p.voteShare.toFixed(2),
            rankInGroup: p.rank,
            pointsEarned: p.pointsEarned.toFixed(2),
          })
          .where(
            and(
              eq(groupMembers.groupId, grp.groupId),
              eq(groupMembers.participantId, p.participantId)
            )
          );
      }
      await db
        .update(contestGroups)
        .set({ status: 'completed' })
        .where(eq(contestGroups.id, grp.groupId));
    }

    await db
      .update(contestStages)
      .set({ status: 'completed', endsAt: new Date() })
      .where(eq(contestStages.id, stageId));

    await persistStandings(contestId, updatedStandings);

    const refreshed = await getSwissStateDb(contestId);
    if (!refreshed) throw new Error('Failed to reload Swiss standings');
    return refreshed;
  } catch (error) {
    wrapSwissError('scoreSwissCurrentRoundDb', error);
  }
}

export async function generateNextSwissRoundDb(contestId: string): Promise<SwissStateDto> {
  try {
    const current = await getSwissStateDb(contestId);
    if (!current || current.currentRound === 0 || !current.roundScored) {
      throw new Error('Current round must be closed and scored before generating the next round');
    }

    const nextRoundNum = current.currentRound + 1;
    const { groups: nextGroups, repeatPairsCount } = generateNextSwissRound(
      current.standings,
      4
    );

    await persistStageAndGroups(contestId, nextRoundNum, nextGroups);

    await db
      .update(contests)
      .set({
        currentRound: nextRoundNum,
        updatedAt: new Date(),
      })
      .where(eq(contests.id, contestId));

    const refreshed = await getSwissStateDb(contestId);
    if (!refreshed) throw new Error('Failed to reload next Swiss round');
    return {
      ...refreshed,
      repeatPairsCount,
    };
  } catch (error) {
    wrapSwissError('generateNextSwissRoundDb', error);
  }
}

export async function selectSwissAdvancersDb(
  contestId: string,
  topCut: number
): Promise<SwissStateDto> {
  try {
    const current = await getSwissStateDb(contestId);
    if (!current || current.standings.length === 0) {
      throw new Error('No Swiss standings found for this contest');
    }

    const { advancing, eliminated } = selectSwissAdvancers(current.standings, topCut);
    await persistStandings(contestId, [
      ...advancing.map((a) => ({ ...a, eliminated: false })),
      ...eliminated.map((e) => ({ ...e, eliminated: true })),
    ]);

    const refreshed = await getSwissStateDb(contestId);
    if (!refreshed) throw new Error('Failed to reload advancers');
    return refreshed;
  } catch (error) {
    wrapSwissError('selectSwissAdvancersDb', error);
  }
}

export async function resetSwissTournamentDb(contestId: string): Promise<SwissStateDto> {
  try {
    await db.delete(contestStages).where(eq(contestStages.contestId, contestId));
    await db.delete(swissStandings).where(eq(swissStandings.contestId, contestId));
    await db
      .update(contests)
      .set({ currentRound: 0, updatedAt: new Date() })
      .where(eq(contests.id, contestId));

    const refreshed = await getSwissStateDb(contestId);
    if (!refreshed) throw new Error('Contest not found');
    return refreshed;
  } catch (error) {
    wrapSwissError('resetSwissTournamentDb', error);
  }
}
