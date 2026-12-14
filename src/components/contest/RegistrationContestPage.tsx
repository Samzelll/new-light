"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Bookmark, AlertCircle, Check } from 'lucide-react';
import type { Contest } from '@/services/contestService';
import {
  subscribeToContest,
  unsubscribeFromContest,
  isContestSavedLocally,
  getMySubscriptions,
} from '@/services/contestService';
import type { Participant } from '@/services/participantService';
import { resolveImageUrl } from '@/services/storageService';
import { LazyImage } from '@/components/common/LazyImage';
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
  getSanitizedQuickRules,
  getSanitizedRulesSections,
} from '@/components/contest/ContestSharedBlocks';

const ContestParticipantModal = dynamic(
  () => import('@/components/contest/ContestParticipantModal').then((m) => m.ContestParticipantModal),
  { ssr: false }
);

export { DetailedRulesModal as RulesSheet } from '@/components/contest/ContestSharedBlocks';

export interface ContestPageProps {
  contest: Contest;
  participants?: Participant[];
  userHasApplied?: boolean;
  activeTab?: MainTab;
  backHref?: string;
}

export function ContestPage({
  contest,
  participants = [],
  userHasApplied = false,
  activeTab = 'contests',
  backHref = '/',
}: ContestPageProps) {
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [modalEntry, setModalEntry] = useState<ContestParticipantModalProps | null>(null);
  const rulesTriggerRef = useRef<HTMLButtonElement>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    let cancelled = false;
    setIsSaved(isContestSavedLocally(contest.id));
    getMySubscriptions()
      .then((res) => {
        if (!cancelled && res.data?.includes(contest.id)) {
          setIsSaved(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [contest.id]);

  const capacity = contest.max_participants;
  const entriesCount = participants.length;
  const spotsLeft =
    capacity !== null && capacity !== undefined ? Math.max(0, capacity - entriesCount) : 'Open';
  const isContestFull = typeof spotsLeft === 'number' && spotsLeft <= 0;

  const deadline = contest.registration_end ? new Date(contest.registration_end) : null;
  const isDeadlinePassed = Boolean(deadline && deadline.getTime() <= Date.now());

  const galleryPhotos = getContestGalleryPhotos(contest);
  const tags = getContestTags(contest);
  const quickRules = getSanitizedQuickRules(contest);
  const rulesSections = getSanitizedRulesSections(contest);

  const handleToggleSave = async () => {
    const next = !isSaved;
    setIsSaved(next);
    try {
      if (next) {
        await subscribeToContest(contest.id);
      } else {
        await unsubscribeFromContest(contest.id);
      }
    } catch {}
    showToast(next ? 'Saved to your favorites' : 'Removed from saved');
  };

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const shareData = {
      title: contest.title,
      text: contest.description || `Register for ${contest.title} on Opinion Net`,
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
        showToast('Contest link copied');
      }
    } catch {
      showToast('Failed to copy link');
    }
  };

  const handleCloseRules = () => {
    setIsRulesOpen(false);
    setTimeout(() => rulesTriggerRef.current?.focus(), 50);
  };

  const isRegisterDisabled = isContestFull || isDeadlinePassed || userHasApplied;
  let registerButtonLabel = 'Register entry';
  let registerDisabledReason = '';

  if (userHasApplied) {
    registerButtonLabel = 'Entry submitted';
  } else if (isContestFull) {
    registerButtonLabel = 'Registration closed';
    registerDisabledReason = 'All spots are currently filled';
  } else if (isDeadlinePassed) {
    registerButtonLabel = 'Registration closed';
    registerDisabledReason = 'Registration deadline has passed';
  }

  const participantEntries = useMemo(
    () =>
      participants
        .map((p, idx) => {
          const rawPhoto = p.submission_data?.photos?.[0];
          const photo = rawPhoto ? resolveImageUrl(rawPhoto, 'submissions') : null;
          return {
            raw: p,
            id: p.id,
            rank: idx + 1,
            name:
              p.submission_data?.name ||
              p.profiles?.display_name ||
              p.profiles?.username ||
              `Entry #${idx + 1}`,
            photo,
          };
        })
        .filter((entry) => Boolean(entry.photo)),
    [participants]
  );

  const previewEntries = useMemo(
    () => participantEntries.slice(0, 8),
    [participantEntries]
  );
  const previewPhotoUrls = useMemo(
    () => previewEntries.map((entry) => entry.photo),
    [previewEntries]
  );
  const { ready: entriesReady } = useCohesiveImageGroup(previewPhotoUrls, {
    enabled: previewPhotoUrls.length > 0,
    timeoutMs: 1350,
  });

  const openParticipantModal = (entry: (typeof participantEntries)[number]) => {
    const p = entry.raw;
    const allPhotos =
      p.submission_data?.photos && p.submission_data.photos.length > 0
        ? p.submission_data.photos.map((ph) => resolveImageUrl(ph, 'submissions'))
        : entry.photo
        ? [entry.photo]
        : [];

    setModalEntry({
      isOpen: true,
      onClose: () => setModalEntry(null),
      photoUrl: entry.photo || galleryPhotos[0],
      photos: allPhotos,
      title: entry.name,
      contestTitle: contest.title,
      author: p.profiles?.username
        ? `@${p.profiles.username}`
        : p.submission_data?.author
        ? p.submission_data.author.startsWith('@')
          ? p.submission_data.author
          : `@${p.submission_data.author}`
        : undefined,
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

  const renderPrimaryActions = (compactMobile = false) => (
    <div className="space-y-2 w-full">
      {isRegisterDisabled && registerDisabledReason && !compactMobile && (
        <span className="text-xs font-semibold text-danger flex items-center justify-center gap-1.5">
          <AlertCircle size={13} />
          {registerDisabledReason}
        </span>
      )}

      <div className="flex items-center gap-2.5">
        {isRegisterDisabled ? (
          <button
            type="button"
            disabled
            className="flex-1 h-12 px-5 rounded-xl font-semibold text-sm bg-surface-2 text-faint cursor-not-allowed border border-line text-center flex items-center justify-center gap-2"
          >
            {userHasApplied && <Check size={16} />}
            <span>{registerButtonLabel}</span>
          </button>
        ) : (
          <Link
            href={`/apply/${contest.id}`}
            className="flex-1 h-12 px-5 rounded-xl font-semibold text-sm bg-accent-solid hover:bg-accent-hover text-white transition-all shadow-lg active:scale-[0.99] text-center flex items-center justify-center"
          >
            {registerButtonLabel}
          </Link>
        )}

        {compactMobile && (
          <button
            type="button"
            onClick={handleToggleSave}
            aria-label={isSaved ? 'Remove from saved' : 'Save contest'}
            className={`h-12 w-12 rounded-xl border text-sm font-semibold transition-colors flex items-center justify-center shrink-0 cursor-pointer ${
              isSaved
                ? 'bg-accent/15 border-accent/50 text-accent-soft'
                : 'bg-surface hover:bg-surface-2 border-line text-ink'
            }`}
          >
            <Bookmark size={16} strokeWidth={2.1} className={isSaved ? 'fill-accent text-accent' : ''} />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-ink font-sans pb-24 lg:pb-16">
      <PageHeader backHref={backHref} activeTab={activeTab} />

      <ContestToast message={toast} />

      <main className="mx-auto w-full max-w-[1320px] page-edge-pad py-4 sm:py-6 lg:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 lg:items-start">
          {/* ── LEFT: 1–4 Reference Photos + Current Entries Preview ── */}
          <div className="lg:col-span-6 space-y-6">
            <ContestMediaGallery photos={galleryPhotos} title={contest.title} />

            {previewEntries.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-line pb-2.5">
                  <h2 className="text-base sm:text-lg font-bold text-ink font-display">
                    Registered entries
                  </h2>
                  <span className="text-xs text-muted font-medium tabular-nums">
                    {entriesCount}
                  </span>
                </div>
                <div className="relative">
                  {!entriesReady && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                      <LoadingSpinner size="sm" />
                    </div>
                  )}
                  <div
                    className={`grid grid-cols-4 card-gap transition-opacity duration-300 ease-out ${
                      entriesReady ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    {previewEntries.map((entry, idx) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => openParticipantModal(entry)}
                        className="relative aspect-square rounded-xl overflow-hidden border border-line hover:border-accent/60 bg-surface group cursor-pointer transition-colors"
                        title={entry.name}
                      >
                        <LazyImage
                          src={entry.photo!}
                          alt={entry.name}
                          fill
                          priority={idx < 4}
                          revealReady={entriesReady}
                          sizes="160px"
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* ── RIGHT: Editorial Details Panel ── */}
          <div className="lg:col-span-6 lg-sticky rounded-2xl bg-surface border border-line p-4 sm:p-6 lg:p-7 space-y-5">
            {/* Eyebrow + Save/Share Controls */}
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs font-medium text-accent pt-1.5">
                Registration open · {contest.categories?.name || 'Featured Contest'}
              </p>
              <ContestDetailActions
                isSaved={isSaved}
                onToggleSave={handleToggleSave}
                onShare={handleShare}
              />
            </div>

            {/* Title, Description, Tags */}
            <div className="space-y-2.5">
              <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-bold tracking-tight text-ink leading-tight font-display">
                {contest.title}
              </h1>
              <p className="text-muted text-sm leading-relaxed">
                {contest.description ||
                  'Open registration phase. Submit your best entry and compete in community-judged match-ups.'}
              </p>
              <div className="pt-1">
                <ContestTagsRow tags={tags} />
              </div>
            </div>

            {/* Participants Ratio + Registration Dates + Stage 1/2/3 Schedule */}
            <ContestTimelineBlock contest={contest} entriesCount={entriesCount} showStages />

            {/* Sponsors Block */}
            <ContestSponsorsBlock sponsors={contest.sponsors} />

            {/* Rules Summary + Detailed Rules Link */}
            <div className="border-t border-line pt-4 space-y-2.5">
              <div className="text-xs font-medium text-muted">Rules</div>
              <div className="space-y-2">
                {quickRules.map((rule, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-ink/90">
                    <Check size={14} className="text-accent shrink-0 mt-0.5" strokeWidth={2.3} />
                    <span className="leading-snug">{rule}</span>
                  </div>
                ))}
              </div>

              <div className="pt-1">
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
              </div>
            </div>

            {/* Desktop Primary CTA */}
            <div className="hidden lg:block pt-4 border-t border-line">
              {renderPrimaryActions(false)}
            </div>
          </div>
        </div>
      </main>

      <DetailedRulesModal
        isOpen={isRulesOpen}
        onClose={handleCloseRules}
        rulesSections={rulesSections}
        contestTitle={contest.title}
      />

      {modalEntry && <ContestParticipantModal {...modalEntry} />}

      {/* Mobile Sticky Bottom CTA */}
      <div className="fixed bottom-0 inset-x-0 p-3.5 pb-safe bg-gradient-to-t from-bg via-bg/95 to-transparent z-[60] pointer-events-none lg:hidden">
        <div className="pointer-events-auto mx-auto max-w-lg">
          {renderPrimaryActions(true)}
        </div>
      </div>
    </div>
  );
}

export default ContestPage;
