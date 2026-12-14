"use client";

import React, { useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUp,
  Award,
  ChevronDown,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { useBattleReady, calcPercents } from '@/services/battleImagePreloader';
import { photoLoader } from '@/perf/imageUrls';
import { useTimeToVotable } from '@/features/battle-feed/hooks/useTimeToVotable';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { prefetchContestById } from '@/services/contestService';
import type { BattleCorner, BattleItem, CompetitorDetails } from '@/types/battle';

export interface BattleLightboxPayload {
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

interface ContenderCardProps {
  corner: BattleCorner;
  competitor: CompetitorDetails;
  percentage: number;
  userVote: BattleCorner | null;
  isReady: boolean;
  isActive: boolean;
  onVote: () => void;
  onInspect: (e: React.MouseEvent) => void;
}

function ContenderCard({
  corner,
  competitor,
  percentage,
  userVote,
  isReady,
  isActive,
  onVote,
  onInspect,
}: ContenderCardProps) {
  const isSideA = corner === 'red';
  const isSelected = userVote === corner;
  const isOtherSelected = Boolean(userVote && !isSelected);

  const selectedStyle = isSideA
    ? 'scale-[0.96] md:scale-[0.985] border-side-a ring-2 ring-side-a/85 shadow-[0_0_32px_rgba(196,165,116,0.3)] z-10 cursor-pointer'
    : 'scale-[0.96] md:scale-[0.985] border-side-b ring-2 ring-side-b/85 shadow-[0_0_32px_rgba(138,160,196,0.3)] z-10 cursor-pointer';

  const readyHoverStyle = isSideA
    ? 'border-line/90 cursor-pointer hover:border-side-a/45 hover:brightness-[1.03] active:scale-[0.985]'
    : 'border-line/90 cursor-pointer hover:border-side-b/45 hover:brightness-[1.03] active:scale-[0.985]';

  const accentTextClass = isSideA ? 'text-side-a' : 'text-side-b';
  const accentRingClass = isSideA
    ? 'focus-visible:ring-side-a'
    : 'focus-visible:ring-side-b';
  const accentHoverTextClass = isSideA
    ? 'group-hover/author:text-side-a'
    : 'group-hover/author:text-side-b';
  const avatarBorderClass = isSideA ? 'border-side-a/50' : 'border-side-b/50';
  const fallbackLabel = isSideA ? 'first contender' : 'second contender';

  return (
    <div
      role="button"
      tabIndex={isReady ? 0 : -1}
      aria-disabled={!isReady}
      aria-pressed={isSelected}
      aria-label={`Vote for ${competitor.name || competitor.author || fallbackLabel}`}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (isReady) onVote();
      }}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && isReady) {
          e.preventDefault();
          onVote();
        }
      }}
      className={`group relative min-h-0 min-w-0 w-full h-full overflow-hidden transition-all duration-300 origin-center rounded-2xl md:rounded-[24px] border bg-surface ${
        isSelected
          ? selectedStyle
          : isOtherSelected
          ? 'border-line opacity-68 brightness-[0.75] cursor-pointer hover:opacity-90 hover:brightness-95'
          : isReady
          ? readyHoverStyle
          : 'border-line cursor-wait'
      }`}
    >
      {competitor?.photo && (
        <Image
          src={competitor.photo}
          alt={competitor.name}
          fill
          loader={photoLoader}
          sizes="(max-width: 767px) 100vw, 50vw"
          priority={isActive}
          referrerPolicy="no-referrer"
          className={`object-cover object-center transition-all duration-300 ease-out ${
            isReady ? 'opacity-100' : 'opacity-0'
          } ${isSelected ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'}`}
        />
      )}

      <div
        className={`absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/52 to-transparent pointer-events-none transition-opacity duration-300 ${
          isReady ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        className={`absolute bottom-3 left-3.5 right-24 md:bottom-4 md:left-4 md:right-28 z-10 transition-opacity duration-300 ${
          isReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={onInspect}
          className={`group/author flex items-center gap-2.5 min-w-0 max-w-full text-left cursor-pointer pointer-events-auto focus-visible:outline-none focus-visible:ring-2 ${accentRingClass} rounded-md`}
          aria-label={`Inspect ${competitor.name || competitor.author || fallbackLabel} details`}
        >
          {competitor.author && competitor.authorAvatar && (
            <div
              className={`relative w-7 h-7 md:w-8 md:h-8 rounded-full overflow-hidden border ${avatarBorderClass} shadow-md shrink-0`}
            >
              <Image
                src={resolveImageUrl(competitor.authorAvatar, 'avatars')}
                alt={competitor.author}
                fill
                unoptimized={shouldBeUnoptimized(competitor.authorAvatar)}
                className="object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
          )}
          <div className="min-w-0">
            {competitor.name && (
              <span
                className={`text-[15px] sm:text-base md:text-lg font-semibold text-ink font-display [text-shadow:0_2px_12px_rgba(0,0,0,0.92)] truncate block leading-snug ${accentHoverTextClass} transition-colors`}
              >
                {competitor.name}
              </span>
            )}
            {competitor.author && (
              <span className="text-[11px] sm:text-xs text-ink/75 font-medium [text-shadow:0_1px_8px_rgba(0,0,0,0.88)] truncate block leading-tight mt-0.5">
                {competitor.author}
              </span>
            )}
          </div>
        </button>
      </div>

      {userVote && (
        <div className="battle-pct-pos z-10 animate-fade-in pointer-events-none text-right">
          <span
            className={`font-display leading-none block tabular-nums [text-shadow:0_2px_14px_rgba(0,0,0,0.9)] transition-all ${
              isSelected
                ? `text-2xl sm:text-3xl md:text-4xl font-bold ${accentTextClass}`
                : 'text-xl sm:text-2xl md:text-3xl font-semibold text-ink/75'
            }`}
          >
            {percentage}%
          </span>
          <span className="block text-[10px] md:text-[11px] font-semibold text-ink/70 tracking-wide mt-0.5 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
            {isSelected ? 'Your pick' : 'Standing'}
          </span>
        </div>
      )}
    </div>
  );
}

