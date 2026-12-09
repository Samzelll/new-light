/**
 * 4-Player Swiss Group Tournament Engine for Multi-Round Contests.
 * Pure TypeScript — zero I/O, deterministic tie-breakers, ready for server/cron execution.
 *
 * Scoring formula per group of size n (typically n = 4):
 *   points = round(3 * (n - rank) / (n - 1), 2)
 *   For n = 4: 1st = 3 pts, 2nd = 2 pts, 3rd = 1 pt, 4th = 0 pts.
 *
 * Ranking order:
 *   1. Total points DESC
 *   2. Buchholz tie-breaker DESC (sum of total points of all previous opponents faced)
 *   3. Average weighted vote share (%) DESC
 *   4. Participant ID ASC (deterministic stability)
 */

export interface SwissStanding {
  participantId: string;
  name?: string;
  points: number;
  buchholz: number;
  avgVoteShare: number;
  totalVoteShare: number;
  roundsPlayed: number;
  opponentIds: string[];
  eliminated?: boolean;
}

export interface SwissGroup {
  groupNumber: number;
  participantIds: string[];
}

export interface SwissGroupResult {
  groupNumber: number;
  placements: Array<{
    participantId: string;
    rank: number;
    voteShare: number;
    pointsEarned: number;
  }>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Splits an ordered list of participants into balanced groups of targetSize (default 4).
 * Remainder rules:
 * - remainder >= 3: creates a valid 3-player group
 * - remainder 1 or 2: distributes extras across the final groups (groups of 5) so no 1–2 person group exists
 */
export function partitionIntoBalancedGroups(
  orderedParticipantIds: string[],
  targetSize: number = 4
): SwissGroup[] {
  const safeSize = Math.max(3, Math.min(6, targetSize));
  const total = orderedParticipantIds.length;
  if (total === 0) return [];
  if (total <= safeSize) {
    return [{ groupNumber: 1, participantIds: [...orderedParticipantIds] }];
  }

  const fullCount = Math.floor(total / safeSize);
  const remainder = total % safeSize;
  const buckets: string[][] = [];

  for (let i = 0; i < fullCount; i++) {
    buckets.push(orderedParticipantIds.slice(i * safeSize, (i + 1) * safeSize));
  }

  if (remainder > 0) {
    const leftover = orderedParticipantIds.slice(fullCount * safeSize);
    if (remainder >= 3) {
      buckets.push(leftover);
    } else {
      for (let i = 0; i < leftover.length; i++) {
        const targetBucket = buckets.length - 1 - (i % buckets.length);
        buckets[targetBucket].push(leftover[i]);
      }
    }
  }

  return buckets.map((participantIds, idx) => ({
    groupNumber: idx + 1,
    participantIds,
  }));
}

/**
 * Creates initial Swiss standings for Round 0.
 */
export function createInitialSwissStandings(
  participants: Array<{ id: string; name?: string }>
): SwissStanding[] {
  return participants.map((p) => ({
    participantId: p.id,
    name: p.name,
    points: 0,
    buchholz: 0,
    avgVoteShare: 0,
    totalVoteShare: 0,
    roundsPlayed: 0,
    opponentIds: [],
    eliminated: false,
  }));
}

/**
 * Generates Round 1 balanced groups of 4 using deterministic seeded shuffle (or Fisher-Yates).
 */
export function generateSwissRound1(
  participantIds: string[],
  groupSize: number = 4,
  seed?: number
): SwissGroup[] {
  const arr = [...participantIds];
  let rngState = typeof seed === 'number' ? seed : Date.now();
  const nextRand = () => {
    rngState = (rngState * 1664525 + 1013904223) % 4294967296;
    return rngState / 4294967296;
  };

  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  return partitionIntoBalancedGroups(arr, groupSize);
}

/**
 * Computes Buchholz tie-breaker scores for every participant.
 * Buchholz = sum of current total points of all distinct opponents faced in prior rounds.
 */
export function computeBuchholzScores(standings: SwissStanding[]): SwissStanding[] {
  const pointsMap = new Map<string, number>();
  standings.forEach((s) => pointsMap.set(s.participantId, s.points));

  return standings.map((s) => {
    const uniqueOpponents = Array.from(new Set(s.opponentIds));
    const buchholz = round2(
      uniqueOpponents.reduce((sum, oppId) => sum + (pointsMap.get(oppId) ?? 0), 0)
    );
    return {
      ...s,
      buchholz,
    };
  });
}

/**
 * Ranks standings deterministically by:
 *   1) points DESC
 *   2) buchholz DESC
 *   3) avgVoteShare DESC
 *   4) participantId ASC
 */
export function rankSwissStandings(standings: SwissStanding[]): SwissStanding[] {
  const withBuchholz = computeBuchholzScores(standings);
  return [...withBuchholz].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.buchholz !== a.buchholz) return b.buchholz - a.buchholz;
    if (b.avgVoteShare !== a.avgVoteShare) return b.avgVoteShare - a.avgVoteShare;
    return a.participantId.localeCompare(b.participantId);
  });
}

/**
 * Scores a completed Swiss round, awards group-rank points, records opponent history,
 * and recalculates Buchholz tie-breakers.
 */
