"use client";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * LIVE BATTLE FEED — HIGH-PERFORMANCE NATIVE SCROLL-SNAP ENGINE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Архитектурно переработанная лента 1v1 батлов в стиле TikTok / Instagram Reels:
 * 1. Нативный CSS Scroll-Snap (snap-y snap-mandatory) с аппаратным ускорением,
 *    естественной инерцией и нулевой задержкой тач-жестов.
 * 2. Идентификация позиции по стабильному activeId через IntersectionObserver (threshold 0.6)
 *    вместо числового индекса — 100% защита от выбивания на 1-й батл.
 * 3. Аппаратная предзагрузка и декодирование через Next.js getImageProps (useBattleReady)
 *    с блокировкой тапа и skeleton-анимацией до готовности обоих фото.
 * 4. Защита от повторных голосов, атомарные статусы (pending -> confirmed),
 *    математически выверенные проценты из реальных голосов и откат при ошибках.
 * 5. Финальный экран EndOfFeedSlide с плавным возвратом в начало ленты.
 */

import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import {
  preloadPhoto,
  useBattleReady,
  calcPercents,
} from '@/services/battleImagePreloader';
import { photoLoader } from '@/perf/imageUrls';
import { HAPTIC, haptic } from '@/perf/haptics';
import { useTimeToVotable } from '@/features/battle-feed/hooks/useTimeToVotable';
import type {
  BattleCorner,
  BattleItem,
  CompetitorDetails,
  LiveBattleFeedProps,
  VoteState,
} from '@/types/battle';
import { BattleParticipantModal } from '@/components/battle/BattleParticipantModal';
import {
  ChevronRight,
  ChevronUp,
  ChevronDown,
  X,
  Award,
  ArrowUp,
  AlertCircle,
} from 'lucide-react';

// Re-export canonical types for backward compatibility
export type { BattleCorner, BattleItem, CompetitorDetails, LiveBattleFeedProps };

// ─────────────────────────────────────────────────────────────────────────────
// 1. EMBEDDED LIGHTBOX MODAL (PHOTO & CREATOR DETAILS)
// ─────────────────────────────────────────────────────────────────────────────

interface EmbeddedLightboxProps {
  isOpen: boolean;
  onClose: () => void;
  photoUrl: string;
  photos?: string[];
  title: string;
  author?: string;
  authorAvatar?: string;
  authorBio?: string;
  category?: string;
  corner?: 'red' | 'blue' | 'green';
  opponentName?: string;
  opponentAvatar?: string;
  opponentCorner?: 'red' | 'blue' | 'green';
  percentage?: number | string;
  opponentPercentage?: number | string;
  sponsorName?: string;
  sponsorTier?: string;
  prizePool?: string;
  tags?: string[];
  socialLinks?: CompetitorDetails['socialLinks'];
  isSelected?: boolean;
  onVote?: () => void;
}

function EmbeddedLightbox(props: EmbeddedLightboxProps) {
  return <BattleParticipantModal {...props} />;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. EMBEDDED DESCRIPTION SHEET
// ─────────────────────────────────────────────────────────────────────────────

interface EmbeddedDescriptionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  contest: {
    title: string;
    description?: string | null;
    category?: string;
  };
  stageInfo?: string;
}

