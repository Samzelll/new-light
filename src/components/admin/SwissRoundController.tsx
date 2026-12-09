"use client";

import React, { useMemo, useState } from 'react';
import {
  Shuffle,
  Play,
  Trophy,
  RotateCcw,
  CheckCircle2,
  Users,
  Award,
} from 'lucide-react';
import type { Contest } from '@/services/contestService';
import { updateContest } from '@/services/contestService';
import { getParticipants } from '@/services/participantService';
import { logAdminAction } from '@/services/analyticsService';
import {
  createInitialSwissStandings,
  generateNextSwissRound,
  generateSwissRound1,
  scoreSwissGroupRound,
  selectSwissAdvancers,
  type SwissGroup,
  type SwissStanding,
} from '@/utils/swissAlgorithm';

export interface SwissRoundControllerProps {
  contests: Contest[];
  actorId: string;
  actorRole: string;
  showToast: (msg: string) => void;
  onRefreshContests?: () => void;
}

const DEMO_ROSTER = [
  { id: 'sw-01', name: 'Aurora Architecture' },
  { id: 'sw-02', name: 'Quiet Courtyard' },
  { id: 'sw-03', name: 'Glass Pavilion' },
  { id: 'sw-04', name: 'Monolith Concrete' },
  { id: 'sw-05', name: 'Warm Timber Loft' },
  { id: 'sw-06', name: 'Dusk Bridge Line' },
  { id: 'sw-07', name: 'Nordic Atrium' },
  { id: 'sw-08', name: 'Solar Facade' },
  { id: 'sw-09', name: 'Desert Terracotta' },
  { id: 'sw-10', name: 'Harbor Crane' },
  { id: 'sw-11', name: 'Spiral Staircase' },
  { id: 'sw-12', name: 'Minimalist Chapel' },
];