export function scoreSwissGroupRound(
  standings: SwissStanding[],
  groups: SwissGroup[],
  voteSharesByParticipant: Record<string, number>
): { standings: SwissStanding[]; results: SwissGroupResult[] } {
  const map = new Map<string, SwissStanding>();
  standings.forEach((s) =>
    map.set(s.participantId, {
      ...s,
      opponentIds: [...s.opponentIds],
    })
  );

  const results: SwissGroupResult[] = [];

  for (const group of groups) {
    const n = group.participantIds.length;
    if (n === 0) continue;

    const sortedMembers = [...group.participantIds].sort((a, b) => {
      const shareDiff =
        (voteSharesByParticipant[b] ?? 0) - (voteSharesByParticipant[a] ?? 0);
      if (Math.abs(shareDiff) > 0.0001) return shareDiff;
      // Tie-break inside group by prior standings points
      const ptsDiff = (map.get(b)?.points ?? 0) - (map.get(a)?.points ?? 0);
      if (ptsDiff !== 0) return ptsDiff;
      return a.localeCompare(b);
    });

    const placements: SwissGroupResult['placements'] = [];

    sortedMembers.forEach((participantId, idx) => {
      const rank = idx + 1;
      const voteShare = round2(voteSharesByParticipant[participantId] ?? 0);
      const pointsEarned = n <= 1 ? 3 : round2((3 * (n - rank)) / (n - 1));

      placements.push({
        participantId,
        rank,
        voteShare,
        pointsEarned,
      });

      const current = map.get(participantId) ?? {
        participantId,
        points: 0,
        buchholz: 0,
        avgVoteShare: 0,
        totalVoteShare: 0,
        roundsPlayed: 0,
        opponentIds: [],
        eliminated: false,
      };

      const nextRounds = current.roundsPlayed + 1;
      const nextTotalShare = round2(current.totalVoteShare + voteShare);
      const newOpponents = group.participantIds.filter((id) => id !== participantId);

      map.set(participantId, {
        ...current,
        points: round2(current.points + pointsEarned),
        roundsPlayed: nextRounds,
        totalVoteShare: nextTotalShare,
        avgVoteShare: round2(nextTotalShare / nextRounds),
        opponentIds: [...current.opponentIds, ...newOpponents],
      });
    });

    results.push({
      groupNumber: group.groupNumber,
      placements,
    });
  }

  return {
    standings: rankSwissStandings(Array.from(map.values())),
    results,
  };
}

function countRepeatMatchups(
  groupIds: string[],
  historyMap: Map<string, Map<string, number>>
): number {
  let repeats = 0;
  for (let i = 0; i < groupIds.length; i++) {
    const oppCounts = historyMap.get(groupIds[i]);
    if (!oppCounts) continue;
    for (let j = i + 1; j < groupIds.length; j++) {
      repeats += oppCounts.get(groupIds[j]) ?? 0;
    }
  }
  return repeats;
}

/**
 * Generates the next Swiss round of 4-player groups:
 * 1. Sorts active (non-eliminated) participants by (Points, Buchholz, Avg Vote Share).
 * 2. Partitions adjacent cohorts into balanced groups of 4.
 * 3. Runs bounded adjacent-group swap optimization to minimize repeat opponents while
 *    preserving Swiss points proximity.
 */
export function generateNextSwissRound(
  standings: SwissStanding[],
  groupSize: number = 4
): { groups: SwissGroup[]; repeatPairsCount: number } {
  const active = rankSwissStandings(standings.filter((s) => !s.eliminated));
  const groups = partitionIntoBalancedGroups(
    active.map((s) => s.participantId),
    groupSize
  );

  // Build opponent frequency matrix
  const historyMap = new Map<string, Map<string, number>>();
  const pointsMap = new Map<string, number>();

  for (const s of active) {
    pointsMap.set(s.participantId, s.points);
    const counts = new Map<string, number>();
    for (const opp of s.opponentIds) {
      counts.set(opp, (counts.get(opp) ?? 0) + 1);
    }
    historyMap.set(s.participantId, counts);
  }

  // Local adjacent-group swap pass to reduce rematches without breaking score brackets
  const MAX_PASSES = 3;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let improved = false;

    for (let g = 0; g < groups.length - 1; g++) {
      const groupA = groups[g].participantIds;
      const groupB = groups[g + 1].participantIds;

      const currentRepeats =
        countRepeatMatchups(groupA, historyMap) +
        countRepeatMatchups(groupB, historyMap);

      if (currentRepeats === 0) continue;

      for (let i = 0; i < groupA.length; i++) {
        for (let j = 0; j < groupB.length; j++) {
          // Only allow swaps between contenders within 2 points of each other
          const ptsDiff = Math.abs(
            (pointsMap.get(groupA[i]) ?? 0) - (pointsMap.get(groupB[j]) ?? 0)
          );
          if (ptsDiff > 2) continue;

          // Trial swap
          const tmp = groupA[i];
          groupA[i] = groupB[j];
          groupB[j] = tmp;

          const nextRepeats =
            countRepeatMatchups(groupA, historyMap) +
            countRepeatMatchups(groupB, historyMap);

          if (nextRepeats < currentRepeats) {
            improved = true;
            break;
          } else {
            // Revert swap
            groupB[j] = groupA[i];
            groupA[i] = tmp;
          }
        }
        if (improved) break;
      }
    }

    if (!improved) break;
  }

  const repeatPairsCount = groups.reduce(
    (sum, g) => sum + countRepeatMatchups(g.participantIds, historyMap),
    0
  );

  return { groups, repeatPairsCount };
}

/**
 * Selects top-K advancing contenders for playoffs/finals after Swiss rounds conclude.
 */
export function selectSwissAdvancers(
  standings: SwissStanding[],
  topCount: number
): { advancing: SwissStanding[]; eliminated: SwissStanding[] } {
  const ranked = rankSwissStandings(standings.filter((s) => !s.eliminated));
  const safeTop = Math.max(1, Math.min(topCount, ranked.length));
  return {
    advancing: ranked.slice(0, safeTop),
    eliminated: ranked.slice(safeTop).map((s) => ({ ...s, eliminated: true })),
  };
}
