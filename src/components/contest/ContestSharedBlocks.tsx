"use client";

import React, { useState, useEffect, useRef, useId } from 'react';
import Image from 'next/image';
import {
  Bookmark,
  Share2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ShoppingBag,
  Globe,
  Calendar,
  Users,
  Check,
  X,
  MoreHorizontal,
  Sparkles,
} from 'lucide-react';
import type { Contest, ContestSponsor, ContestStage, ContestRuleSection } from '@/services/contestService';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { useCohesiveImageGroup } from '@/hooks/useCohesiveImageGroup';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';

export const DEFAULT_RULES_SECTIONS: ContestRuleSection[] = [
  {
    title: 'Eligibility',
    body: 'Open to registered creators and photographers worldwide. All experience levels are welcome to submit original work.',
  },
  {
    title: 'Submission Standards',
    body: 'Upload high-resolution original files (JPG/PNG) that match the contest theme. No intrusive watermarks or misleading composites.',
  },
  {
    title: 'Stages & Schedule',
    body: 'After registration closes, approved entries advance through three community voting stages until the Top 10 leaderboard is finalized.',
  },
  {
    title: 'Community Voting',
    body: 'Entries compete in balanced 4-card groups inside the Feed tab, weighted by Opinion Net Trust Index for fair ranking.',
  },
  {
    title: 'Disqualification',
    body: 'Plagiarism, uncredited third-party photography, undisclosed AI generation, or vote manipulation results in immediate removal.',
  },
];

export const DEFAULT_QUICK_RULES: string[] = [
  'Original photography and creative work only',
  'Maximum 1 submission per participant',
  'No intrusive watermarks or extreme filters',
  'Ranked through 3 community voting stages',
];

const DEFAULT_FALLBACK_COVER = '/img/contests/tennis_court.jpg';

export function formatShortDate(dateStr?: string | null): string {
  if (!dateStr) return 'TBD';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'TBD';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateRange(start?: string | null, end?: string | null): string {
  if (!start && !end) return 'Open schedule';
  if (start && end) {
    const d1 = new Date(start);
    const d2 = new Date(end);
    if (!Number.isNaN(d1.getTime()) && !Number.isNaN(d2.getTime())) {
      const sameYear = d1.getFullYear() === d2.getFullYear();
      const s1 = d1.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        ...(sameYear ? {} : { year: 'numeric' }),
      });
      const s2 = d2.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      return `${s1} – ${s2}`;
    }
  }
  return start ? `From ${formatShortDate(start)}` : `Until ${formatShortDate(end)}`;
}

export function getContestGalleryPhotos(contest: Contest, extraFallback?: string): string[] {
  const rawList: string[] = [];
  if (contest.gallery_photos && contest.gallery_photos.length > 0) {
    rawList.push(...contest.gallery_photos);
  }
  if (contest.cover_url) {
    rawList.unshift(contest.cover_url);
  }
  if (extraFallback) {
    rawList.push(extraFallback);
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    const resolved = resolveImageUrl(item, 'contests');
    if (resolved && !seen.has(resolved)) {
      seen.add(resolved);
      deduped.push(resolved);
    }
    if (deduped.length >= 4) break;
  }

  if (deduped.length === 0) {
    return [DEFAULT_FALLBACK_COVER];
  }
  return deduped;
}

export function getContestTags(contest: Contest): string[] {
  if (contest.tags && contest.tags.length > 0) {
    return contest.tags.slice(0, 6);
  }
  const derived: string[] = [];
  if (contest.categories?.name) derived.push(contest.categories.name);
  if (contest.type === 'eternal') derived.push('Hall of Fame');
  else if (contest.type === 'race') derived.push('Race');
  else derived.push('Contest');
  return derived;
}