export interface BattleSlideProps {
  battle: BattleItem;
  battleIndex: number;
  isActive: boolean;
  userVote: BattleCorner | null;
  voteTotals?: { red: number; green: number };
  onVote: (corner: BattleCorner) => void;
  onStep: (delta: 1 | -1) => void;
  onOpenLightbox: (data: BattleLightboxPayload) => void;
}

export function BattleSlide({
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

  const openCornerLightbox = (corner: BattleCorner) => (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const isRed = corner === 'red';
    const current = isRed ? battle.red : battle.green;
    const opponent = isRed ? battle.green : battle.red;
    onOpenLightbox({
      isOpen: true,
      onClose: () => {},
      photoUrl: current.photo,
      photos: current.photos || [current.photo],
      title: current.name,
      author: current.author,
      authorAvatar: current.authorAvatar,
      authorBio: current.authorBio,
      category: battle.category,
      corner: isRed ? 'red' : 'blue',
      opponentName: opponent.name,
      opponentCorner: isRed ? 'blue' : 'red',
      percentage: isRed ? percentages.red : percentages.green,
      opponentPercentage: isRed ? percentages.green : percentages.red,
      sponsorName: current.sponsorName || battle.sponsorName,
      sponsorTier: current.sponsorTier,
      prizePool: current.prizePool,
      tags: battle.tags,
      socialLinks: current.socialLinks,
      isSelected: userVote === corner,
      onVote: isReady ? () => onVote(corner) : undefined,
    });
  };

  return (
    <div className="h-full w-full flex flex-col relative select-none stage-pad overflow-hidden min-h-0">
      <div className="flex-1 battle-stage-grid relative overflow-hidden min-h-0 w-full h-full">
        {!isReady && photosState !== 'error' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
            <LoadingSpinner size="lg" />
          </div>
        )}

        <ContenderCard
          corner="red"
          competitor={battle.red}
          percentage={percentages.red}
          userVote={userVote}
          isReady={isReady}
          isActive={isActive}
          onVote={() => onVote('red')}
          onInspect={openCornerLightbox('red')}
        />

        <div
          aria-hidden="true"
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-9 h-9 md:w-10 md:h-10 rounded-full bg-[#131110]/55 backdrop-blur-md border border-accent/30 flex items-center justify-center font-semibold text-[11px] md:text-xs text-ink/75 pointer-events-none font-display tracking-wider transition-opacity duration-300 ${
            isReady ? 'opacity-100' : 'opacity-0'
          }`}
        >
          VS
        </div>

        <ContenderCard
          corner="green"
          competitor={battle.green}
          percentage={percentages.green}
          userVote={userVote}
          isReady={isReady}
          isActive={isActive}
          onVote={() => onVote('green')}
          onInspect={openCornerLightbox('green')}
        />
      </div>

      <footer className="stage-contest-footer battle-stage-footer">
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

        <Link
          href={`/contest/${targetContestId}?from=battles`}
          onMouseEnter={() => {
            void prefetchContestById(targetContestId);
          }}
          onFocus={() => {
            void prefetchContestById(targetContestId);
          }}
          onTouchStart={() => {
            void prefetchContestById(targetContestId);
          }}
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

export function EndOfBattleFeedSlide({
  onScrollToTop,
  onResetFilters,
}: {
  onScrollToTop: () => void;
  onResetFilters?: () => void;
}) {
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
