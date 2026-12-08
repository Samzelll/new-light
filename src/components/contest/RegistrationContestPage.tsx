"use client";

import React, { useState, useEffect, useRef, useId } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Share2, X, Check, AlertCircle } from 'lucide-react';
import type { Contest } from '@/services/contestService';
import type { Participant } from '@/services/participantService';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { LazyImage } from '@/components/common/LazyImage';
import { PageHeader } from '@/components/layout/PageHeader';

const DEFAULT_RULES_SECTIONS = [
  {
    title: 'Who can join',
    body: 'Open to all registered creators and photographers worldwide. All experience levels are welcome.',
  },
  {
    title: 'Entry requirements',
    body: 'Submit original work adhering to the contest topic. High-resolution files (JPG/PNG) with minimal compression.',
  },
  {
    title: 'Timeline',
    body: 'Applications remain open until the registration deadline. Community voting begins immediately after registration closes.',
  },
  {
    title: 'Voting',
    body: 'Community 1v1 battle match-ups with Trust Index weighting to ensure fair and tamper-proof evaluation.',
  },
  {
    title: 'Not allowed',
    body: 'Plagiarism, uncredited third-party assets, deceptive AI generation without disclosure, or offensive material.',
  },
];

const DEFAULT_QUICK_RULES = [
  'Original photography and submissions only',
  'Maximum 1 entry per verified participant',
  'No intrusive watermarks or extreme filters',
  'Winner determined by community Trust Index',
];

export interface QuickFactsProps {
  spotsLeft: number | string;
  daysLeft: number;
  isDeadlinePassed: boolean;
}

export function QuickFacts({ spotsLeft, daysLeft, isDeadlinePassed }: QuickFactsProps) {
  return (
    <div className="grid grid-cols-2 card-gap my-3.5 md:my-5" role="region" aria-label="Contest quick facts">
      <div className="bg-surface lg:bg-bg border border-line rounded-2xl p-3 text-center flex flex-col items-center justify-center">
        <span className="text-base sm:text-lg font-bold text-ink tracking-tight font-display tabular-nums">
          {spotsLeft}
        </span>
        <span className="text-[11px] font-semibold text-muted uppercase tracking-wider mt-0.5">
          Spots left
        </span>
      </div>

      <div className="bg-surface lg:bg-bg border border-line rounded-2xl p-3 text-center flex flex-col items-center justify-center">
        <span
          className={`text-base sm:text-lg font-bold tracking-tight font-display tabular-nums ${
            isDeadlinePassed ? 'text-danger' : 'text-ink'
          }`}
        >
          {isDeadlinePassed ? '0d' : `${daysLeft}d`}
        </span>
        <span className="text-[11px] font-semibold text-muted uppercase tracking-wider mt-0.5">
          {isDeadlinePassed ? 'Closed' : 'To apply'}
        </span>
      </div>
    </div>
  );
}

export interface RulesSheetProps {
  isOpen: boolean;
  onClose: () => void;
  rulesSections: { title: string; body: string }[];
  contestTitle: string;
}