export function getContestStages(contest: Contest): ContestStage[] {
  if (contest.stages && contest.stages.length > 0) {
    return contest.stages;
  }

  const isCompleted = contest.status === 'completed';
  const isVoting = contest.status === 'active' || (contest.status as string) === 'voting';

  const vStart = contest.voting_start ? new Date(contest.voting_start) : null;
  const vEnd = contest.voting_end ? new Date(contest.voting_end) : null;

  if (vStart && vEnd && !Number.isNaN(vStart.getTime()) && !Number.isNaN(vEnd.getTime())) {
    const totalMs = Math.max(vEnd.getTime() - vStart.getTime(), 3 * 86400_000);
    const s1End = new Date(vStart.getTime() + totalMs / 3);
    const s2End = new Date(vStart.getTime() + (totalMs * 2) / 3);
    const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return [
      {
        name: 'Stage 1 · Qualifiers',
        dateRange: `${fmt(vStart)} – ${fmt(s1End)}`,
        status: isCompleted ? 'done' : isVoting ? 'active' : 'upcoming',
      },
      {
        name: 'Stage 2 · Semifinals',
        dateRange: `${fmt(s1End)} – ${fmt(s2End)}`,
        status: isCompleted ? 'done' : 'upcoming',
      },
      {
        name: 'Stage 3 · Final Round',
        dateRange: `${fmt(s2End)} – ${fmt(vEnd)}`,
        status: isCompleted ? 'done' : 'upcoming',
      },
    ];
  }

  return [
    {
      name: 'Stage 1 · Qualifiers',
      dateRange: 'First voting week',
      status: isCompleted ? 'done' : isVoting ? 'active' : 'upcoming',
    },
    {
      name: 'Stage 2 · Semifinals',
      dateRange: 'Second voting week',
      status: isCompleted ? 'done' : 'upcoming',
    },
    {
      name: 'Stage 3 · Final Round',
      dateRange: 'Final 5 days',
      status: isCompleted ? 'done' : 'upcoming',
    },
  ];
}

export function getSanitizedQuickRules(contest: Contest): string[] {
  const prizeRegex = /prize|award|cash|usd|\$|приз|наград/i;
  if (contest.quickRules && contest.quickRules.length > 0) {
    const clean = contest.quickRules.filter((r) => !prizeRegex.test(r)).slice(0, 4);
    if (clean.length > 0) return clean;
  }
  if (contest.rules && contest.rules.trim()) {
    const split = contest.rules
      .split(/\n+/)
      .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((line) => line.length > 0 && !prizeRegex.test(line));
    if (split.length > 0) return split.slice(0, 4);
  }
  return DEFAULT_QUICK_RULES;
}

export function getSanitizedRulesSections(contest: Contest): ContestRuleSection[] {
  const prizeRegex = /prize|award|приз|наград/i;
  if (contest.rulesSections && contest.rulesSections.length > 0) {
    const clean = contest.rulesSections.filter((s) => !prizeRegex.test(s.title));
    if (clean.length > 0) return clean;
  }
  return DEFAULT_RULES_SECTIONS;
}

/* ── 1–4 Reference Photo Showcase Gallery ────────────────────────────────── */
export interface ContestMediaGalleryProps {
  photos: string[];
  title: string;
  aspectClass?: string;
}

