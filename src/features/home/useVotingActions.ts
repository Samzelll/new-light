"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Group } from '@/services/types';
import type { BattleItem } from '@/types/battle';
import type { MainTab } from '@/components/layout/AppHeader';
import {
  castVote as castBattleVote,
  cancelBattleVote,
} from '@/services/battleDataService';
import {
  castVote as castContestVote,
  cancelVote as cancelContestVote,
} from '@/services/voteService';
import {
  recordPreferenceSignalForVote,
  removePreferenceSignalForVote,
} from '@/services/analyticsService';
import { savePendingVote, consumePendingVote } from '@/lib/pendingVote';

interface UseVotingActionsOptions {
  isAuthenticated: boolean;
  userId?: string | null;
  mainTab: MainTab;
  feedGroups: Group[];
  allBattles: BattleItem[];
  groupVotes: Record<string, string>;
  setGroupVotes: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  battleVotes: Record<string, 'red' | 'green'>;
  setBattleVotes: React.Dispatch<React.SetStateAction<Record<string, 'red' | 'green'>>>;
  setActiveGroupId: (id: string | null) => void;
  setActiveBattleId: (id: string | null) => void;
  loadFeedData: () => Promise<void>;
  loadBattlesData: (isInitial?: boolean) => Promise<void>;
}