export function RulesSheet({ isOpen, onClose, rulesSections, contestTitle }: RulesSheetProps) {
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
    const timer = setTimeout(() => {
      const closeBtn = sheetRef.current?.querySelector<HTMLElement>('button');
      closeBtn?.focus();
    }, 50);

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
      clearTimeout(timer);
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
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 font-sans">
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
        className="relative w-full max-w-lg bg-surface-2 border-t border-x md:border border-line rounded-t-3xl md:rounded-2xl shadow-2xl z-50 flex flex-col max-h-[85vh] animate-slide-up outline-none focus-visible:ring-2 focus-visible:ring-accent text-ink"
        tabIndex={-1}
      >
        {/* Drag handle on mobile only */}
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
              Rules &amp; Conditions
            </h2>
            <p className="text-xs text-muted truncate">{contestTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rules sheet"
            className="w-9 h-9 rounded-full bg-surface hover:bg-surface-2 text-muted hover:text-ink flex items-center justify-center transition-colors border border-line shrink-0"
          >
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>

        <div className="px-5 pt-4 pb-24 md:pb-6 overflow-y-auto space-y-5 text-sm">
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

export interface ContestPageProps {
  contest: Contest;
  participants?: Participant[];
  userHasApplied?: boolean;
}

export function ContestPage({ contest, participants = [], userHasApplied = false }: ContestPageProps) {
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const rulesTriggerRef = useRef<HTMLButtonElement>(null);

  const capacity = contest.max_participants;
  const entriesCount = participants.length;
  const spotsLeft =
    capacity !== null && capacity !== undefined ? Math.max(0, capacity - entriesCount) : 'Open';
  const isContestFull = typeof spotsLeft === 'number' && spotsLeft <= 0;

  const now = new Date();
  const deadline = contest.registration_end ? new Date(contest.registration_end) : null;
  let daysLeft = 0;
  let isDeadlinePassed = false;
  if (deadline) {
    const diffMs = deadline.getTime() - now.getTime();
    if (diffMs <= 0) {
      isDeadlinePassed = true;
      daysLeft = 0;
    } else {
      daysLeft = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    }
  }

  const quickRules =
    contest.quickRules && contest.quickRules.length >= 3
      ? contest.quickRules.slice(0, 5)
      : DEFAULT_QUICK_RULES;
  const rulesSections =
    contest.rulesSections && contest.rulesSections.length > 0
      ? contest.rulesSections.filter((s) => !/prize|award|приз/i.test(s.title))
      : DEFAULT_RULES_SECTIONS;

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const shareData = {
      title: contest.title,
      text: contest.description || `Register for ${contest.title} on Opinion Net!`,
      url,
    };

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err: unknown) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setShareToast('Link copied to clipboard');
        setTimeout(() => setShareToast(null), 3000);
      }
    } catch {
      setShareToast('Failed to copy link');
      setTimeout(() => setShareToast(null), 2500);
    }
  };

  const handleCloseRules = () => {
    setIsRulesOpen(false);
    setTimeout(() => {
      rulesTriggerRef.current?.focus();
    }, 50);
  };

  const isRegisterDisabled = isContestFull || isDeadlinePassed || userHasApplied;
  let registerButtonLabel = 'Register entry';
  let registerDisabledReason = '';

  if (userHasApplied) {
    registerButtonLabel = 'Entry Submitted ✓';
  } else if (isContestFull) {
    registerButtonLabel = 'Registration Closed';
    registerDisabledReason = 'Contest is full (All spots taken)';
  } else if (isDeadlinePassed) {
    registerButtonLabel = 'Registration Closed';
    registerDisabledReason = 'Deadline has passed';
  }

  const coverUrl = contest.cover_url
    ? resolveImageUrl(contest.cover_url, 'contests')
    : '/img/contests/tennis_balls.jpg';

  const participantPhotos = participants
    .map((p) => {
      const rawPhoto = p.submission_data?.photos?.[0];
      const photo = rawPhoto ? resolveImageUrl(rawPhoto, 'submissions') : null;
      return {
        id: p.id,
        name: p.submission_data?.name || 'Entry',
        photo: photo || null,
      };
    })
    .filter((p) => Boolean(p.photo));

  const renderRegisterCta = () => (
    <div className="flex flex-col items-center gap-2 w-full">
      {isRegisterDisabled && registerDisabledReason && (
        <span className="text-xs font-semibold text-danger flex items-center gap-1.5">
          <AlertCircle size={13} />
          {registerDisabledReason}
        </span>
      )}

      {isRegisterDisabled ? (
        <button
          type="button"
          disabled
          className="w-full py-3.5 px-6 rounded-xl font-semibold text-sm sm:text-base bg-surface-2 text-faint cursor-not-allowed border border-line text-center"
        >
          {registerButtonLabel}
        </button>
      ) : (
        <Link
          href={`/apply/${contest.id}`}
          className="w-full py-3.5 px-6 rounded-xl font-semibold text-sm sm:text-base bg-accent-solid hover:bg-accent-hover text-white transition-all shadow-lg active:scale-[0.99] text-center flex items-center justify-center"
        >
          {registerButtonLabel}
        </Link>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-ink font-sans pb-28 lg:pb-16">
      <PageHeader
        backHref="/"
        overlay
        actions={
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share contest"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line/60 bg-bg/70 text-ink backdrop-blur-md transition-colors hover:bg-surface lg:border-line lg:bg-surface lg:backdrop-blur-none"
          >
            <Share2 size={17} strokeWidth={2.2} />
          </button>
        }
      />

      {shareToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 lg:top-20 left-1/2 -translate-x-1/2 z-[70] bg-surface-2 border border-accent text-ink text-xs font-semibold px-4 py-2 rounded-full shadow-xl flex items-center gap-2 animate-fade-in whitespace-nowrap"
        >
          <Check size={14} className="text-accent" strokeWidth={3} />
          <span>{shareToast}</span>
        </div>
      )}

      {/* Dual-Mode Layout: Mobile single-column edge-to-edge cover → Desktop 12-col editorial showcase */}
      <main className="mx-auto w-full lg:max-w-[1280px] lg:px-[var(--edge-pad)] lg:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 card-gap lg:gap-8 lg:items-start">
          {/* ── LEFT: Hero Cover + Entries Gallery on Desktop ── */}
          <div className="lg:col-span-6 space-y-6">
            <div className="relative w-full h-56 sm:h-64 lg:h-auto lg:aspect-[16/10] bg-surface overflow-hidden lg:rounded-2xl lg:border lg:border-line">
              <Image
                src={coverUrl}
                alt={contest.title}
                fill
                sizes="(max-width: 1024px) 100vw, 640px"
                className="object-cover"
                priority
                unoptimized={shouldBeUnoptimized(coverUrl)}
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-bg lg:from-black/15 lg:to-black/40 pointer-events-none" />
            </div>

            {/* Desktop Entries Gallery under cover */}
            {entriesCount > 0 && (
              <section className="hidden lg:block space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">
                    Current Entries ({entriesCount})
                  </h2>
                </div>
                <div className="grid grid-cols-4 card-gap">
                  {participantPhotos.length > 0
                    ? participantPhotos.slice(0, 8).map((entry, idx) => (
                        <div
                          key={entry.id}
                          className="relative aspect-square rounded-xl overflow-hidden border border-line bg-surface group"
                          title={entry.name}
                        >
                          <LazyImage
                            src={entry.photo!}
                            alt={entry.name}
                            fill
                            priority={idx < 4}
                            sizes="150px"
                            className="object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        </div>
                      ))
                    : participants.slice(0, 8).map((p, idx) => (
                        <div
                          key={p.id}
                          className="aspect-square rounded-xl border border-line bg-surface flex items-center justify-center text-muted text-sm font-semibold"
                        >
                          #{idx + 1}
                        </div>
                      ))}
                </div>
              </section>
            )}
          </div>

          {/* ── RIGHT: Registration Panel (Sticky on Desktop) ── */}
          <div className="lg:col-span-6 lg-sticky relative -mt-5 lg:mt-0 z-10 page-edge-pad lg:p-7 lg:rounded-2xl lg:bg-surface lg:border lg:border-line">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
              Registration open · {contest.categories?.name || 'Featured Contest'}
            </p>

            <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-bold tracking-tight text-ink mt-2 leading-tight font-display">
              {contest.title}
            </h1>

            <p className="text-muted text-sm leading-relaxed mt-2.5">
              {contest.description ||
                'Open registration phase. Submit your best entry and compete in community-judged match-ups.'}
            </p>

            <QuickFacts
              spotsLeft={spotsLeft}
              daysLeft={daysLeft}
              isDeadlinePassed={isDeadlinePassed}
            />

            {/* Quick Rules */}
            <div className="mt-2 space-y-2.5">
              <div className="space-y-2.5">
                {quickRules.map((rule, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-ink/90">
                    <span
                      aria-hidden="true"
                      className="w-5 h-5 rounded-full bg-accent/15 border border-accent/40 text-accent font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums"
                    >
                      {idx + 1}
                    </span>
                    <span className="leading-snug">{rule}</span>
                  </div>
                ))}
              </div>

              <div className="pt-1">
                <button
                  ref={rulesTriggerRef}
                  type="button"
                  onClick={() => setIsRulesOpen(true)}
                  className="text-xs sm:text-sm text-accent hover:text-accent-soft font-semibold inline-flex items-center gap-1 rounded-md transition-colors group cursor-pointer"
                >
                  <span>Show full rules and conditions</span>
                  <span className="text-base leading-none group-hover:translate-x-0.5 transition-transform">›</span>
                </button>
              </div>
            </div>

            {/* Desktop Inline Primary CTA */}
            <div className="hidden lg:block mt-6 pt-5 border-t border-line">
              {renderRegisterCta()}
            </div>

            {/* Mobile Entries Horizontal Strip */}
            {entriesCount > 0 && (
              <div className="mt-6 pt-4 border-t border-line lg:hidden">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Current Entries ({entriesCount})
                  </span>
                </div>
                <div
                  className="flex gap-2.5 overflow-x-auto pb-2 scrollbar-none"
                  tabIndex={0}
                  aria-label="Contest entries thumbnails"
                >
                  {participantPhotos.length > 0
                    ? participantPhotos.map((entry, idx) => (
                        <div
                          key={entry.id}
                          className="relative w-16 h-16 rounded-xl overflow-hidden shrink-0 border border-line bg-surface"
                          title={entry.name}
                        >
                          <LazyImage
                            src={entry.photo!}
                            alt={entry.name}
                            fill
                            priority={idx < 4}
                            sizes="64px"
                            className="object-cover"
                          />
                        </div>
                      ))
                    : participants.map((p, idx) => (
                        <div
                          key={p.id}
                          className="w-16 h-16 rounded-xl shrink-0 border border-line bg-surface flex items-center justify-center text-muted text-xs font-bold"
                        >
                          #{idx + 1}
                        </div>
                      ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      <RulesSheet
        isOpen={isRulesOpen}
        onClose={handleCloseRules}
        rulesSections={rulesSections}
        contestTitle={contest.title}
      />

      {/* Mobile-only Sticky Bottom CTA */}
      <div className="fixed bottom-0 inset-x-0 p-4 pb-safe bg-gradient-to-t from-bg via-bg/95 to-transparent z-[60] pointer-events-none lg:hidden">
        <div className="pointer-events-auto mx-auto max-w-lg">
          {renderRegisterCta()}
        </div>
      </div>
    </div>
  );
}

export default ContestPage;