export function SwissRoundController({
  contests,
  actorId,
  actorRole,
  showToast,
  onRefreshContests,
}: SwissRoundControllerProps) {
  const multiRoundContests = useMemo(
    () => contests.filter((c) => c.type === 'standard' || c.swiss_enabled),
    [contests]
  );

  const [selectedContestId, setSelectedContestId] = useState<string>(
    () => multiRoundContests[0]?.id || contests[0]?.id || ''
  );
  const [totalRounds, setTotalRounds] = useState<number>(3);
  const [currentRound, setCurrentRound] = useState<number>(0);
  const [standings, setStandings] = useState<SwissStanding[]>([]);
  const [groups, setGroups] = useState<SwissGroup[]>([]);
  const [repeatPairsCount, setRepeatPairsCount] = useState<number>(0);
  const [roundScored, setRoundScored] = useState<boolean>(false);
  const [advancers, setAdvancers] = useState<SwissStanding[] | null>(null);
  const [topCut, setTopCut] = useState<number>(4);
  const [loadingRoster, setLoadingRoster] = useState(false);

  const selectedContest = useMemo(
    () => contests.find((c) => c.id === selectedContestId) || multiRoundContests[0] || null,
    [contests, multiRoundContests, selectedContestId]
  );

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    standings.forEach((s) => map.set(s.participantId, s.name || s.participantId));
    return map;
  }, [standings]);

  const handleStartRound1 = async () => {
    if (!selectedContest) return;
    setLoadingRoster(true);
    try {
      const { data: realParticipants } = await getParticipants(selectedContest.id, 'approved');
      const roster =
        realParticipants && realParticipants.length >= 4
          ? realParticipants.map((p, idx) => ({
              id: p.id,
              name:
                p.submission_data?.name ||
                p.profiles?.display_name ||
                p.profiles?.username ||
                `Entrant #${idx + 1}`,
            }))
          : DEMO_ROSTER;

      const initialStandings = createInitialSwissStandings(roster);
      const r1Groups = generateSwissRound1(
        initialStandings.map((s) => s.participantId),
        4
      );

      setStandings(initialStandings);
      setGroups(r1Groups);
      setCurrentRound(1);
      setRepeatPairsCount(0);
      setRoundScored(false);
      setAdvancers(null);

      await updateContest(selectedContest.id, {
        swiss_enabled: true,
        swiss_rounds_total: totalRounds,
        current_round: 1,
      });

      logAdminAction({
        actor_id: actorId,
        actor_role: actorRole,
        action: 'swiss_generate_round_1',
        target_type: 'swiss_round',
        target_id: selectedContest.id,
        details: {
          contestTitle: selectedContest.title,
          entrants: roster.length,
          groupsCount: r1Groups.length,
          groupSize: 4,
        },
      });

      showToast(`Round 1 generated: ${r1Groups.length} groups of 4.`);
      onRefreshContests?.();
    } finally {
      setLoadingRoster(false);
    }
  };

  const handleScoreCurrentRound = () => {
    if (groups.length === 0 || standings.length === 0) return;

    // Generate normalized weighted vote shares per 4-player group (100% per group)
    const shares: Record<string, number> = {};
    groups.forEach((group, gIdx) => {
      const rawWeights = group.participantIds.map((pid, idx) => {
        const hash = pid.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        return 18 + ((hash + currentRound * 17 + gIdx * 7 + idx * 11) % 35);
      });
      const sum = rawWeights.reduce((a, b) => a + b, 0);
      group.participantIds.forEach((pid, idx) => {
        shares[pid] = Math.round((rawWeights[idx] / sum) * 1000) / 10;
      });
    });

    const { standings: updatedStandings } = scoreSwissGroupRound(standings, groups, shares);
    setStandings(updatedStandings);
    setRoundScored(true);

    if (selectedContest) {
      logAdminAction({
        actor_id: actorId,
        actor_role: actorRole,
        action: `swiss_score_round_${currentRound}`,
        target_type: 'swiss_round',
        target_id: selectedContest.id,
        details: {
          round: currentRound,
          leader: updatedStandings[0]?.name || updatedStandings[0]?.participantId,
        },
      });
    }

    showToast(`Round ${currentRound} scored. Standings & Buchholz updated.`);
  };

  const handleGenerateNextRound = async () => {
    if (!selectedContest || !roundScored) return;
    const nextRoundNum = currentRound + 1;
    const { groups: nextGroups, repeatPairsCount: repeats } = generateNextSwissRound(
      standings,
      4
    );

    setGroups(nextGroups);
    setCurrentRound(nextRoundNum);
    setRepeatPairsCount(repeats);
    setRoundScored(false);

    await updateContest(selectedContest.id, {
      current_round: nextRoundNum,
    });

    logAdminAction({
      actor_id: actorId,
      actor_role: actorRole,
      action: `swiss_pair_round_${nextRoundNum}`,
      target_type: 'swiss_round',
      target_id: selectedContest.id,
      details: {
        round: nextRoundNum,
        groupsCount: nextGroups.length,
        repeatPairsCount: repeats,
      },
    });

    showToast(
      `Round ${nextRoundNum} paired (${nextGroups.length} groups · ${repeats} repeat matchups).`
    );
    onRefreshContests?.();
  };

  const handleFinalizeAdvancers = () => {
    if (standings.length === 0) return;
    const { advancing } = selectSwissAdvancers(standings, topCut);
    setAdvancers(advancing);

    if (selectedContest) {
      logAdminAction({
        actor_id: actorId,
        actor_role: actorRole,
        action: 'swiss_select_advancers',
        target_type: 'swiss_round',
        target_id: selectedContest.id,
        details: {
          topCut,
          advancingIds: advancing.map((a) => a.participantId),
        },
      });
    }

    showToast(`Top ${advancing.length} contenders selected for Playoffs.`);
  };

  const handleReset = () => {
    setCurrentRound(0);
    setStandings([]);
    setGroups([]);
    setRepeatPairsCount(0);
    setRoundScored(false);
    setAdvancers(null);
  };

  return (
    <div className="space-y-5">
      {/* Configuration & Control Bar */}
      <div className="rounded-2xl bg-surface border border-line p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
              <Shuffle size={18} className="text-accent" />
              <span>Swiss Group Tournament Controller (Groups of 4)</span>
            </h2>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Multi-round pairing engine exclusively for Standard contests: 1st = 3 pts, 2nd = 2 pts,
              3rd = 1 pt, 4th = 0 pts, with Buchholz tie-breakers and rematch minimization.
            </p>
          </div>
          {currentRound > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="self-start lg:self-auto h-10 px-3.5 rounded-xl bg-surface-2 hover:bg-line border border-line text-xs font-semibold text-muted hover:text-ink inline-flex items-center gap-1.5"
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div>
            <label
              htmlFor="swiss-contest-select"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Multi-Round Contest
            </label>
            <select
              id="swiss-contest-select"
              value={selectedContest?.id || ''}
              onChange={(e) => {
                setSelectedContestId(e.target.value);
                handleReset();
              }}
              className="w-full h-11 px-3.5 rounded-xl bg-bg border border-line text-sm text-ink focus:outline-none focus:border-accent"
            >
              {(multiRoundContests.length > 0 ? multiRoundContests : contests).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="swiss-rounds-select"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Total Swiss Rounds
            </label>
            <select
              id="swiss-rounds-select"
              value={totalRounds}
              onChange={(e) => setTotalRounds(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl bg-bg border border-line text-sm text-ink focus:outline-none focus:border-accent"
            >
              {[3, 4, 5, 6].map((r) => (
                <option key={r} value={r}>
                  {r} Swiss Rounds
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="swiss-cut-select"
              className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5"
            >
              Playoff Cutline
            </label>
            <select
              id="swiss-cut-select"
              value={topCut}
              onChange={(e) => setTopCut(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl bg-bg border border-line text-sm text-ink focus:outline-none focus:border-accent"
            >
              <option value={4}>Top 4 Finalists</option>
              <option value={8}>Top 8 Quarterfinals</option>
            </select>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {currentRound === 0 ? (
            <button
              type="button"
              disabled={loadingRoster || !selectedContest}
              onClick={handleStartRound1}
              className="h-11 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Play size={15} />
              <span>{loadingRoster ? 'Preparing Roster...' : 'Generate Round 1 (Groups of 4)'}</span>
            </button>
          ) : (
            <>
              {!roundScored && (
                <button
                  type="button"
                  onClick={handleScoreCurrentRound}
                  className="h-11 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <CheckCircle2 size={15} />
                  <span>Close &amp; Score Round {currentRound}</span>
                </button>
              )}

              {roundScored && currentRound < totalRounds && (
                <button
                  type="button"
                  onClick={handleGenerateNextRound}
                  className="h-11 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Shuffle size={15} />
                  <span>Generate Round {currentRound + 1} Pairings</span>
                </button>
              )}

              {roundScored && (
                <button
                  type="button"
                  onClick={handleFinalizeAdvancers}
                  className="h-11 px-5 rounded-xl bg-surface-2 hover:bg-line border border-accent/50 text-accent-soft text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Trophy size={15} />
                  <span>Select Top {topCut} Advancers</span>
                </button>
              )}
            </>
          )}

          {currentRound > 0 && (
            <span className="text-xs text-muted ml-auto">
              Round <strong className="text-ink">{currentRound}</strong> of {totalRounds}
              {currentRound > 1 && (
                <>
                  {' · '}
                  <strong className="text-accent-soft">{repeatPairsCount}</strong> repeat pairs
                </>
              )}
            </span>
          )}
        </div>
      </div>

      {/* Advancers Cutline Banner */}
      {advancers && advancers.length > 0 && (
        <div className="rounded-2xl bg-accent/10 border border-accent/40 p-5 space-y-3">
          <div className="flex items-center gap-2 text-accent-soft text-sm font-bold">
            <Award size={17} />
            <span>Advancing to Playoffs (Top {advancers.length})</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {advancers.map((a, idx) => (
              <div
                key={a.participantId}
                className="rounded-xl bg-surface border border-line p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-bold text-accent">#{idx + 1}</span>
                  <p className="text-sm font-semibold text-ink truncate">
                    {a.name || a.participantId}
                  </p>
                </div>
                <span className="text-xs font-bold text-ink tabular-nums shrink-0">
                  {a.points} pts
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Round 4-Player Groups */}
      {groups.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-ink flex items-center gap-2">
              <Users size={16} className="text-accent" />
              <span>Round {currentRound} Groups (4 per Group)</span>
            </h3>
            <span className="text-xs text-muted">
              {roundScored ? 'Scored' : 'Awaiting voting close'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {groups.map((g) => (
              <div
                key={g.groupNumber}
                className="rounded-2xl bg-surface border border-line p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between border-b border-line pb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-accent">
                    Group {g.groupNumber}
                  </span>
                  <span className="text-[11px] text-muted">{g.participantIds.length} entries</span>
                </div>
                <ul className="space-y-1.5">
                  {g.participantIds.map((pid) => {
                    const st = standings.find((s) => s.participantId === pid);
                    return (
                      <li
                        key={pid}
                        className="flex items-center justify-between gap-2 text-xs py-1 px-2.5 rounded-lg bg-surface-2"
                      >
                        <span className="font-medium text-ink truncate">
                          {nameById.get(pid) || pid}
                        </span>
                        <span className="text-muted tabular-nums shrink-0">
                          {st ? `${st.points} pts` : '0 pts'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Swiss Standings Table */}
      {standings.length > 0 && (
        <div className="rounded-2xl bg-surface border border-line overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-ink">
              Live Swiss Standings &amp; Buchholz Tie-Breakers
            </h3>
            <span className="text-xs text-muted">{standings.length} entrants</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                  <th className="py-3 px-4 font-semibold">Rank</th>
                  <th className="py-3 px-4 font-semibold">Participant</th>
                  <th className="py-3 px-4 font-semibold text-right">Points</th>
                  <th className="py-3 px-4 font-semibold text-right">Buchholz</th>
                  <th className="py-3 px-4 font-semibold text-right">Avg Share</th>
                  <th className="py-3 px-4 font-semibold text-right">Rounds</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {standings.map((row, index) => {
                  const isInCut = index < topCut;
                  return (
                    <tr
                      key={row.participantId}
                      className={isInCut ? 'bg-accent/5' : ''}
                    >
                      <td className="py-2.5 px-4 font-bold tabular-nums text-ink">
                        #{index + 1}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-ink">
                        <span className="truncate block max-w-[200px] sm:max-w-none">
                          {row.name || row.participantId}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold tabular-nums text-accent-soft">
                        {row.points.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-muted">
                        {row.buchholz.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-muted">
                        {row.avgVoteShare.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-muted">
                        {row.roundsPlayed}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default SwissRoundController;