export function ContestMediaGallery({
  photos,
  title,
  aspectClass = 'aspect-[4/3] sm:aspect-[16/10]',
}: ContestMediaGalleryProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const safePhotos = photos.length > 0 ? photos.slice(0, 4) : [DEFAULT_FALLBACK_COVER];
  const current = safePhotos[activeIndex] || safePhotos[0];
  const hasMultiple = safePhotos.length > 1;
  const { ready: galleryReady } = useCohesiveImageGroup(safePhotos, { timeoutMs: 1350 });

  const handlePrev = () => {
    setActiveIndex((prev) => (prev > 0 ? prev - 1 : safePhotos.length - 1));
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev < safePhotos.length - 1 ? prev + 1 : 0));
  };

  return (
    <div className="space-y-2.5 sm:space-y-3">
      {/* Main Reference Photo */}
      <div
        className={`relative w-full ${aspectClass} rounded-2xl overflow-hidden bg-surface border border-line group select-none`}
      >
        {!galleryReady && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface">
            <LoadingSpinner size="md" />
          </div>
        )}

        <Image
          key={current}
          src={current}
          alt={`${title} reference ${activeIndex + 1}`}
          fill
          priority
          unoptimized={shouldBeUnoptimized(current)}
          sizes="(max-width: 1024px) 100vw, 680px"
          className={`object-cover transition-opacity duration-300 ease-out ${
            galleryReady ? 'opacity-100' : 'opacity-0'
          }`}
          referrerPolicy="no-referrer"
        />

        {hasMultiple && galleryReady && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-bg/70 hover:bg-bg/90 text-ink border border-white/15 backdrop-blur-md flex items-center justify-center transition-all opacity-90 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
            >
              <ChevronLeft size={18} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-bg/70 hover:bg-bg/90 text-ink border border-white/15 backdrop-blur-md flex items-center justify-center transition-all opacity-90 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
            >
              <ChevronRight size={18} strokeWidth={2.2} />
            </button>

            <div className="absolute bottom-3 right-3 z-10 px-2.5 py-1 rounded-full bg-bg/75 border border-white/12 backdrop-blur-md text-[11px] font-semibold text-ink tabular-nums">
              {activeIndex + 1} / {safePhotos.length}
            </div>
          </>
        )}
      </div>

      {/* 2–4 Thumbnail Selector Strip (revealed simultaneously with the main photo) */}
      {hasMultiple && (
        <div
          className={`grid gap-2 sm:gap-2.5 transition-opacity duration-300 ease-out ${
            galleryReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
          } ${
            safePhotos.length === 2
              ? 'grid-cols-2'
              : safePhotos.length === 3
              ? 'grid-cols-3'
              : 'grid-cols-4'
          }`}
          role="tablist"
          aria-label="Contest reference photos"
        >
          {safePhotos.map((src, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${src}-${idx}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveIndex(idx)}
                className={`relative aspect-[16/10] rounded-xl overflow-hidden bg-surface border transition-all cursor-pointer ${
                  isActive
                    ? 'border-accent ring-1 ring-accent/70 opacity-100'
                    : 'border-line opacity-65 hover:opacity-100 hover:border-line-strong'
                }`}
              >
                <Image
                  src={src}
                  alt={`${title} thumbnail ${idx + 1}`}
                  fill
                  unoptimized={shouldBeUnoptimized(src)}
                  sizes="160px"
                  className="object-cover"
                  referrerPolicy="no-referrer"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ── Top-Right Detail Panel Actions (Save + Share + Optional Manage) ─────── */
export interface ContestDetailActionsProps {
  isSaved: boolean;
  onToggleSave: () => void;
  onShare: () => void;
  onManage?: () => void;
}

export function ContestDetailActions({
  isSaved,
  onToggleSave,
  onShare,
  onManage,
}: ContestDetailActionsProps) {
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={onToggleSave}
        aria-label={isSaved ? 'Remove from saved' : 'Save contest'}
        title={isSaved ? 'Saved' : 'Save'}
        className={`grid h-9 w-9 place-items-center rounded-full border transition-colors cursor-pointer ${
          isSaved
            ? 'border-accent/60 bg-accent/15 text-accent'
            : 'border-line bg-bg/70 text-muted hover:text-ink hover:border-line-strong'
        }`}
      >
        <Bookmark size={16} strokeWidth={2.1} className={isSaved ? 'fill-accent' : ''} />
      </button>

      <button
        type="button"
        onClick={onShare}
        aria-label="Share contest"
        title="Share"
        className="grid h-9 w-9 place-items-center rounded-full border border-line bg-bg/70 text-muted hover:text-ink hover:border-line-strong transition-colors cursor-pointer"
      >
        <Share2 size={16} strokeWidth={2.1} />
      </button>

      {onManage && (
        <button
          type="button"
          onClick={onManage}
          aria-label="Manage contest"
          title="Manage"
          className="grid h-9 w-9 place-items-center rounded-full border border-line bg-bg/70 text-muted hover:text-ink hover:border-line-strong transition-colors cursor-pointer"
        >
          <MoreHorizontal size={16} strokeWidth={2.1} />
        </button>
      )}
    </div>
  );
}

/* ── Tags Row ────────────────────────────────────────────────────────────── */
export function ContestTagsRow({ tags }: { tags: string[] }) {
  if (!tags || tags.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <span
          key={tag}
          className="px-2.5 py-1 rounded-md bg-bg/80 border border-line text-[11px] font-medium text-muted"
        >
          #{tag.replace(/^#/, '')}
        </span>
      ))}
    </div>
  );
}

