"use client";

import React, { useState, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { Trophy, Award, Medal, ChevronRight, Share2 } from 'lucide-react';
import type { Contest } from '@/services/contestService';
import type { Participant } from '@/services/participantService';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { useCohesiveImageGroup } from '@/hooks/useCohesiveImageGroup';
import { PageHeader } from '@/components/layout/PageHeader';
import type { MainTab } from '@/components/layout/AppHeader';
import type { ContestParticipantModalProps } from '@/components/contest/ContestParticipantModal';
import {
  ContestMediaGallery,
  ContestDetailActions,
  ContestTagsRow,
  ContestTimelineBlock,
  ContestSponsorsBlock,
  DetailedRulesModal,
  ContestToast,
  getContestGalleryPhotos,
  getContestTags,
  getSanitizedRulesSections,
} from '@/components/contest/ContestSharedBlocks';

const ContestParticipantModal = dynamic(
  () => import('@/components/contest/ContestParticipantModal').then((m) => m.ContestParticipantModal),
  { ssr: false }
);

const DEFAULT_FALLBACK_PHOTO = '/img/contests/photo_month.jpg';

export interface CompletedContestPageProps {
  contest: Contest;
  participants: Participant[];
  getParticipantVoteCount: (id: string) => number;
  getParticipantVotePercent: (id: string) => number;
  totalVotes: number;
  isSaved: boolean;
  onToggleSave: () => void;
  onShare: () => void;
  isCreator?: boolean;
  onOpenManage?: () => void;
  toastMessage?: string | null;
  activeTab?: MainTab;
  backHref?: string;
}

export function CompletedContestPage({
  contest,
  participants,
  getParticipantVoteCount,
  getParticipantVotePercent,
  totalVotes,
  isSaved,
  onToggleSave,
  onShare,
  isCreator = false,
  onOpenManage,
  toastMessage = null,
  activeTab = 'contests',
  backHref = '/',
}: CompletedContestPageProps) {
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [modalEntry, setModalEntry] = useState<ContestParticipantModalProps | null>(null);
  const rulesTriggerRef = useRef<HTMLButtonElement>(null);

  const galleryPhotos = getContestGalleryPhotos(contest, DEFAULT_FALLBACK_PHOTO);
  const tags = getContestTags(contest);
  const rulesSections = getSanitizedRulesSections(contest);

  // Rank entries strictly by vote count (descending), capped at Top 10
  const rankedTop10 = useMemo(() => {
    const sorted = [...participants].sort((a, b) => {
      const votesB = getParticipantVoteCount(b.id);
      const votesA = getParticipantVoteCount(a.id);
      if (votesB !== votesA) return votesB - votesA;
      return a.id.localeCompare(b.id);
    });

    return sorted.slice(0, 10).map((p, idx) => {
      const rank = idx + 1;
      const rawPhoto = p.submission_data?.photos?.[0];
      const photoUrl = rawPhoto ? resolveImageUrl(rawPhoto, 'submissions') : galleryPhotos[0];
      const allPhotos =
        p.submission_data?.photos && p.submission_data.photos.length > 0
          ? p.submission_data.photos.map((ph) => resolveImageUrl(ph, 'submissions'))
          : [photoUrl];
      const name =
        p.submission_data?.name ||
        p.profiles?.display_name ||
        p.profiles?.username ||
        `Finalist #${rank}`;
      const rawAuthor = p.profiles?.username || p.submission_data?.author || '';
      const authorHandle = rawAuthor
        ? rawAuthor.startsWith('@')
          ? rawAuthor
          : `@${rawAuthor}`
        : undefined;
      const votesCount = getParticipantVoteCount(p.id);
      const percent = getParticipantVotePercent(p.id);

      return {
        participant: p,
        rank,
        name,
        authorHandle,
        photoUrl,
        allPhotos,
        votesCount,
        percent,
      };
    });
  }, [participants, getParticipantVoteCount, getParticipantVotePercent, galleryPhotos]);

  const firstPlace = rankedTop10[0] || null;
  const secondPlace = rankedTop10[1] || null;
  const thirdPlace = rankedTop10[2] || null;
  const restTop10 = rankedTop10.slice(3, 10);

  const openEntryModal = (entry: (typeof rankedTop10)[number]) => {
    const p = entry.participant;
    setModalEntry({
      isOpen: true,
      onClose: () => setModalEntry(null),
      photoUrl: entry.photoUrl,
      photos: entry.allPhotos,
      title: entry.name,
      rank: entry.rank,
      totalParticipants: participants.length,
      contestTitle: contest.title,
      percentage: entry.percent,
      votesCount: entry.votesCount,
      author: entry.authorHandle,
      authorAvatar: p.profiles?.avatar_url
        ? resolveImageUrl(p.profiles.avatar_url, 'avatars')
        : undefined,
      authorBio: p.submission_data?.description || undefined,
      submissionDate: p.submitted_at ? new Date(p.submitted_at).toLocaleDateString() : undefined,
      socialLinks: p.submission_data?.social_links
        ? {
            instagram: p.submission_data.social_links.instagram,
            website: p.submission_data.social_links.website,
          }
        : undefined,
    });
  };

  const handleCloseRules = () => {
    setIsRulesOpen(false);
    setTimeout(() => rulesTriggerRef.current?.focus(), 50);
  };

  // Visual pedestal order: Left = #2 (medium), Center = #1 (tallest/largest), Right = #3 (smallest)
  const podiumSlots = useMemo(
    () =>
      [
        secondPlace ? { entry: secondPlace, slot: 2 as const } : null,
        firstPlace ? { entry: firstPlace, slot: 1 as const } : null,
        thirdPlace ? { entry: thirdPlace, slot: 3 as const } : null,
      ].filter(Boolean) as Array<{ entry: (typeof rankedTop10)[number]; slot: 1 | 2 | 3 }>,
    [firstPlace, secondPlace, thirdPlace]
  );

  const podiumPhotoUrls = useMemo(
    () => podiumSlots.map((slot) => slot.entry.photoUrl),
    [podiumSlots]
  );
  const { ready: podiumReady } = useCohesiveImageGroup(podiumPhotoUrls, {
    enabled: podiumPhotoUrls.length > 0,
    timeoutMs: 1400,
  });

  const restTop10PhotoUrls = useMemo(
    () => restTop10.map((entry) => entry.photoUrl),
    [restTop10]
  );
  const { ready: restReady } = useCohesiveImageGroup(restTop10PhotoUrls, {
    enabled: restTop10PhotoUrls.length > 0,
    timeoutMs: 1400,
  });

  return (
    <div className="min-h-screen bg-bg text-ink font-sans pb-16">
      <PageHeader backHref={backHref} activeTab={activeTab} />

      <ContestToast message={toastMessage} />

      <main className="mx-auto w-full max-w-[1320px] page-edge-pad py-4 sm:py-6 lg:py-8 space-y-8 sm:space-y-10">
        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* ── TOP OVERVIEW: REFERENCE PHOTO(S) + CONCISE COMPLETED BRIEF ─── */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 lg:items-start">
          <div className="lg:col-span-5">
            <ContestMediaGallery
              photos={galleryPhotos}
              title={contest.title}
              aspectClass="aspect-[16/10]"
            />
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-surface border border-line p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-muted pt-1">
                Completed · {contest.categories?.name || 'Archive'}
              </p>
              <ContestDetailActions
                isSaved={isSaved}
                onToggleSave={onToggleSave}
                onShare={onShare}
                onManage={isCreator ? onOpenManage : undefined}
              />
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink leading-tight font-display">
                {contest.title}
              </h1>
              {contest.description && (
                <p className="text-muted text-sm leading-relaxed">{contest.description}</p>
              )}
              <div className="pt-1">
                <ContestTagsRow tags={tags} />
              </div>
            </div>

            <ContestTimelineBlock
              contest={contest}
              entriesCount={participants.length}
              showStages={false}
              dateLabel="Contest dates"
            />

            <ContestSponsorsBlock sponsors={contest.sponsors} compact />

            <div className="flex items-center justify-between pt-1 border-t border-line/70">
              <button
                ref={rulesTriggerRef}
                type="button"
                onClick={() => setIsRulesOpen(true)}
                className="text-xs sm:text-sm text-accent hover:text-accent-soft font-semibold inline-flex items-center gap-1 transition-colors group cursor-pointer"
              >
                <span>Detailed Rules</span>
                <span className="text-base leading-none group-hover:translate-x-0.5 transition-transform">
                  ›
                </span>
              </button>

              {totalVotes > 0 && (
                <span className="text-xs text-muted tabular-nums">
                  {totalVotes.toLocaleString()} total votes cast
                </span>
              )}
            </div>
          </div>
        </section>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* ── WINNERS PODIUM (OLYMPIC PEDESTAL: #2 LEFT · #1 CENTER · #3 RIGHT) */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {podiumSlots.length > 0 && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
              <div>
                <p className="text-xs font-medium text-accent">Final Results</p>
                <h2 className="text-xl sm:text-2xl font-bold text-ink font-display mt-0.5">
                  Winners Podium
                </h2>
              </div>
              <button
                type="button"
                onClick={onShare}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-surface-2 hover:bg-surface border border-line hover:border-line-strong text-xs font-semibold text-ink transition-colors whitespace-nowrap cursor-pointer"
              >
                <Share2 size={14} className="text-accent" />
                <span>Share Results</span>
              </button>
            </div>

            <div className="relative max-w-5xl mx-auto pt-2">
              {!podiumReady && (
                <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                  <LoadingSpinner size="md" />
                </div>
              )}
              <div className="grid grid-cols-3 items-end gap-2 sm:gap-4 lg:gap-6">
                {podiumSlots.map(({ entry, slot }) => {
                  const isFirst = slot === 1;
                  const isSecond = slot === 2;

                  const frameAspect = isFirst
                    ? 'aspect-[3/4]'
                    : isSecond
                    ? 'aspect-[4/5]'
                    : 'aspect-square';

                  const pedestalHeight = isFirst
                    ? 'min-h-[82px] sm:min-h-[108px]'
                    : isSecond
                    ? 'min-h-[64px] sm:min-h-[82px]'
                    : 'min-h-[50px] sm:min-h-[64px]';

                  const rankAccent = isFirst
                    ? 'bg-accent text-on-accent'
                    : isSecond
                    ? 'bg-[#c4cbd4] text-[#131110]'
                    : 'bg-[#b5845d] text-[#131110]';

                  const cardBorder = isFirst
                    ? 'border-accent/80 ring-1 ring-accent/35 shadow-[0_18px_40px_-18px_rgba(196,165,116,0.35)]'
                    : isSecond
                    ? 'border-line-strong'
                    : 'border-line';

                  return (
                    <div
                      key={entry.participant.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openEntryModal(entry)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openEntryModal(entry);
                        }
                      }}
                      className={`group flex flex-col text-left rounded-2xl overflow-hidden bg-surface border transition-all duration-300 hover:-translate-y-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${cardBorder}`}
                    >
                      {/* Photo — all 3 winners reveal cohesively at the exact same moment */}
                      <div className={`relative w-full ${frameAspect} bg-surface-2 overflow-hidden`}>
                        <Image
                          src={entry.photoUrl}
                          alt={entry.name}
                          fill
                          priority={isFirst}
                          unoptimized={shouldBeUnoptimized(entry.photoUrl)}
                          sizes="(max-width: 640px) 33vw, 320px"
                          className={`object-cover group-hover:scale-105 transition-all duration-300 ease-out ${
                            podiumReady ? 'opacity-100' : 'opacity-0'
                          }`}
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/15 pointer-events-none" />

                      {/* Rank Badge */}
                      <div
                        className={`absolute top-2 left-2 sm:top-3 sm:left-3 h-6 sm:h-7 px-2 sm:px-2.5 rounded-full text-[11px] sm:text-xs font-bold flex items-center gap-1 shadow-md ${rankAccent}`}
                      >
                        {isFirst ? (
                          <Trophy size={12} strokeWidth={2.4} />
                        ) : isSecond ? (
                          <Award size={12} strokeWidth={2.4} />
                        ) : (
                          <Medal size={12} strokeWidth={2.4} />
                        )}
                        <span className="tabular-nums">#{slot}</span>
                      </div>

                      {/* Vote Share */}
                      <div className="absolute bottom-2 right-2 sm:bottom-3 sm:right-3 text-right">
                        <div
                          className={`font-display font-bold leading-none tabular-nums ${
                            isFirst
                              ? 'text-lg sm:text-2xl text-accent'
                              : 'text-sm sm:text-xl text-white'
                          }`}
                        >
                          {entry.percent}%
                        </div>
                      </div>
                    </div>

                    {/* Pedestal Base Info */}
                    <div
                      className={`p-2.5 sm:p-4 flex flex-col justify-between bg-surface ${pedestalHeight}`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`font-display font-bold text-ink truncate leading-snug ${
                            isFirst ? 'text-xs sm:text-base' : 'text-[11px] sm:text-sm'
                          }`}
                        >
                          {entry.name}
                        </div>
                        {entry.authorHandle && (
                          <Link
                            href={`/u/${encodeURIComponent(entry.authorHandle.replace(/^@/, ''))}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-block text-[10px] sm:text-xs text-muted hover:text-accent transition-colors truncate mt-0.5 max-w-full"
                          >
                            {entry.authorHandle}
                          </Link>
                        )}
                      </div>

                      <div className="text-[10px] sm:text-xs text-faint tabular-nums mt-2 pt-1.5 border-t border-line/60 flex items-center justify-between">
                        <span>{entry.votesCount.toLocaleString()} votes</span>
                        <span className="hidden sm:inline text-accent/90 font-semibold group-hover:translate-x-0.5 transition-transform">
                          View ›
                        </span>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* ── RANKS #4 – #10 LEADERBOARD (STRICTLY CAPPED AT TOP 10) ─────── */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {restTop10.length > 0 && (
          <section className="space-y-4 max-w-5xl mx-auto">
            <div className="flex items-baseline justify-between border-b border-line pb-2.5">
              <h2 className="text-lg sm:text-xl font-bold text-ink font-display">
                Top 4 – 10 Finalists
              </h2>
              <span className="text-xs text-muted tabular-nums">
                Showing top {rankedTop10.length} of {participants.length}
              </span>
            </div>

            <div className="divide-y divide-line">
              {restTop10.map((entry) => (
                <div
                  key={entry.participant.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openEntryModal(entry)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openEntryModal(entry);
                    }
                  }}
                  className="w-full hover:bg-surface/70 rounded-xl px-2 sm:px-3 py-3 flex items-center gap-3 sm:gap-4 text-left transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  {/* Rank Number */}
                  <div className="w-7 text-center shrink-0">
                    <span className="text-sm sm:text-base font-bold font-display tabular-nums text-muted group-hover:text-accent transition-colors">
                      {entry.rank}
                    </span>
                  </div>

                  {/* Thumbnail (cohesive reveal across ranks #4–#10) */}
                  <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 bg-surface-2 border border-line">
                    <Image
                      src={entry.photoUrl}
                      alt={entry.name}
                      fill
                      unoptimized={shouldBeUnoptimized(entry.photoUrl)}
                      sizes="64px"
                      className={`object-cover group-hover:scale-105 transition-all duration-300 ease-out ${
                        restReady ? 'opacity-100' : 'opacity-0'
                      }`}
                      referrerPolicy="no-referrer"
                    />
                  </div>

                  {/* Title, Author & Subtle Share Bar */}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm sm:text-[15px] font-bold text-ink truncate font-display">
                      {entry.name}
                    </div>
                    {entry.authorHandle && (
                      <Link
                        href={`/u/${encodeURIComponent(entry.authorHandle.replace(/^@/, ''))}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-block text-xs text-muted hover:text-accent transition-colors truncate mt-0.5 max-w-full"
                      >
                        {entry.authorHandle}
                      </Link>
                    )}
                    <div className="w-full max-w-xs h-1 bg-surface-2 rounded-full overflow-hidden mt-2">
                      <div
                        className="h-full bg-accent/80 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(4, entry.percent * 3))}%` }}
                      />
                    </div>
                  </div>

                  {/* Votes & Percentage */}
                  <div className="shrink-0 text-right flex items-center gap-2 sm:gap-3">
                    <div>
                      <div className="text-sm sm:text-base font-bold text-ink font-display tabular-nums leading-none">
                        {entry.percent}%
                      </div>
                      <div className="text-[11px] text-muted tabular-nums mt-1">
                        {entry.votesCount.toLocaleString()} votes
                      </div>
                    </div>
                    <ChevronRight
                      size={16}
                      className="text-faint group-hover:text-accent group-hover:translate-x-0.5 transition-all hidden sm:block"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <DetailedRulesModal
        isOpen={isRulesOpen}
        onClose={handleCloseRules}
        rulesSections={rulesSections}
        contestTitle={contest.title}
      />

      {modalEntry && <ContestParticipantModal {...modalEntry} />}
    </div>
  );
}

export default CompletedContestPage;
