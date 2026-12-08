"use client";

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { motion, AnimatePresence, PanInfo } from 'motion/react';
import { ChevronRight, ChevronUp, ChevronDown, Sparkles } from 'lucide-react';
import { DescriptionSheet } from '../feed/DescriptionSheet';
import { BattleParticipantModal, BattleParticipantModalProps } from '@/components/battle/BattleParticipantModal';
import { PinchZoomImage } from '../common/PinchZoomImage';
import { preloadBattleImages } from '@/services/recommendationService';
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { useUiPreferences } from '@/hooks/useUiPreferences';

import type {
  BattleCorner,
  BattleItem,
  CompetitorDetails,
} from '@/types/battle';

export type { BattleCorner, BattleItem, CompetitorDetails };

export interface TikTokBattleViewProps {
  battles: BattleItem[];
  contestsMap: Record<string, any>;
  battleVotes: Record<string, 'red' | 'green'>;
  onVote: (battleId: string, corner: 'red' | 'green') => void;
  onResetFilters?: () => void;
  onLoadMore?: () => void;
}

export function TikTokBattleView({
  battles,
  contestsMap,
  battleVotes,
  onVote,
  onResetFilters,
  onLoadMore,
}: TikTokBattleViewProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [isDescriptionOpen, setIsDescriptionOpen] = useState(false);
  const [showPinchNotice, setShowPinchNotice] = useState(false);

  const { isMobile, isDesktop } = useDeviceMode();
  const {
    cleanMode,
    toggleCleanMode,
    hasSeenPinchTip,
    markPinchTipSeen,
  } = useUiPreferences();

  const [lightboxData, setLightboxData] = useState<BattleParticipantModalProps | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const isTransitioningRef = useRef(false);
  const touchStartY = useRef<number | null>(null);

  // Auto-hide pinch & clean tips on mobile after first encounter
  useEffect(() => {
    if (isMobile && !hasSeenPinchTip) {
      setShowPinchNotice(true);
      const timer = setTimeout(() => {
        setShowPinchNotice(false);
        markPinchTipSeen();
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [isMobile, hasSeenPinchTip, markPinchTipSeen]);

  // Keep index within bounds when filtered battles change
  useEffect(() => {
    if (currentIndex >= battles.length && battles.length > 0) {
      setCurrentIndex(0);
    }
  }, [battles.length, currentIndex]);

  // Proactive preloading of upcoming battle photos
  useEffect(() => {
    preloadBattleImages(battles, currentIndex);
  }, [currentIndex, battles]);

  // Infinite recommendation threshold: request more battles when near end
  useEffect(() => {
    if (battles.length > 0 && currentIndex >= battles.length - 2) {
      if (onLoadMore) {
        onLoadMore();
      }
    }
  }, [currentIndex, battles.length, onLoadMore]);

  const goToNext = useCallback(() => {
    if (battles.length <= 1 || isTransitioningRef.current) return;
    isTransitioningRef.current = true;
    setDirection(1);
    setCurrentIndex((prev) => (prev + 1) % battles.length);
    setTimeout(() => {
      isTransitioningRef.current = false;
    }, 280);
  }, [battles.length]);

  const goToPrev = useCallback(() => {
    if (battles.length <= 1 || isTransitioningRef.current) return;
    isTransitioningRef.current = true;
    setDirection(-1);
    setCurrentIndex((prev) => (prev - 1 + battles.length) % battles.length);
    setTimeout(() => {
      isTransitioningRef.current = false;
    }, 280);
  }, [battles.length]);

  const handleVoteWithHaptic = useCallback(
    (battleId: string, corner: 'red' | 'green') => {
      if (typeof window !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([25, 35, 20]);
        } catch (_) {}
      }
      onVote(battleId, corner);
    },
    [onVote]
  );

  // Native mobile touch swipe listeners
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const deltaY = touchStartY.current - e.changedTouches[0].clientY;
    touchStartY.current = null;

    if (deltaY > 45) {
      // Swiped UP -> Next battle
      goToNext();
    } else if (deltaY < -45) {
      // Swiped DOWN -> Previous battle
      goToPrev();
    }
  };

  // Keyboard navigation & quick voting for Desktop (PC)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isDescriptionOpen || lightboxData) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const current = battles[currentIndex];
      if (!current) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        goToNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        goToPrev();
      } else if (e.key === '1') {
        // Quick vote Top
        e.preventDefault();
        onVote(current.id, 'red');
      } else if (e.key === '2') {
        // Quick vote Bottom
        e.preventDefault();
        onVote(current.id, 'green');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goToNext, goToPrev, isDescriptionOpen, lightboxData, battles, currentIndex, onVote]);

  // Framer-motion pan drag fallback for desktop dragging
  const handleDragEnd = (_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const offsetThreshold = 35;
    const velocityThreshold = 140;

    if (info.offset.y < -offsetThreshold || info.velocity.y < -velocityThreshold) {
      goToNext();
    } else if (info.offset.y > offsetThreshold || info.velocity.y > velocityThreshold) {
      goToPrev();
    }
  };

  // Mouse wheel scroll handler (TikTok desktop feel with debounce)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let wheelTimer: NodeJS.Timeout | null = null;
    let accumulatedDelta = 0;

    const handleWheel = (e: WheelEvent) => {
      if (isDescriptionOpen || lightboxData) return;
      accumulatedDelta += e.deltaY;

      if (wheelTimer) clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        if (accumulatedDelta > 35) {
          goToNext();
        } else if (accumulatedDelta < -35) {
          goToPrev();
        }
        accumulatedDelta = 0;
      }, 60);
    };

    el.addEventListener('wheel', handleWheel, { passive: true });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      if (wheelTimer) clearTimeout(wheelTimer);
    };
  }, [goToNext, goToPrev, isDescriptionOpen, lightboxData]);

  if (battles.length === 0) {
    return (
      <div className="flex-1 px-4 py-16 flex flex-col items-center justify-center text-center">
        <div className="w-16 h-16 rounded-full bg-surface border border-line flex items-center justify-center text-2xl mb-4">
          ⚔️
        </div>
        <h3 className="text-base font-bold text-ink font-display mb-1.5">
          No active battles match your current filters
        </h3>
        <p className="text-xs text-muted mb-6 max-w-xs">
          Try resetting tags or changing your search query.
        </p>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="px-5 py-2.5 rounded-full bg-accent-solid hover:bg-accent-hover text-white font-bold text-xs shadow-lg shadow-black/25 transition-all active:scale-95"
          >
            Reset Filters
          </button>
        )}
      </div>
    );
  }

  const currentBattle = battles[currentIndex];
  const currentContest = currentBattle.contestId
    ? contestsMap[currentBattle.contestId]
    : null;
  const userVote = battleVotes[currentBattle.id] || null;

  const targetContestId = currentBattle.contestId || currentBattle.id;

  return (
    <div
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="flex-1 flex flex-col relative select-none stage-pad overflow-hidden h-full w-full min-h-0"
    >
      {/* Mobile Pinch Tip */}
      {showPinchNotice && (
        <div className="absolute top-6 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full bg-scrim border border-accent/40 text-ink text-[11px] font-bold flex items-center gap-2 shadow-2xl pointer-events-none animate-slide-down">
          <Sparkles size={13} className="text-accent shrink-0" />
          <span>Pinch to zoom</span>
        </div>
      )}

      {/* ── Responsive 50/50 1v1 Arena: Top/Bottom on mobile portrait -> Left/Right on desktop & landscape tablet ── */}
      <div className="flex-1 flex flex-col relative overflow-hidden min-h-0 w-full h-full">
        <AnimatePresence initial={false} custom={direction} mode="wait">
          <motion.div
            key={currentBattle.id}
            custom={direction}
            variants={{
              enter: (d: number) => ({
                y: d > 0 ? 80 : -80,
                opacity: 0,
                scale: 0.98,
              }),
              center: {
                y: 0,
                opacity: 1,
                scale: 1,
                transition: {
                  y: { type: 'spring', stiffness: 360, damping: 32 },
                  opacity: { duration: 0.18 },
                },
              },
              exit: (d: number) => ({
                y: d > 0 ? -80 : 80,
                opacity: 0,
                scale: 0.98,
                transition: { duration: 0.16 },
              }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={0.2}
            onDragEnd={handleDragEnd}
            className="flex-1 battle-stage-grid h-full min-h-0 relative bg-transparent border-none shadow-none cursor-grab active:cursor-grabbing"
          >
            {/* ══════════════════════════════════════════════════════════ */}
            {/* 1. FIRST CARD (Side A — Top on mobile / Left on desktop)  */}
            {/* ══════════════════════════════════════════════════════════ */}
            <div
              onClick={() => handleVoteWithHaptic(currentBattle.id, 'red')}
              className={`group relative min-h-0 min-w-0 h-full w-full overflow-hidden cursor-pointer transition-all duration-300 origin-center rounded-2xl md:rounded-[24px] border bg-surface ${
                userVote === 'red'
                  ? 'scale-[0.97] border-side-a ring-2 ring-side-a/85 shadow-[0_0_32px_rgba(196,165,116,0.3)] z-10'
                  : userVote === 'green'
                  ? 'border-line opacity-65'
                  : 'border-line hover:border-side-a/45 hover:brightness-[1.03] active:scale-[0.985]'
              }`}
            >
              {/* Photo with pinch-to-zoom on mobile */}
              <PinchZoomImage
                src={currentBattle.red.photo}
                alt={currentBattle.red.name}
                fill
                sizes="(max-width: 767px) 100vw, 50vw"
                className={`object-cover object-center transition-transform duration-700 ${
                  userVote === 'red' ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'
                }`}
                priority
                referrerPolicy="no-referrer"
                containerClassName="w-full h-full"
              />

              {/* Scrim Gradient */}
              <div
                className={`absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/50 to-transparent pointer-events-none transition-opacity duration-300 ${
                  cleanMode ? 'opacity-0' : 'opacity-100'
                }`}
              />

              {/* Author & Title: unboxed editorial typography */}
              <div
                className={`absolute bottom-3 left-3.5 right-3.5 z-10 transition-opacity duration-300 ${
                  cleanMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setLightboxData({
                      isOpen: true,
                      onClose: () => setLightboxData(null),
                      photoUrl: currentBattle.red.photo,
                      photos: currentBattle.red.photos || [currentBattle.red.photo],
                      title: currentBattle.red.name,
                      author: currentBattle.red.author,
                      authorAvatar: currentBattle.red.authorAvatar,
                      authorBio: currentBattle.red.authorBio,
                      category: currentBattle.category,
                      corner: 'red',
                      opponentName: currentBattle.green.name,
                      opponentCorner: 'blue',
                      percentage: currentBattle.red.percent,
                      opponentPercentage: currentBattle.green.percent,
                      sponsorName: currentBattle.red.sponsorName || currentBattle.sponsorName,
                      sponsorTier: currentBattle.red.sponsorTier,
                      prizePool: currentBattle.red.prizePool,
                      tags: currentBattle.tags,
                      socialLinks: currentBattle.red.socialLinks,
                      isSelected: userVote === 'red',
                      onVote: () => onVote(currentBattle.id, 'red'),
                    });
                  }}
                  className="group/author flex items-center gap-2.5 min-w-0 max-w-full cursor-pointer pointer-events-auto transition-all text-left"
                  aria-label={`Inspect ${currentBattle.red.name || currentBattle.red.author || 'competitor'} photo`}
                >
                  {currentBattle.red.authorAvatar ? (
                    <div className="relative w-8 h-8 rounded-full border border-side-a/50 overflow-hidden shrink-0 bg-surface-2">
                      {(() => {
                        const avatar = resolveImageUrl(currentBattle.red.authorAvatar, 'avatars');
                        return (
                          <Image
                            src={avatar}
                            alt={currentBattle.red.author || 'Author'}
                            fill
                            unoptimized={shouldBeUnoptimized(avatar)}
                            className="object-cover"
                            referrerPolicy="no-referrer"
                          />
                        );
                      })()}
                    </div>
                  ) : null}
                  <div className="min-w-0">
                    {currentBattle.red.name && (
                      <span className="font-display text-base font-semibold text-ink [text-shadow:0_2px_12px_rgba(0,0,0,0.9)] group-hover/author:text-side-a transition-colors truncate block leading-snug">
                        {currentBattle.red.name}
                      </span>
                    )}
                    {currentBattle.red.author && (
                      <span className="text-xs font-medium text-ink/75 [text-shadow:0_1px_8px_rgba(0,0,0,0.85)] truncate block leading-tight">
                        {currentBattle.red.author}
                      </span>
                    )}
                  </div>
                </button>
              </div>
            </div>

            {/* ══════════════════════════════════════════════════════════ */}
            {/* CENTER: SUBTLE SEMI-TRANSPARENT VS BADGE                   */}
            {/* ══════════════════════════════════════════════════════════ */}
            <div
              aria-hidden="true"
              className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 pointer-events-none transition-all duration-300 ${
                cleanMode ? 'opacity-0 scale-95' : 'opacity-100 scale-100'
              }`}
            >
              <div className="w-9 h-9 md:w-10 md:h-10 rounded-full bg-[#131110]/55 backdrop-blur-md text-ink/75 border border-accent/30 font-semibold text-[11px] md:text-xs font-display tracking-wider flex items-center justify-center">
                VS
              </div>
            </div>

            {/* ══════════════════════════════════════════════════════════ */}
            {/* 2. SECOND CARD (Side B — Bottom on mobile / Right on desktop) */}
            {/* ══════════════════════════════════════════════════════════ */}
            <div
              onClick={() => handleVoteWithHaptic(currentBattle.id, 'green')}
              className={`group relative min-h-0 min-w-0 h-full w-full overflow-hidden cursor-pointer transition-all duration-300 origin-center rounded-2xl md:rounded-[24px] border bg-surface ${
                userVote === 'green'
                  ? 'scale-[0.97] border-side-b ring-2 ring-side-b/85 shadow-[0_0_32px_rgba(138,160,196,0.3)] z-10'
                  : userVote === 'red'
                  ? 'border-line opacity-65'
                  : 'border-line hover:border-side-b/45 hover:brightness-[1.03] active:scale-[0.985]'
              }`}
            >
              {/* Photo with pinch-to-zoom on mobile */}
              <PinchZoomImage
                src={currentBattle.green.photo}
                alt={currentBattle.green.name}
                fill
                sizes="(max-width: 767px) 100vw, 50vw"
                className={`object-cover object-center transition-transform duration-700 ${
                  userVote === 'green' ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'
                }`}
                priority
                referrerPolicy="no-referrer"
                containerClassName="w-full h-full"
              />

              {/* Scrim Gradient */}
              <div
                className={`absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/50 to-transparent pointer-events-none transition-opacity duration-300 ${
                  cleanMode ? 'opacity-0' : 'opacity-100'
                }`}
              />

              {/* Author & Title: unboxed editorial typography */}
              <div
                className={`absolute bottom-3 left-3.5 right-3.5 z-10 transition-opacity duration-300 ${
                  cleanMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    setLightboxData({
                      isOpen: true,
                      onClose: () => setLightboxData(null),
                      photoUrl: currentBattle.green.photo,
                      photos: currentBattle.green.photos || [currentBattle.green.photo],
                      title: currentBattle.green.name,
                      author: currentBattle.green.author,
                      authorAvatar: currentBattle.green.authorAvatar,
                      authorBio: currentBattle.green.authorBio,
                      category: currentBattle.category,
                      corner: 'blue',
                      opponentName: currentBattle.red.name,
                      opponentCorner: 'red',
                      percentage: currentBattle.green.percent,
                      opponentPercentage: currentBattle.red.percent,
                      sponsorName: currentBattle.green.sponsorName || currentBattle.sponsorName,
                      sponsorTier: currentBattle.green.sponsorTier,
                      prizePool: currentBattle.green.prizePool,
                      tags: currentBattle.tags,
                      socialLinks: currentBattle.green.socialLinks,
                      isSelected: userVote === 'green',
                      onVote: () => onVote(currentBattle.id, 'green'),
                    });
                  }}
                  className="group/author flex items-center gap-2.5 min-w-0 max-w-full cursor-pointer pointer-events-auto transition-all text-left"
                  aria-label={`Inspect ${currentBattle.green.name || currentBattle.green.author || 'competitor'} photo`}
                >
                  {currentBattle.green.authorAvatar ? (
                    <div className="relative w-8 h-8 rounded-full border border-side-b/50 overflow-hidden shrink-0 bg-surface-2">
                      {(() => {
                        const avatar = resolveImageUrl(currentBattle.green.authorAvatar, 'avatars');
                        return (
                          <Image
                            src={avatar}
                            alt={currentBattle.green.author || 'Author'}
                            fill
                            unoptimized={shouldBeUnoptimized(avatar)}
                            className="object-cover"
                            referrerPolicy="no-referrer"
                          />
                        );
                      })()}
                    </div>
                  ) : null}
                  <div className="min-w-0">
                    {currentBattle.green.name && (
                      <span className="font-display text-base font-semibold text-ink [text-shadow:0_2px_12px_rgba(0,0,0,0.9)] group-hover/author:text-side-b transition-colors truncate block leading-snug">
                        {currentBattle.green.name}
                      </span>
                    )}
                    {currentBattle.green.author && (
                      <span className="text-xs font-medium text-ink/75 [text-shadow:0_1px_8px_rgba(0,0,0,0.85)] truncate block leading-tight">
                        {currentBattle.green.author}
                      </span>
                    )}
                  </div>
                </button>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ── Editorial Footer Strip with Split Up/Down Buttons, Centered Split Bar & Bottom-Right Contest Title ── */}
      <footer className="stage-contest-footer battle-stage-footer">
        <div className="stage-desktop-only items-center gap-2 justify-self-start">
          <button
            type="button"
            onClick={goToPrev}
            disabled={currentIndex === 0}
            aria-label="Previous battle"
            className="w-9 h-9 rounded-full bg-surface/90 hover:bg-surface-2 border border-line hover:border-line-strong text-muted hover:text-ink disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors active:scale-95"
          >
            <ChevronUp size={17} strokeWidth={2.4} />
          </button>
          <button
            type="button"
            onClick={goToNext}
            aria-label="Next battle"
            className="w-9 h-9 rounded-full bg-surface/90 hover:bg-surface-2 border border-line hover:border-line-strong text-muted hover:text-ink flex items-center justify-center transition-colors active:scale-95"
          >
            <ChevronDown size={17} strokeWidth={2.4} />
          </button>
        </div>

        <div className="stage-desktop-only items-center justify-center min-w-0">
          {userVote && (
            <div className="flex items-center gap-3 w-[260px] md:w-[320px] lg:w-[400px] xl:w-[460px] animate-fade-in">
              <span className="text-sm md:text-base font-bold font-display text-side-a tabular-nums whitespace-nowrap">
                {currentBattle.red.percent}%
              </span>
              <div className="flex-1 h-2.5 md:h-3 rounded-full bg-surface-2 overflow-hidden flex border border-line/80 shadow-inner">
                <div
                  className="h-full bg-side-a transition-all duration-500"
                  style={{ width: `${currentBattle.red.percent}%` }}
                />
                <div
                  className="h-full bg-side-b transition-all duration-500"
                  style={{ width: `${currentBattle.green.percent}%` }}
                />
              </div>
              <span className="text-sm md:text-base font-bold font-display text-side-b tabular-nums whitespace-nowrap">
                {currentBattle.green.percent}%
              </span>
            </div>
          )}
        </div>

        <Link
          href={`/contest/${targetContestId}`}
          className="stage-contest-link group max-w-[88vw] md:max-w-[380px] justify-self-end"
          title="Open contest details & rules"
        >
          <span className="font-display text-xs md:text-[13px] font-bold text-ink group-hover:text-accent transition-colors truncate">
            {currentBattle.title}
          </span>
          <ChevronRight
            size={14}
            className="text-accent group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </Link>
      </footer>

      {/* ── Contest Description Bottom Sheet ── */}
      <DescriptionSheet
        isOpen={isDescriptionOpen}
        onClose={() => setIsDescriptionOpen(false)}
        contest={
          currentContest || {
            title: currentBattle.title,
            description: `Live 1v1 battle duel between ${currentBattle.red.name} and ${currentBattle.green.name}. Cast your vote to crown the winner of this round!`,
            category: currentBattle.category,
          }
        }
        stageInfo="1v1 Battle Duel"
      />

      {/* ── Battle Participant Details Modal (with Swipe Carousel) ── */}
      {lightboxData && (
        <BattleParticipantModal
          {...lightboxData}
          onClose={() => setLightboxData(null)}
        />
      )}
    </div>
  );
}