/* ── Participants + Dates + 3-Stage Schedule Block ───────────────────────── */
export interface ContestTimelineBlockProps {
  contest: Contest;
  entriesCount: number;
  showStages?: boolean;
  dateLabel?: string;
}

export function ContestTimelineBlock({
  contest,
  entriesCount,
  showStages = true,
  dateLabel,
}: ContestTimelineBlockProps) {
  const maxCap = contest.max_participants;
  const fillPct = maxCap
    ? Math.min(100, Math.max(entriesCount > 0 ? 6 : 0, Math.round((entriesCount / maxCap) * 100)))
    : 100;

  const isCompleted = contest.status === 'completed';
  const resolvedDateLabel =
    dateLabel || (isCompleted ? 'Contest dates' : 'Registration');
  const dateRangeText = isCompleted
    ? formatDateRange(contest.registration_start || contest.voting_start, contest.voting_end || contest.registration_end)
    : formatDateRange(contest.registration_start, contest.registration_end);

  const stages = showStages ? getContestStages(contest) : [];

  return (
    <div className="space-y-3">
      {/* Participants + Registration/Contest Dates */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-bg/80 border border-line p-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
              <Users size={13} className="text-accent" />
              Participants
            </span>
            <span className="text-sm sm:text-base font-bold text-ink font-display tabular-nums">
              {entriesCount}
              {maxCap ? <span className="text-muted font-sans font-medium text-xs"> / {maxCap}</span> : null}
            </span>
          </div>
          {maxCap ? (
            <div className="w-full h-1.5 bg-surface-2 rounded-full overflow-hidden mt-2.5">
              <div
                className="h-full bg-accent rounded-full transition-all duration-500"
                style={{ width: `${fillPct}%` }}
              />
            </div>
          ) : (
            <p className="text-[11px] text-faint mt-2">Open capacity</p>
          )}
        </div>

        <div className="rounded-xl bg-bg/80 border border-line p-3.5 flex flex-col justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
            <Calendar size={13} className="text-accent" />
            {resolvedDateLabel}
          </span>
          <p className="text-xs sm:text-[13px] font-semibold text-ink mt-1.5 tabular-nums">
            {dateRangeText}
          </p>
        </div>
      </div>

      {/* 3-Stage Competition Schedule */}
      {showStages && stages.length > 0 && (
        <div className="rounded-xl bg-bg/80 border border-line p-3.5 space-y-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Competition stages
          </div>
          <div className="space-y-2">
            {stages.map((stage, idx) => {
              const isActive = stage.status === 'active';
              const isDone = stage.status === 'done';
              return (
                <div
                  key={`${stage.name}-${idx}`}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isActive
                          ? 'bg-accent ring-4 ring-accent/20'
                          : isDone
                          ? 'bg-muted/60'
                          : 'border border-line-strong bg-transparent'
                      }`}
                    />
                    <span
                      className={`truncate ${
                        isActive
                          ? 'text-ink font-semibold'
                          : isDone
                          ? 'text-muted'
                          : 'text-ink/80'
                      }`}
                    >
                      {stage.name}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 tabular-nums text-[11px] ${
                      isActive ? 'text-accent font-semibold' : 'text-faint'
                    }`}
                  >
                    {stage.dateRange}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Sponsors & Partners Block ───────────────────────────────────────────── */
export function ContestSponsorsBlock({
  sponsors,
  compact = false,
}: {
  sponsors?: ContestSponsor[];
  compact?: boolean;
}) {
  if (!sponsors || sponsors.length === 0) return null;

  return (
    <div className="rounded-xl bg-bg/80 border border-line p-3.5 sm:p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent flex items-center gap-1.5">
          <Sparkles size={12} />
          {sponsors.length > 1 ? 'Official sponsors' : 'Official sponsor'}
        </span>
      </div>

      <div className="space-y-3 divide-y divide-line/70">
        {sponsors.map((sponsor, idx) => (
          <div key={`${sponsor.name}-${idx}`} className={idx > 0 ? 'pt-3 space-y-2' : 'space-y-2'}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-ink font-display leading-snug">
                  {sponsor.name}
                </h3>
                {sponsor.tagline && !compact && (
                  <p className="text-xs text-muted mt-0.5 leading-relaxed">{sponsor.tagline}</p>
                )}
              </div>

              {sponsor.website && (
                <a
                  href={sponsor.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface hover:bg-surface-2 border border-line hover:border-accent/50 text-[11px] font-semibold text-ink transition-colors"
                >
                  <Globe size={12} className="text-accent" />
                  <span>Website</span>
                  <ExternalLink size={11} className="text-muted" />
                </a>
              )}
            </div>

            {sponsor.products && sponsor.products.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {sponsor.products.map((prod, pIdx) => (
                  <a
                    key={`${prod.label}-${pIdx}`}
                    href={prod.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface/80 hover:bg-surface-2 border border-line/80 hover:border-accent/45 text-[11px] font-medium text-ink/90 transition-colors"
                  >
                    <ShoppingBag size={11} className="text-accent shrink-0" />
                    <span>{prod.label}</span>
                    <ExternalLink size={10} className="text-muted shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Detailed Rules Sheet / Modal (Zero Prize Copy) ──────────────────────── */
export interface DetailedRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  rulesSections: ContestRuleSection[];
  contestTitle: string;
}

export function DetailedRulesModal({
  isOpen,
  onClose,
  rulesSections,
  contestTitle,
}: DetailedRulesModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const touchCurrentY = useRef<number | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        const dialog = sheetRef.current;
        if (!dialog) return;
        const focusable = dialog.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const firstElement = focusable[0];
        const lastElement = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, onClose]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchCurrentY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = () => {
    if (touchStartY.current !== null && touchCurrentY.current !== null) {
      if (touchCurrentY.current - touchStartY.current > 60) {
        onClose();
      }
    }
    touchStartY.current = null;
    touchCurrentY.current = null;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4 font-sans">
      <div
        className="fixed inset-0 bg-scrim backdrop-blur-xs transition-opacity animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-lg bg-surface-2 border-t border-x md:border border-line rounded-t-3xl md:rounded-2xl shadow-2xl z-50 flex flex-col max-h-[85vh] animate-slide-up outline-none text-ink"
        tabIndex={-1}
      >
        <div
          className="pt-3 pb-2 cursor-grab active:cursor-grabbing touch-none select-none md:hidden"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          aria-hidden="true"
        >
          <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto" />
        </div>

        <div className="px-5 pb-3.5 pt-2 md:pt-5 flex items-center justify-between border-b border-line">
          <div className="min-w-0 pr-3">
            <h2 id={titleId} className="text-base sm:text-lg font-bold tracking-tight text-ink font-display">
              Detailed Rules
            </h2>
            <p className="text-xs text-muted truncate">{contestTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close detailed rules"
            className="w-9 h-9 rounded-full bg-surface hover:bg-surface-2 text-muted hover:text-ink flex items-center justify-center transition-colors border border-line shrink-0 cursor-pointer"
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>

        <div className="px-5 pt-4 pb-20 md:pb-6 overflow-y-auto space-y-5 text-sm">
          {rulesSections.map((section, idx) => (
            <div key={idx} className="space-y-1.5">
              <h3 className="font-bold text-ink text-sm sm:text-base tracking-wide font-display">
                {section.title}
              </h3>
              <p className="text-muted text-xs sm:text-sm leading-relaxed">
                {section.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Toast Banner Helper ─────────────────────────────────────────────────── */
export function ContestToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 lg:top-20 left-1/2 -translate-x-1/2 z-[95] bg-surface-2 border border-accent/60 text-ink text-xs font-semibold px-4 py-2 rounded-full shadow-xl flex items-center gap-2 animate-fade-in whitespace-nowrap pointer-events-none"
    >
      <Check size={14} className="text-accent" strokeWidth={3} />
      <span>{message}</span>
    </div>
  );
}
