"use client";

import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { preloadPhoto } from '@/services/battleImagePreloader';
import { HAPTIC, haptic } from '@/perf/haptics';
import type {
  BattleCorner,
  BattleItem,
  CompetitorDetails,
  LiveBattleFeedProps,
  VoteState,
} from '@/types/battle';
import { BattleParticipantModal } from '@/components/battle/BattleParticipantModal';
import {
  BattleSlide,
  EndOfBattleFeedSlide,
  type BattleLightboxPayload,
} from '@/features/battle-feed/components/BattleSlide';

export type { BattleCorner, BattleItem, CompetitorDetails, LiveBattleFeedProps };

export function BattleFeedView({
  battles,
  battleVotes = {},
  onVote,
  onResetFilters,
  onLoadMore,
  modalOpen = false,
  activeBattleId,
  onActiveBattleChange,
}: LiveBattleFeedProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const [activeId, setActiveId] = useState<string | null>(
    activeBattleId || (battles[0]?.id ?? null)
  );
  const activeIdRef = useRef<string | null>(activeId);

  const updateActiveId = useCallback(
    (newId: string | null) => {
      if (newId && newId !== activeIdRef.current) {
        activeIdRef.current = newId;
        setActiveId(newId);
        onActiveBattleChange?.(newId);
      }
    },
    [onActiveBattleChange]
  );

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    if (activeBattleId && activeBattleId !== activeIdRef.current) {
      activeIdRef.current = activeBattleId;
      setActiveId(activeBattleId);
    }
  }, [activeBattleId]);

  const activeIndex = useMemo(() => {
    const idx = battles.findIndex((b) => b.id === activeId);
    return idx >= 0 ? idx : 0;
  }, [battles, activeId]);

  const [localVotes, setLocalVotes] = useState<Record<string, VoteState>>({});
  const voteLockRef = useRef<Set<string>>(new Set());
  const [lightboxData, setLightboxData] = useState<BattleLightboxPayload | null>(null);

  useEffect(() => {
    if (battles.length > 0 && (!activeId || !battles.some((b) => b.id === activeId))) {
      const fallbackId =
        activeBattleId && battles.some((b) => b.id === activeBattleId)
          ? activeBattleId
          : battles[0].id;
      setActiveId(fallbackId);
      activeIdRef.current = fallbackId;
    }
  }, [battles, activeId, activeBattleId]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !activeIdRef.current) return;
    const targetSection = scroller.querySelector(
      `[data-battle-id="${activeIdRef.current}"]`
    ) as HTMLElement | null;
    if (targetSection) {
      const expectedTop = targetSection.offsetTop;
      if (Math.abs(scroller.scrollTop - expectedTop) > 5) {
        scroller.scrollTop = expectedTop;
      }
    }
  }, [battles, localVotes, battleVotes]);

  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientHeight === 0) return;
    const idx = Math.round(scroller.scrollTop / scroller.clientHeight);
    if (idx >= 0 && idx < battles.length) {
      const b = battles[idx];
      if (b && b.id !== activeIdRef.current) {
        updateActiveId(b.id);
      }
    }
  }, [battles, updateActiveId]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || battles.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const bId = (entry.target as HTMLElement).dataset.battleId;
            if (bId && bId !== activeIdRef.current) {
              updateActiveId(bId);
            }
          }
        }
      },
      { root, threshold: 0.6 }
    );

    const sections = root.querySelectorAll('[data-battle-id]');
    sections.forEach((sec) => observer.observe(sec));

    return () => observer.disconnect();
  }, [battles, updateActiveId]);

  useEffect(() => {
    if (typeof window === 'undefined' || battles.length === 0) return;

    for (let i = activeIndex + 1; i <= activeIndex + 3; i++) {
      const nextBattle = battles[i];
      if (!nextBattle) break;
      if (nextBattle.red?.photo) preloadPhoto(nextBattle.red.photo).catch(() => {});
      if (nextBattle.green?.photo) preloadPhoto(nextBattle.green.photo).catch(() => {});
    }
  }, [activeIndex, battles]);

  useEffect(() => {
    if (activeIndex >= battles.length - 2 && onLoadMore) {
      onLoadMore();
    }
  }, [activeIndex, battles.length, onLoadMore]);

  const handleVote = useCallback(
    async (battle: BattleItem, corner: BattleCorner) => {
      const bId = battle.id;
      updateActiveId(bId);

      const scroller = scrollerRef.current;
      if (scroller) {
        const targetSection = scroller.querySelector(
          `[data-battle-id="${bId}"]`
        ) as HTMLElement | null;
        if (targetSection) {
          scroller.scrollTop = targetSection.offsetTop;
        }
      }

      const currentVote = localVotes[bId]?.corner || battleVotes[bId] || null;

      if (currentVote === corner) {
        haptic(HAPTIC.unvote);
        voteLockRef.current.delete(bId);

        setLocalVotes((prev) => {
          const next = { ...prev };
          delete next[bId];
          return next;
        });

        if (onVote) {
          onVote(bId, null);
        } else {
          try {
            const { cancelBattleVote } = await import('@/services/battleDataService');
            await cancelBattleVote(battle.contestId ?? battle.id);
          } catch (e) {
            console.warn('Cancel vote note:', e);
          }
        }
        return;
      }

      haptic(HAPTIC.vote);
      const baseRedVotes = Math.max(0, battle.red.votes || Math.round((battle.red.percent || 50) * 2));
      const baseGreenVotes = Math.max(
        0,
        battle.green.votes || Math.round((battle.green.percent || 50) * 2)
      );

      const optimisticTotals = {
        red: baseRedVotes + (corner === 'red' ? 1 : currentVote === 'red' ? -1 : 0),
        green: baseGreenVotes + (corner === 'green' ? 1 : currentVote === 'green' ? -1 : 0),
      };

      setLocalVotes((prev) => ({
        ...prev,
        [bId]: {
          corner,
          status: 'confirmed',
          totals: optimisticTotals,
        },
      }));

      if (onVote) {
        onVote(bId, corner);
      } else {
        try {
          const { castBattleVote } = await import('@/services/battleDataService');
          await castBattleVote(battle.contestId ?? battle.id, battle[corner].id);
        } catch (err) {
          console.warn('Vote background sync note:', err);
        }
      }
    },
    [battleVotes, localVotes, onVote, updateActiveId]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const scroller = scrollerRef.current;
      if (!scroller || modalOpen || lightboxData) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scroller.scrollBy({ top: scroller.clientHeight, behavior: 'smooth' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scroller.scrollBy({ top: -scroller.clientHeight, behavior: 'smooth' });
      } else if (e.key === '1' || e.key === 'ArrowLeft') {
        const currentBattle = battles[activeIndex];
        if (currentBattle) {
          e.preventDefault();
          handleVote(currentBattle, 'red');
        }
      } else if (e.key === '2' || e.key === 'ArrowRight') {
        const currentBattle = battles[activeIndex];
        if (currentBattle) {
          e.preventDefault();
          handleVote(currentBattle, 'green');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalOpen, lightboxData, battles, activeIndex, handleVote]);

  const handleScrollToTop = useCallback(() => {
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const scrollStep = useCallback((delta: 1 | -1) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollBy({ top: delta * scroller.clientHeight, behavior: 'smooth' });
  }, []);

  if (battles.length === 0) {
    return (
      <div className="flex-1 px-4 py-16 flex flex-col items-center justify-center text-center select-none">
        <div className="w-16 h-16 rounded-full bg-surface border border-line flex items-center justify-center text-2xl mb-4">
          ⚔️
        </div>
        <h3 className="text-base font-bold text-ink font-display mb-1.5">
          No active battles match your filters
        </h3>
        <p className="text-xs text-muted mb-6 max-w-xs">
          Try resetting filters or selecting different categories.
        </p>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="px-5 py-2.5 rounded-full bg-accent-solid hover:bg-accent-hover text-white font-bold text-xs shadow-lg shadow-black/20 transition-all active:scale-95"
          >
            Reset Filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col relative w-full h-full min-h-0 overflow-hidden">
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex-1 w-full h-full overflow-y-scroll snap-y snap-mandatory overscroll-y-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {battles.map((battle, battleIndex) => {
          const userVote = localVotes[battle.id]?.corner || battleVotes[battle.id] || null;
          const voteTotals = localVotes[battle.id]?.totals;

          return (
            <section
              key={battle.id}
              data-battle-id={battle.id}
              className="h-full w-full snap-start snap-always relative overflow-hidden shrink-0 [content-visibility:auto] [contain-intrinsic-size:auto_100dvh]"
            >
              <BattleSlide
                battle={battle}
                battleIndex={battleIndex}
                isActive={battle.id === activeId}
                userVote={userVote}
                voteTotals={voteTotals}
                onVote={(corner) => handleVote(battle, corner)}
                onStep={scrollStep}
                onOpenLightbox={(data) => setLightboxData(data)}
              />
            </section>
          );
        })}

        <section className="h-full w-full snap-start snap-always relative overflow-hidden shrink-0 [content-visibility:auto] [contain-intrinsic-size:auto_100dvh]">
          <EndOfBattleFeedSlide
            onScrollToTop={handleScrollToTop}
            onResetFilters={onResetFilters}
          />
        </section>
      </div>

      {lightboxData && (
        <BattleParticipantModal {...lightboxData} onClose={() => setLightboxData(null)} />
      )}
    </div>
  );
}

export default BattleFeedView;