export function useVotingActions({
  isAuthenticated,
  userId,
  mainTab,
  feedGroups,
  allBattles,
  groupVotes,
  setGroupVotes,
  battleVotes,
  setBattleVotes,
  setActiveGroupId,
  setActiveBattleId,
  loadFeedData,
  loadBattlesData,
}: UseVotingActionsOptions) {
  const router = useRouter();
  const [voteToast, setVoteToast] = useState<string | null>(null);
  const voteTimersRef = useRef<Map<string, number>>(new Map());

  const showVoteToast = useCallback((msg: string) => {
    setVoteToast(msg);
    window.setTimeout(() => {
      setVoteToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  useEffect(() => {
    const timers = voteTimersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (mainTab === 'feed') loadFeedData();
    if (mainTab === 'battles') loadBattlesData(false);

    const pending = consumePendingVote();
    if (!pending) return;

    (async () => {
      if (pending.battleId && pending.corner) {
        setBattleVotes((prev) => ({ ...prev, [pending.battleId!]: pending.corner! }));
        const res = await castBattleVote(pending.contestId, pending.participantId);
        if (res.success) {
          showVoteToast(
            pending.label
              ? `Your vote for ${pending.label} was counted.`
              : 'Your vote was counted.'
          );
          if (mainTab === 'battles') loadBattlesData(false);
        }
      } else {
        setGroupVotes((prev) => ({ ...prev, [pending.groupId]: pending.participantId }));
        const { error } = await castContestVote({
          contestId: pending.contestId,
          stageId: pending.stageId,
          groupId: pending.groupId,
          participantId: pending.participantId,
          trustWeight: 1,
        });
        if (!error) {
          showVoteToast(
            pending.label
              ? `Your vote for ${pending.label} was counted.`
              : 'Your vote was counted.'
          );
          if (mainTab === 'feed') loadFeedData();
        }
      }
    })();
  }, [
    isAuthenticated,
    mainTab,
    loadFeedData,
    loadBattlesData,
    setBattleVotes,
    setGroupVotes,
    showVoteToast,
  ]);

  const handleVoteInGroup = useCallback(
    async (groupId: string, participantId: string | null) => {
      setActiveGroupId(groupId);
      const targetGroup = feedGroups.find((g) => g.id === groupId);
      const contestId = targetGroup?.contestId || groupId;
      const stageId = targetGroup
        ? `${targetGroup.contestId}-r${targetGroup.roundNumber}`
        : contestId;

      if (!isAuthenticated) {
        if (!participantId) return;
        const memberLabel = targetGroup?.members.find(
          (m) => m.participantId === participantId
        )?.title;
        const returnPath =
          typeof window !== 'undefined'
            ? window.location.pathname + window.location.search
            : '/?tab=feed';
        savePendingVote({
          contestId,
          stageId,
          groupId,
          participantId,
          label: memberLabel,
          returnPath,
        });
        router.push(`/auth?next=${encodeURIComponent(returnPath)}`);
        return;
      }

      const previousPick = groupVotes[groupId];

      if (!participantId) {
        setGroupVotes((prev) => {
          const next = { ...prev };
          delete next[groupId];
          return next;
        });
      } else {
        setGroupVotes((prev) => ({ ...prev, [groupId]: participantId }));
      }

      const timerKey = `group:${groupId}`;
      const existingTimer = voteTimersRef.current.get(timerKey);
      if (existingTimer) window.clearTimeout(existingTimer);

      const timerId = window.setTimeout(async () => {
        voteTimersRef.current.delete(timerKey);
        try {
          if (!participantId) {
            const { error } = await cancelContestVote({ contestId, groupId });
            if (error) throw new Error(error);
          } else {
            const { error } = await castContestVote({
              contestId,
              stageId,
              groupId,
              participantId,
              trustWeight: 1,
            });
            if (error) throw new Error(error);
          }
        } catch (e) {
          console.warn('Group vote sync failed, reverting:', e);
          setGroupVotes((prev) => {
            const next = { ...prev };
            if (previousPick) next[groupId] = previousPick;
            else delete next[groupId];
            return next;
          });
          showVoteToast('Could not save your vote. Please try again.');
        }
      }, 450);

      voteTimersRef.current.set(timerKey, timerId);
    },
    [
      feedGroups,
      groupVotes,
      isAuthenticated,
      router,
      setActiveGroupId,
      setGroupVotes,
      showVoteToast,
    ]
  );

  const handleBattleVote = useCallback(
    (battleId: string, corner: 'red' | 'green' | null) => {
      setActiveBattleId(battleId);
      const targetBattle = allBattles.find((b) => b.id === battleId);

      if (!isAuthenticated) {
        if (!corner || !targetBattle?.contestId) return;
        const chosenParticipantId =
          corner === 'red' ? targetBattle.red.id : targetBattle.green.id;
        const chosenLabel = corner === 'red' ? targetBattle.red.name : targetBattle.green.name;
        const returnPath =
          typeof window !== 'undefined'
            ? window.location.pathname + window.location.search
            : '/?tab=battles';
        savePendingVote({
          contestId: targetBattle.contestId,
          stageId: targetBattle.contestId,
          groupId: targetBattle.contestId,
          participantId: chosenParticipantId,
          label: chosenLabel,
          corner,
          battleId,
          returnPath,
        });
        router.push(`/auth?next=${encodeURIComponent(returnPath)}`);
        return;
      }

      const previousCorner = battleVotes[battleId];

      if (!corner) {
        setBattleVotes((prev) => {
          const next = { ...prev };
          delete next[battleId];
          return next;
        });
      } else {
        setBattleVotes((prev) => ({
          ...prev,
          [battleId]: corner,
        }));
      }

      if (!targetBattle?.contestId) return;
      const contestId = targetBattle.contestId;
      const timerKey = `battle:${battleId}`;
      const existingTimer = voteTimersRef.current.get(timerKey);
      if (existingTimer) window.clearTimeout(existingTimer);

      const timerId = window.setTimeout(async () => {
        voteTimersRef.current.delete(timerKey);
        try {
          if (!corner) {
            const res = await cancelBattleVote(contestId);
            if (!res.success) throw new Error(res.error || 'Cancel failed');
            if (userId) {
              removePreferenceSignalForVote(userId, contestId);
            }
          } else {
            const chosenParticipantId =
              corner === 'red' ? targetBattle.red.id : targetBattle.green.id;
            const res = await castBattleVote(contestId, chosenParticipantId);
            if (!res.success) throw new Error(res.error || 'Vote failed');
            if (userId) {
              recordPreferenceSignalForVote({
                userId,
                contestId,
                contestTitle: targetBattle.title,
                chosenSide: corner === 'red' ? 'a' : 'b',
                chosenLabel:
                  corner === 'red' ? targetBattle.red.name : targetBattle.green.name,
                rejectedLabel:
                  corner === 'red' ? targetBattle.green.name : targetBattle.red.name,
                trustWeight: 1,
              });
            }
          }
        } catch (e) {
          console.warn('Battle vote sync failed, reverting:', e);
          setBattleVotes((prev) => {
            const next = { ...prev };
            if (previousCorner) next[battleId] = previousCorner;
            else delete next[battleId];
            return next;
          });
          showVoteToast('Could not save your vote. Please try again.');
        }
      }, 450);

      voteTimersRef.current.set(timerKey, timerId);
    },
    [
      allBattles,
      battleVotes,
      isAuthenticated,
      router,
      setActiveBattleId,
      setBattleVotes,
      showVoteToast,
      userId,
    ]
  );

  return {
    voteToast,
    handleVoteInGroup,
    handleBattleVote,
  };
}