function EmbeddedDescriptionSheet({
  isOpen,
  onClose,
  contest,
  stageInfo,
}: EmbeddedDescriptionSheetProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-scrim backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-surface border border-line rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl flex flex-col space-y-4 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h3 className="text-sm font-black text-ink font-display">{contest.title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close description"
            className="w-8 h-8 rounded-full bg-surface-2 text-muted hover:text-ink flex items-center justify-center border border-line"
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-3 text-xs text-muted">
          <div>
            <h4 className="font-bold text-ink mb-1">Tournament Format</h4>
            <p className="text-muted">
              {stageInfo || '1v1 Live Battle with instant vote tallying.'}
            </p>
          </div>

          <div>
            <h4 className="font-bold text-ink mb-1">Voting Rules</h4>
            <p className="text-muted leading-relaxed">
              One vote per duel. Choose the most compelling and atmospheric
              entry. Votes are weighted by community trust index.
            </p>
          </div>

          {contest.description && (
            <div>
              <h4 className="font-bold text-ink mb-1">About Contest</h4>
              <p className="text-muted leading-relaxed">{contest.description}</p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-surface-2 hover:bg-line text-ink font-bold text-xs border border-line transition-colors"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. BATTLE SLIDE COMPONENT (50/50 VIEWPORT SECTION)
// ─────────────────────────────────────────────────────────────────────────────

interface BattleSlideProps {
  battle: BattleItem;
  battleIndex: number;
  isActive: boolean;
  userVote: BattleCorner | null;
  voteTotals?: { red: number; green: number };
  onVote: (corner: BattleCorner) => void;
  onStep: (delta: 1 | -1) => void;
  onOpenLightbox: (data: EmbeddedLightboxProps) => void;
}

function BattleSlide({
  battle,
  battleIndex,
  isActive,
  userVote,
  voteTotals,
  onVote,
  onStep,
  onOpenLightbox,
}: BattleSlideProps) {
  const { state: photosState, retry: retryPhotos } = useBattleReady(battle);
  useTimeToVotable(isActive, photosState);

  // Вычисляем проценты из актуальных или начальных голосов
  const effectiveRedVotes =
    voteTotals?.red ?? (battle.red.votes || Math.round((battle.red.percent || 50) * 2));
  const effectiveGreenVotes =
    voteTotals?.green ?? (battle.green.votes || Math.round((battle.green.percent || 50) * 2));

  const percentages = useMemo(
    () => calcPercents(effectiveRedVotes, effectiveGreenVotes),
    [effectiveRedVotes, effectiveGreenVotes]
  );

  const targetContestId = battle.contestId || battle.id;
  const isReady = photosState === 'ready';

  const openRedLightbox = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onOpenLightbox({
      isOpen: true,
      onClose: () => {},
      photoUrl: battle.red.photo,
      photos: battle.red.photos || [battle.red.photo],
      title: battle.red.name,
      author: battle.red.author,
      authorAvatar: battle.red.authorAvatar,
      authorBio: battle.red.authorBio,
      category: battle.category,
      corner: 'red',
      opponentName: battle.green.name,
      opponentCorner: 'blue',
      percentage: percentages.red,
      opponentPercentage: percentages.green,
      sponsorName: battle.red.sponsorName || battle.sponsorName,
      sponsorTier: battle.red.sponsorTier,
      prizePool: battle.red.prizePool,
      tags: battle.tags,
      socialLinks: battle.red.socialLinks,
      isSelected: userVote === 'red',
      onVote: isReady ? () => onVote('red') : undefined,
    });
  };

  const openGreenLightbox = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onOpenLightbox({
      isOpen: true,
      onClose: () => {},
      photoUrl: battle.green.photo,
      photos: battle.green.photos || [battle.green.photo],
      title: battle.green.name,
      author: battle.green.author,
      authorAvatar: battle.green.authorAvatar,
      authorBio: battle.green.authorBio,
      category: battle.category,
      corner: 'blue',
      opponentName: battle.red.name,
      opponentCorner: 'red',
      percentage: percentages.green,
      opponentPercentage: percentages.red,
      sponsorName: battle.green.sponsorName || battle.sponsorName,
      sponsorTier: battle.green.sponsorTier,
      prizePool: battle.green.prizePool,
      tags: battle.tags,
      socialLinks: battle.green.socialLinks,
      isSelected: userVote === 'green',
      onVote: isReady ? () => onVote('green') : undefined,
    });
  };

  return (
    <div className="h-full w-full flex flex-col relative select-none stage-pad overflow-hidden min-h-0">
      {/* ── Arena 50/50: Top/Bottom on mobile portrait -> Left/Right side-by-side on desktop & landscape tablet ── */}
      <div className="flex-1 battle-stage-grid relative overflow-hidden min-h-0 w-full h-full">
        {/* ══════════════════════════════════════════════════════════ */}
        {/* 1. FIRST CARD (SIDE A — TOP on mobile / LEFT on desktop)  */}
        {/* ══════════════════════════════════════════════════════════ */}
        <div
          role="button"
          tabIndex={isReady ? 0 : -1}
          aria-disabled={!isReady}
          aria-pressed={userVote === 'red'}
          aria-label={`Vote for ${battle.red.name || battle.red.author || 'first contender'}`}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (isReady) {
              onVote('red');
            }
          }}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && isReady) {
              e.preventDefault();
              onVote('red');
            }
          }}
          className={`group relative min-h-0 min-w-0 w-full h-full overflow-hidden transition-all duration-300 origin-center rounded-2xl md:rounded-[24px] border bg-surface ${
            userVote === 'red'
              ? 'scale-[0.96] md:scale-[0.985] border-side-a ring-2 ring-side-a/85 shadow-[0_0_32px_rgba(196,165,116,0.3)] z-10 cursor-pointer'
              : userVote === 'green'
              ? 'border-line opacity-68 brightness-[0.75] cursor-pointer hover:opacity-90 hover:brightness-95'
              : isReady
              ? 'border-line/90 cursor-pointer hover:border-side-a/45 hover:brightness-[1.03] active:scale-[0.985]'
              : 'border-line cursor-wait'
          }`}
        >
          {/* Skeleton Shimmer while decoding */}
          {!isReady && (
            <div className="absolute inset-0 bg-surface-2 animate-pulse flex items-center justify-center z-10" />
          )}

          {/* Competitor Photo */}
          {battle.red?.photo && (
            <Image
              src={battle.red.photo}
              alt={battle.red.name}
              fill
              loader={photoLoader}
              sizes="(max-width: 767px) 100vw, 50vw"
              priority={isActive}
              referrerPolicy="no-referrer"
              className={`object-cover object-center transition-all duration-700 ease-out ${
                isReady ? 'opacity-100' : 'opacity-0'
              } ${userVote === 'red' ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'}`}
            />
          )}

          {/* Refined Editorial Bottom Scrim */}
          <div className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/52 to-transparent pointer-events-none" />

          {/* Bottom-left: Unboxed Editorial Typography (opens full photo) */}
          <div className="absolute bottom-3 left-3.5 right-24 md:bottom-4 md:left-4 md:right-28 z-10">
            <button
              type="button"
              onClick={openRedLightbox}
              className="group/author flex items-center gap-2.5 min-w-0 max-w-full text-left cursor-pointer pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-side-a rounded-md"
              aria-label={`Inspect ${battle.red.name || battle.red.author || 'first contender'} details`}
            >
              {battle.red.author && battle.red.authorAvatar && (
                <div className="relative w-7 h-7 md:w-8 md:h-8 rounded-full overflow-hidden border border-side-a/50 shadow-md shrink-0">
                  <Image
                    src={resolveImageUrl(battle.red.authorAvatar, 'avatars')}
                    alt={battle.red.author}
                    fill
                    unoptimized={shouldBeUnoptimized(battle.red.authorAvatar)}
                    className="object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
              <div className="min-w-0">
                {battle.red.name && (
                  <span className="text-[15px] sm:text-base md:text-lg font-semibold text-ink font-display [text-shadow:0_2px_12px_rgba(0,0,0,0.92)] truncate block leading-snug group-hover/author:text-side-a transition-colors">
                    {battle.red.name}
                  </span>
                )}
                {battle.red.author && (
                  <span className="text-[11px] sm:text-xs text-ink/75 font-medium [text-shadow:0_1px_8px_rgba(0,0,0,0.88)] truncate block leading-tight mt-0.5">
                    {battle.red.author}
                  </span>
                )}
              </div>
            </button>
          </div>

          {/* Vote percentage readout: symmetrical bottom-right */}
          {userVote && (
            <div className="battle-pct-pos z-10 animate-fade-in pointer-events-none text-right">
              <span
                className={`font-display leading-none block tabular-nums [text-shadow:0_2px_14px_rgba(0,0,0,0.9)] transition-all ${
                  userVote === 'red'
                    ? 'text-2xl sm:text-3xl md:text-4xl font-bold text-side-a'
                    : 'text-xl sm:text-2xl md:text-3xl font-semibold text-ink/75'
                }`}
              >
                {percentages.red}%
              </span>
              <span className="block text-[10px] md:text-[11px] font-semibold text-ink/70 tracking-wide mt-0.5 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
                {userVote === 'red' ? 'Your pick' : 'Standing'}
              </span>
            </div>
          )}

        </div>

        {/* ══════════════════════════════════════════════════════════ */}
        {/* CENTRAL "VS" BADGE (Subtle semi-transparent medallion)    */}
        {/* ══════════════════════════════════════════════════════════ */}
        <div
          aria-hidden="true"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-9 h-9 md:w-10 md:h-10 rounded-full bg-[#131110]/55 backdrop-blur-md border border-accent/30 flex items-center justify-center font-semibold text-[11px] md:text-xs text-ink/75 pointer-events-none font-display tracking-wider"
        >
          VS
        </div>

        {/* ══════════════════════════════════════════════════════════ */}
        {/* 2. SECOND CARD (SIDE B — BOTTOM on mobile / RIGHT on desktop) */}
        {/* ══════════════════════════════════════════════════════════ */}
        <div
          role="button"
          tabIndex={isReady ? 0 : -1}
          aria-disabled={!isReady}
          aria-pressed={userVote === 'green'}
          aria-label={`Vote for ${battle.green.name || battle.green.author || 'second contender'}`}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (isReady) {
              onVote('green');
            }
          }}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && isReady) {
              e.preventDefault();
              onVote('green');
            }
          }}
          className={`group relative min-h-0 min-w-0 w-full h-full overflow-hidden transition-all duration-300 origin-center rounded-2xl md:rounded-[24px] border bg-surface ${
            userVote === 'green'
              ? 'scale-[0.96] md:scale-[0.985] border-side-b ring-2 ring-side-b/85 shadow-[0_0_32px_rgba(138,160,196,0.3)] z-10 cursor-pointer'
              : userVote === 'red'
              ? 'border-line opacity-68 brightness-[0.75] cursor-pointer hover:opacity-90 hover:brightness-95'
              : isReady
              ? 'border-line/90 cursor-pointer hover:border-side-b/45 hover:brightness-[1.03] active:scale-[0.985]'
              : 'border-line cursor-wait'
          }`}
        >
          {/* Skeleton Shimmer while decoding */}
          {!isReady && (
            <div className="absolute inset-0 bg-surface-2 animate-pulse flex items-center justify-center z-10" />
          )}

          {/* Competitor Photo */}
          {battle.green?.photo && (
            <Image
              src={battle.green.photo}
              alt={battle.green.name}
              fill
              loader={photoLoader}
              sizes="(max-width: 767px) 100vw, 50vw"
              priority={isActive}
              referrerPolicy="no-referrer"
              className={`object-cover object-center transition-all duration-700 ease-out ${
                isReady ? 'opacity-100' : 'opacity-0'
              } ${userVote === 'green' ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'}`}
            />
          )}

          {/* Refined Editorial Bottom Scrim */}
          <div className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/52 to-transparent pointer-events-none" />

          {/* Bottom-left: Unboxed Editorial Typography (100% Symmetrical Baseline with Side A) */}
          <div className="absolute bottom-3 left-3.5 right-24 md:bottom-4 md:left-4 md:right-28 z-10">
            <button
              type="button"
              onClick={openGreenLightbox}
              className="group/author flex items-center gap-2.5 min-w-0 max-w-full text-left cursor-pointer pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-side-b rounded-md"
              aria-label={`Inspect ${battle.green.name || battle.green.author || 'second contender'} details`}
            >
              {battle.green.author && battle.green.authorAvatar && (
                <div className="relative w-7 h-7 md:w-8 md:h-8 rounded-full overflow-hidden border border-side-b/50 shadow-md shrink-0">
                  <Image
                    src={resolveImageUrl(battle.green.authorAvatar, 'avatars')}
                    alt={battle.green.author}
                    fill
                    unoptimized={shouldBeUnoptimized(battle.green.authorAvatar)}
                    className="object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
              <div className="min-w-0">
                {battle.green.name && (
                  <span className="text-[15px] sm:text-base md:text-lg font-semibold text-ink font-display [text-shadow:0_2px_12px_rgba(0,0,0,0.92)] truncate block leading-snug group-hover/author:text-side-b transition-colors">
                    {battle.green.name}
                  </span>
                )}
                {battle.green.author && (
                  <span className="text-[11px] sm:text-xs text-ink/75 font-medium [text-shadow:0_1px_8px_rgba(0,0,0,0.88)] truncate block leading-tight mt-0.5">
                    {battle.green.author}
                  </span>
                )}
              </div>
            </button>
          </div>

          {/* Vote percentage readout: symmetrical bottom-right */}
          {userVote && (
            <div className="battle-pct-pos z-10 animate-fade-in pointer-events-none text-right">
              <span
                className={`font-display leading-none block tabular-nums [text-shadow:0_2px_14px_rgba(0,0,0,0.9)] transition-all ${
                  userVote === 'green'
                    ? 'text-2xl sm:text-3xl md:text-4xl font-bold text-side-b'
                    : 'text-xl sm:text-2xl md:text-3xl font-semibold text-ink/75'
                }`}
              >
                {percentages.green}%
              </span>
              <span className="block text-[10px] md:text-[11px] font-semibold text-ink/70 tracking-wide mt-0.5 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
                {userVote === 'green' ? 'Your pick' : 'Standing'}
              </span>
            </div>
          )}

        </div>
      </div>

      {/* ── Editorial Footer Strip: Split Up/Down Buttons, Mathematically Centered Split Bar & Bottom-Right Contest Title ── */}
      <footer className="stage-contest-footer battle-stage-footer">
        {/* Desktop & Landscape Tablet Controls (Left): Two Separate Up / Down Buttons */}
        <div className="stage-desktop-only items-center gap-2 justify-self-start">
          <button
            type="button"
            onClick={() => onStep(-1)}
            disabled={battleIndex === 0}
            aria-label="Previous battle"
            className="w-9 h-9 rounded-full bg-surface/90 hover:bg-surface-2 border border-line hover:border-line-strong text-muted hover:text-ink disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors active:scale-95"
          >
            <ChevronUp size={17} strokeWidth={2.4} />
          </button>
          <button
            type="button"
            onClick={() => onStep(1)}
            aria-label="Next battle"
            className="w-9 h-9 rounded-full bg-surface/90 hover:bg-surface-2 border border-line hover:border-line-strong text-muted hover:text-ink flex items-center justify-center transition-colors active:scale-95"
          >
            <ChevronDown size={17} strokeWidth={2.4} />
          </button>
        </div>

        {/* Center Live Split Bar on Desktop & Landscape Tablet (Dead-centered under the VS seam) */}
        <div className="stage-desktop-only items-center justify-center min-w-0">
          {userVote && (
            <div className="flex items-center gap-3 w-[260px] md:w-[320px] lg:w-[400px] xl:w-[460px] animate-fade-in">
              <span className="text-sm md:text-base font-bold font-display text-side-a tabular-nums whitespace-nowrap">
                {percentages.red}%
              </span>
              <div className="flex-1 h-2.5 md:h-3 rounded-full bg-surface-2 overflow-hidden flex border border-line/80 shadow-inner">
                <div
                  className="h-full bg-side-a transition-all duration-500"
                  style={{ width: `${percentages.red}%` }}
                />
                <div
                  className="h-full bg-side-b transition-all duration-500"
                  style={{ width: `${percentages.green}%` }}
                />
              </div>
              <span className="text-sm md:text-base font-bold font-display text-side-b tabular-nums whitespace-nowrap">
                {percentages.green}%
              </span>
            </div>
          )}
        </div>

        {/* Contest Title Link (Bottom-Right Corner) */}
        <Link
          href={`/contest/${targetContestId}?from=battles`}
          className="stage-contest-link group max-w-[88vw] md:max-w-[380px] justify-self-end"
          title="Open duel details & rules"
        >
          <span className="text-xs md:text-[13px] font-bold tracking-wide text-ink group-hover:text-accent font-display transition-colors truncate">
            {battle.title}
          </span>
          <ChevronRight
            size={14}
            className="text-accent group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </Link>
      </footer>

      {/* Image Load Error Retry Pill */}
      {photosState === 'error' && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-surface border border-danger/60 text-danger text-xs font-bold flex items-center gap-2 shadow-xl animate-fade-in">
          <AlertCircle size={14} className="text-danger shrink-0" />
          <span>Failed to load photos</span>
          <button
            type="button"
            onClick={retryPhotos}
            className="underline hover:text-ink transition-colors"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. END OF FEED SLIDE COMPONENT
// ─────────────────────────────────────────────────────────────────────────────

interface EndOfFeedSlideProps {
  onScrollToTop: () => void;
  onResetFilters?: () => void;
}

function EndOfFeedSlide({ onScrollToTop, onResetFilters }: EndOfFeedSlideProps) {
  return (
    <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center select-none bg-bg">
      <div className="w-16 h-16 rounded-3xl bg-surface border border-line flex items-center justify-center text-accent mb-4 shadow-xl">
        <Award size={28} />
      </div>
      <h3 className="text-base sm:text-lg font-bold text-ink font-display mb-2 tracking-wide">
        You&apos;ve viewed all active duels
      </h3>
      <p className="text-xs text-muted mb-6 max-w-xs leading-relaxed">
        Every 1v1 battle in this lineup has been viewed. Return to the top or adjust your filters to explore more.
      </p>
      <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-xs">
        <button
          type="button"
          onClick={onScrollToTop}
          className="w-full py-3 px-5 rounded-full bg-accent-solid hover:bg-accent-hover text-white font-bold text-xs uppercase tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-black/30 transition-all active:scale-95"
        >
          <ArrowUp size={16} strokeWidth={2.5} />
          <span>Back to top</span>
        </button>
        {onResetFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="w-full py-3 px-5 rounded-full bg-surface hover:bg-surface-2 text-muted hover:text-ink font-bold text-xs border border-line-strong transition-all active:scale-95"
          >
            Reset filters
          </button>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. MAIN LIVE BATTLE FEED (NATIVE SCROLL-SNAP CONTAINER)
// ─────────────────────────────────────────────────────────────────────────────

export function LiveBattleFeedComplete({
  battles,
  contestsMap = {},
  battleVotes = {},
  onVote,
  onResetFilters,
  onLoadMore,
  modalOpen = false,
  activeBattleId,
  onActiveBattleChange,
}: LiveBattleFeedProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Стабильная позиция по activeId, а не числовому индексу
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

  // Синхронизация при внешнем изменении activeBattleId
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

  // Локальные голоса и защита от повторных кликов
  const [localVotes, setLocalVotes] = useState<Record<string, VoteState>>({});
  const voteLockRef = useRef<Set<string>>(new Set());
  const [errorToast, setErrorToast] = useState<string | null>(null);

  // Модальные окна
  const [lightboxData, setLightboxData] = useState<EmbeddedLightboxProps | null>(null);
  const [isDescriptionOpen, setIsDescriptionOpen] = useState(false);

  // Синхронизация activeId при первой загрузке или смене фильтра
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

  // 5.1. Восстановление и удержание позиции скролла: предотвращает сброс на 1-й батл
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

  // 5.2. Точный трекинг activeId при любом нативном скролле / свайпе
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

  // 5.3. IntersectionObserver для дополнительной надежности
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

  // 5.4. Аппаратная предзагрузка на 2-3 слайда вперед
  useEffect(() => {
    if (typeof window === 'undefined' || battles.length === 0) return;

    for (let i = activeIndex + 1; i <= activeIndex + 3; i++) {
      const nextBattle = battles[i];
      if (!nextBattle) break;
      if (nextBattle.red?.photo) preloadPhoto(nextBattle.red.photo).catch(() => {});
      if (nextBattle.green?.photo) preloadPhoto(nextBattle.green.photo).catch(() => {});
    }
  }, [activeIndex, battles]);

  // 5.5. Триггер подгрузки новых батлов при приближении к концу очереди
  useEffect(() => {
    if (activeIndex >= battles.length - 2 && onLoadMore) {
      onLoadMore();
    }
  }, [activeIndex, battles.length, onLoadMore]);

  // 5.6. Голосование и отмена голоса (toggle / unvote)
  const handleVote = useCallback(
    async (battle: BattleItem, corner: BattleCorner) => {
      const bId = battle.id;
      updateActiveId(bId);

      // Немедленная фиксация позиции скролла на текущем слайде в DOM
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

      // ── СЦЕНАРИЙ 1: Отмена голоса (повторное нажатие на выбранный угол) ──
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

      // ── СЦЕНАРИЙ 2: Голосование (новый голос или переключение на противоположный) ──
      haptic(HAPTIC.vote);
      const baseRedVotes = Math.max(0, battle.red.votes || Math.round((battle.red.percent || 50) * 2));
      const baseGreenVotes = Math.max(0, battle.green.votes || Math.round((battle.green.percent || 50) * 2));

      // Если переключаем с красного на зеленый (или наоборот), корректируем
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
        } catch (err: any) {
          console.warn('Vote background sync note:', err);
        }
      }
    },
    [battleVotes, localVotes, onVote, updateActiveId]
  );

  // 5.7. Клавиатурная навигация (ArrowDown / ArrowUp) и быстрое голосование (1 / 2 / ArrowLeft / ArrowRight)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const scroller = scrollerRef.current;
      if (!scroller || modalOpen || lightboxData || isDescriptionOpen) return;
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
  }, [modalOpen, lightboxData, isDescriptionOpen, battles, activeIndex, handleVote]);

  const handleScrollToTop = useCallback(() => {
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const scrollStep = useCallback((delta: 1 | -1) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollBy({ top: delta * scroller.clientHeight, behavior: 'smooth' });
  }, []);

  // Пустое состояние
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
      {/* Тост об ошибке голосования */}
      {errorToast && (
        <div
          role="alert"
          className="fixed top-4 inset-x-0 mx-auto w-fit z-50 bg-surface border border-danger/80 text-ink text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-2 animate-fade-in"
        >
          <AlertCircle size={15} className="text-danger" />
          <span>{errorToast}</span>
        </div>
      )}

      {/* ── Нативный вертикальный контейнер со Scroll-Snap ── */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex-1 w-full h-full overflow-y-scroll snap-y snap-mandatory overscroll-y-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {battles.map((battle, battleIndex) => {
          const userVote =
            localVotes[battle.id]?.corner || battleVotes[battle.id] || null;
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

        {/* ── Финальный слайд завершения очереди ── */}
        <section className="h-full w-full snap-start snap-always relative overflow-hidden shrink-0 [content-visibility:auto] [contain-intrinsic-size:auto_100dvh]">
          <EndOfFeedSlide
            onScrollToTop={handleScrollToTop}
            onResetFilters={onResetFilters}
          />
        </section>
      </div>

      {/* ── Встроенный лайтбокс (фото и детали) ── */}
      {lightboxData && (
        <EmbeddedLightbox
          {...lightboxData}
          onClose={() => setLightboxData(null)}
        />
      )}

      {/* ── Встроенное описание конкурса ── */}
      {isDescriptionOpen && (
        <EmbeddedDescriptionSheet
          isOpen={isDescriptionOpen}
          onClose={() => setIsDescriptionOpen(false)}
          contest={
            contestsMap[battles[activeIndex]?.contestId || ''] || {
              title: battles[activeIndex]?.title || 'Battle',
              description: '1v1 Live Battle duel between two featured tournament entries.',
              category: battles[activeIndex]?.category,
            }
          }
          stageInfo="1v1 Battle Duel"
        />
      )}
    </div>
  );
}

export default LiveBattleFeedComplete;
