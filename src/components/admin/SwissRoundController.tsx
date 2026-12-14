"use client";

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { apiFetch } from '@/lib/apiClient';
import type { SwissGroup, SwissStanding } from '@/utils/swissAlgorithm';

export interface SwissRoundControllerProps {
  contests: Contest[];
  actorId: string;
  actorRole: string;
  showToast: (msg: string) => void;
  onRefreshContests?: () => void;
}

interface ServerSwissState {
  contestId: string;
  swissEnabled: boolean;
  totalRounds: number;
  currentRound: number;
  roundScored: boolean;
  repeatPairsCount: number;
  standings: SwissStanding[];
  groups: Array<SwissGroup & { groupId?: string; status?: 'pending' | 'active' | 'completed' }>;
  advancers: SwissStanding[] | null;
}

export function SwissRoundController({
  contests,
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
  const [busy, setBusy] = useState(false);

  const selectedContest = useMemo(
    () => contests.find((c) => c.id === selectedContestId) || multiRoundContests[0] || null,
    [contests, multiRoundContests, selectedContestId]
  );

  const applyServerState = useCallback((state: ServerSwissState) => {
    setTotalRounds(state.totalRounds || 3);
    setCurrentRound(state.currentRound || 0);
    setRoundScored(Boolean(state.roundScored));
    setRepeatPairsCount(state.repeatPairsCount || 0);
    setStandings(Array.isArray(state.standings) ? state.standings : []);
    setGroups(Array.isArray(state.groups) ? state.groups : []);
    setAdvancers(Array.isArray(state.advancers) && state.advancers.length > 0 ? state.advancers : null);
  }, []);

  // Load live persisted Swiss state from PostgreSQL whenever selected contest changes
  useEffect(() => {
    const cid = selectedContest?.id;
    if (!cid) return;
    let active = true;
    setBusy(true);

    apiFetch<{ state: ServerSwissState }>(
      `/api/swiss?contestId=${encodeURIComponent(cid)}`
    )
      .then((res) => {
        if (!active) return;
        if (!res.error && res.data?.state) {
          applyServerState(res.data.state);
        } else {
          setCurrentRound(0);
          setStandings([]);
          setGroups([]);
          setRoundScored(false);
          setAdvancers(null);
        }
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, [selectedContest?.id, applyServerState]);

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    standings.forEach((s) => map.set(s.participantId, s.name || s.participantId));
    return map;
  }, [standings]);

  const runSwissAction = async (
    action:
      | 'generate_round_1'
      | 'score_round'
      | 'generate_next_round'
      | 'select_advancers'
      | 'reset',
    extra: Record<string, unknown> = {},
    successMessage: (state: ServerSwissState) => string
  ) => {
    if (!selectedContest) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ state: ServerSwissState }>('/api/swiss', {
        method: 'POST',
        body: {
          contestId: selectedContest.id,
          action,
          ...extra,
        },
        requireAuth: true,
      });

      if (res.error || !res.data?.state) {
        showToast(res.error || 'Swiss action failed.');
        return;
      }

      applyServerState(res.data.state);
      showToast(successMessage(res.data.state));
      onRefreshContests?.();
    } finally {
      setBusy(false);
    }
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
              disabled={busy}
              onClick={() =>
                runSwissAction('reset', {}, () => 'Swiss rounds and standings reset.')
              }
              className="self-start lg:self-auto h-10 px-3.5 rounded-xl bg-surface-2 hover:bg-line disabled:opacity-50 border border-line text-xs font-semibold text-muted hover:text-ink inline-flex items-center gap-1.5"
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
              onChange={(e) => setSelectedContestId(e.target.value)}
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
              disabled={busy || !selectedContest}
              onClick={() =>
                runSwissAction(
                  'generate_round_1',
                  { totalRounds },
                  (st) => `Round 1 generated: ${st.groups.length} groups of 4.`
                )
              }
              className="h-11 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Play size={15} />
              <span>{busy ? 'Working...' : 'Generate Round 1 (Groups of 4)'}</span>
            </button>
          ) : (
            <>
              {!roundScored && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runSwissAction(
                      'score_round',
                      {},
                      (st) => `Round ${st.currentRound} scored. Standings & Buchholz updated.`
                    )
                  }
                  className="h-11 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <CheckCircle2 size={15} />
                  <span>Close &amp; Score Round {currentRound}</span>
                </button>
              )}

              {roundScored && currentRound < totalRounds && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runSwissAction(
                      'generate_next_round',
                      {},
                      (st) =>
                        `Round ${st.currentRound} paired (${st.groups.length} groups · ${st.repeatPairsCount} repeat matchups).`
                    )
                  }
                  className="h-11 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Shuffle size={15} />
                  <span>Generate Round {currentRound + 1} Pairings</span>
                </button>
              )}

              {roundScored && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runSwissAction(
                      'select_advancers',
                      { topCut },
                      (st) =>
                        `Top ${st.advancers?.length ?? topCut} contenders selected for Playoffs.`
                    )
                  }
                  className="h-11 px-5 rounded-xl bg-surface-2 hover:bg-line disabled:opacity-50 border border-accent/50 text-accent-soft text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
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
                  const isInCut = index < topCut && !row.eliminated;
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
