"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Share2, Bookmark, Clock, ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import type { MainTab } from '@/components/layout/AppHeader';
import {
  BattleParticipantModal,
  BattleParticipantModalProps,
} from '@/components/battle/BattleParticipantModal';
import {
  BattleContest,
  BattleCompetitor,
  getBattle,
  getCachedBattle,
  castVote,
  getPersistedBattleVotes,
  cancelBattleVote,
  invalidateBattleCache,
} from '@/services/battleDataService';
import {
  subscribeToContest,
  unsubscribeFromContest,
  getMySubscriptions,
  isContestSavedLocally,
} from '@/services/contestService';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { HAPTIC, haptic } from '@/perf/haptics';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { useCohesiveImageGroup } from '@/hooks/useCohesiveImageGroup';
import { useAuth } from '@/hooks/useAuth';
import { savePendingVote, consumePendingVote } from '@/lib/pendingVote';
import { ShareContestModal } from '@/components/contest/ShareContestModal';

export interface BattleDetailsViewProps {
  battleId: string;
  onBack?: () => void;
  activeTab?: MainTab;
  backHref?: string;
}

function formatBattleDuration(battle: BattleContest): { primary: string; secondary?: string } {
  const now = Date.now();

  if (battle.votingEnd) {
    const endMs = new Date(battle.votingEnd).getTime();
    if (!Number.isNaN(endMs)) {
      const diffMs = endMs - now;
      if (diffMs <= 0) {
        return {
          primary: 'Completed',
          secondary: new Date(endMs).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
        };
      }
      const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
      const days = Math.floor(totalHours / 24);
      const hours = totalHours % 24;
      const endDate = new Date(endMs).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      if (days >= 1) {
        return {
          primary: `${days}d ${hours}h left`,
          secondary: `Ends ${endDate}`,
        };
      }
      return {
        primary: `${Math.max(1, hours)}h left`,
        secondary: `Ends ${endDate}`,
      };
    }
  }

  if (battle.createdAt) {
    const startMs = new Date(battle.createdAt).getTime();
    if (!Number.isNaN(startMs)) {
      const started = new Date(startMs).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      return { primary: 'Ongoing', secondary: `Active since ${started}` };
    }
  }

  return { primary: 'Ongoing', secondary: 'Open voting' };
}

export function BattleDetailsView({
  battleId,
  onBack,
  activeTab = 'contests',
  backHref = '/',
}: BattleDetailsViewProps) {
  const router = useRouter();
  const { isAuthenticated } = useAuth();

  const cachedInitial = useMemo(() => getCachedBattle(battleId), [battleId]);
  const [battle, setBattle] = useState<BattleContest | null>(() => cachedInitial);
  const [loading, setLoading] = useState(() => !cachedInitial);
  const [selectedCompetitorId, setSelectedCompetitorId] = useState<string | null>(() => {
    const persisted = getPersistedBattleVotes();
    return persisted[battleId] || cachedInitial?.userVotedId || null;
  });
  const [isSaved, setIsSaved] = useState(false);
  const [savingToggle, setSavingToggle] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [participantModal, setParticipantModal] = useState<BattleParticipantModalProps | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2600);
  }, []);

  useEffect(() => {
    let mounted = true;
    const warm = getCachedBattle(battleId);
    if (warm) {
      setBattle(warm);
      setLoading(false);
    } else {
      setLoading(true);
    }

    async function load() {
      setIsSaved(isContestSavedLocally(battleId));

      const [data, subsRes] = await Promise.all([
        getBattle(battleId),
        getMySubscriptions().catch(() => ({ data: [] as string[], error: null })),
      ]);

      if (!mounted) return;

      if (subsRes?.data?.includes(battleId)) {
        setIsSaved(true);
      }

      if (data) {
        setBattle(data);
        const persisted = getPersistedBattleVotes();
        const savedVote = persisted[battleId] || data.userVotedId;
        if (savedVote) {
          const matched = data.competitors.find((c) => c.id === savedVote);
          if (matched) {
            setSelectedCompetitorId(matched.id);
          }
        }
      }
      setLoading(false);
    }
    load();
    return () => {
      mounted = false;
    };
  }, [battleId]);

  const comp1 = battle?.competitors[0];
  const comp2 = battle?.competitors[1];

  const contenderPhotoUrls = useMemo(
    () => [comp1?.photoUrl, comp2?.photoUrl],
    [comp1?.photoUrl, comp2?.photoUrl]
  );
  const { ready: pairPhotosReady } = useCohesiveImageGroup(contenderPhotoUrls, {
    enabled: Boolean(comp1 && comp2),
    timeoutMs: 1350,
  });

  const durationInfo = useMemo(
    () => (battle ? formatBattleDuration(battle) : { primary: 'Ongoing' }),
    [battle]
  );

  // Auto-commit pending guest vote on authenticated return
  useEffect(() => {
    if (!isAuthenticated || !battleId) return;
    const pending = consumePendingVote();
    if (!pending || pending.contestId !== battleId) return;

    (async () => {
      setSelectedCompetitorId(pending.participantId);
      const res = await castVote(battleId, pending.participantId);
      if (res.success) {
        showToast(
          pending.label ? `Your vote for ${pending.label} was counted.` : 'Your vote was counted.'
        );
        const updated = await getBattle(battleId, { forceRefresh: true });
        if (updated) setBattle(updated);
      }
    })();
  }, [isAuthenticated, battleId, showToast]);

  const handleVote = useCallback(
    async (competitorId: string) => {
      if (!battle) return;
      const targetComp = battle.competitors.find((c) => c.id === competitorId);
      if (!targetComp) return;

      if (!isAuthenticated) {
        const returnPath = `/contest/${battle.id}`;
        savePendingVote({
          contestId: battle.id,
          stageId: battle.id,
          groupId: battle.id,
          participantId: competitorId,
          label: targetComp.name,
          returnPath,
        });
        router.push(`/auth?next=${encodeURIComponent(returnPath)}`);
        return;
      }

      const isCancelling = selectedCompetitorId === competitorId;
      haptic(isCancelling ? HAPTIC.unvote : HAPTIC.vote);

      invalidateBattleCache(battle.id);
      if (isCancelling) {
        setSelectedCompetitorId(null);
        showToast('Vote removed');
        await cancelBattleVote(battle.id);
      } else {
        setSelectedCompetitorId(competitorId);
        showToast(`Voted for ${targetComp.name}`);
        await castVote(battle.id, competitorId);
      }

      const updated = await getBattle(battle.id, { forceRefresh: true });
      if (updated) setBattle(updated);
    },
    [battle, isAuthenticated, router, selectedCompetitorId, showToast]
  );

  const handleToggleSave = useCallback(async () => {
    if (savingToggle) return;
    setSavingToggle(true);
    haptic(HAPTIC.vote);
    const next = !isSaved;
    setIsSaved(next);

    try {
      if (next) {
        await subscribeToContest(battleId);
        showToast('Saved to your profile');
      } else {
        await unsubscribeFromContest(battleId);
        showToast('Removed from saved');
      }
    } catch {
      showToast(next ? 'Saved locally' : 'Removed from saved');
    } finally {
      setSavingToggle(false);
    }
  }, [battleId, isSaved, savingToggle, showToast]);

  const handleShare = useCallback(() => {
    setIsShareOpen(true);
  }, []);

  const openContenderModal = useCallback(
    (comp: BattleCompetitor, opponent: BattleCompetitor, corner: 'red' | 'blue') => {
      if (!battle) return;
      const compPct = Math.round(comp.percentage);
      const oppPct = 100 - compPct;
      const authorHandle = comp.author;

      setParticipantModal({
        isOpen: true,
        onClose: () => setParticipantModal(null),
        photoUrl: comp.photoUrl,
        photos: comp.photos && comp.photos.length > 0 ? comp.photos : [comp.photoUrl],
        title: comp.name,
        author: authorHandle,
        authorAvatar: comp.authorAvatar,
        authorBio: comp.authorBio,
        category: battle.category,
        corner,
        opponentName: opponent.name,
        opponentCorner: corner === 'red' ? 'blue' : 'red',
        percentage: compPct,
        opponentPercentage: oppPct,
        tags: battle.category ? [battle.category] : undefined,
        socialLinks: authorHandle
          ? {
              instagram: `https://instagram.com/${authorHandle.replace('@', '')}`,
              portfolio: `https://${authorHandle.replace('@', '')}.design`,
            }
          : undefined,
        isSelected: selectedCompetitorId === comp.id,
        onVote: () => handleVote(comp.id),
      });
    },
    [battle, handleVote, selectedCompetitorId]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Battle" activeTab={activeTab} backHref={backHref} onBack={onBack} />
        <div className="flex-1 flex flex-col items-center justify-center p-6">
          <LoadingSpinner size="lg" />
        </div>
      </div>
    );
  }

  if (!battle || !comp1 || !comp2) {
    return (
      <div className="min-h-screen bg-bg text-ink flex flex-col">
        <PageHeader title="Battle" activeTab={activeTab} backHref={backHref} onBack={onBack} />
        <main className="flex-1 p-6 flex flex-col items-center justify-center space-y-4 text-center">
          <p className="text-sm text-muted">Battle not found or has concluded.</p>
          <button
            type="button"
            onClick={onBack || (() => router.push(backHref))}
            className="px-5 py-2.5 rounded-full bg-surface-2 hover:bg-line text-xs font-semibold text-ink transition-colors border border-line"
          >
            {activeTab === 'battles' ? 'Return to Battles' : 'Back to Contests'}
          </button>
        </main>
      </div>
    );
  }

  const isSelected1 = selectedCompetitorId === comp1.id;
  const isSelected2 = selectedCompetitorId === comp2.id;
  const hasVoted = Boolean(selectedCompetitorId);

  const comp1Percent = Math.round(comp1.percentage);
  const comp2Percent = 100 - comp1Percent;

  const inlineActionButtons = (
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={handleToggleSave}
        disabled={savingToggle}
        aria-label={isSaved ? 'Remove from saved' : 'Save battle'}
        title={isSaved ? 'Saved' : 'Save'}
        className={`grid h-9 w-9 place-items-center rounded-full border transition-colors cursor-pointer ${
          isSaved
            ? 'border-accent/60 bg-accent/15 text-accent'
            : 'border-line bg-surface text-muted hover:text-ink hover:border-line-strong'
        }`}
      >
        <Bookmark size={16} strokeWidth={2.1} className={isSaved ? 'fill-accent' : ''} />
      </button>

      <button
        type="button"
        onClick={handleShare}
        aria-label="Share battle"
        title="Share"
        className="grid h-9 w-9 place-items-center rounded-full border border-line bg-surface text-muted hover:text-ink hover:border-line-strong transition-colors cursor-pointer active:scale-95"
      >
        <Share2 size={16} strokeWidth={2.1} />
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-ink selection:bg-accent/30 pb-12 lg:pb-10">
      <PageHeader
        title="Battle"
        activeTab={activeTab}
        backHref={backHref}
        onBack={onBack}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 lg:top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-surface-2 border border-accent/40 text-accent text-xs font-semibold shadow-2xl animate-fade-in pointer-events-none whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}

      {/* Responsive Editorial Battle Showcase: Mobile vertical stack -> Tablet & Desktop ~70/30 split */}
      <main className="mx-auto w-full max-w-[1440px] page-edge-pad pt-3 md:pt-4 lg:pt-5">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] gap-4 md:gap-5 lg:gap-7 lg:items-start">
          {/* ── MOBILE / TABLET PORTRAIT HEADER (<lg only): Title Left + Save/Share Right ── */}
          <div className="lg:hidden flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-accent">
                {battle.category || 'Opinion Arena'}
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-ink tracking-tight leading-snug">
                {battle.title}
              </h1>
            </div>
            {inlineActionButtons}
          </div>

          {/* ── LEFT STAGE (~70%): Vertical stack on phone (top/bottom) -> Side-by-side on tablet & desktop ── */}
          <div className="min-w-0 flex flex-col gap-3 md:gap-3.5 relative">
            {/* Single centered spinner while both contender photos decode together */}
            {!pairPhotosReady && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-bg/70 backdrop-blur-[1px] rounded-2xl pointer-events-none">
                <LoadingSpinner size="lg" />
              </div>
            )}

            <div
              className={`relative grid grid-cols-1 md:grid-cols-2 card-gap select-none transition-opacity duration-300 ease-out ${
                pairPhotosReady ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {/* Contender 1 (Side A — Brass) */}
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isSelected1}
                aria-label={`Vote for ${comp1.name}`}
                onClick={() => handleVote(comp1.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleVote(comp1.id);
                  }
                }}
                className={`group relative aspect-[4/3] sm:aspect-[16/10] md:aspect-[4/5] md:max-h-[clamp(280px,calc(100dvh-210px),500px)] lg:aspect-auto lg:max-h-none lg:h-[clamp(300px,calc(100dvh-216px),600px)] w-full overflow-hidden transition-all duration-300 origin-center rounded-2xl md:rounded-[22px] border bg-surface cursor-pointer ${
                  isSelected1
                    ? 'scale-[0.985] border-side-a ring-2 ring-side-a/85 shadow-[0_0_32px_rgba(196,165,116,0.28)] z-10'
                    : isSelected2
                    ? 'border-line opacity-68 brightness-[0.76] hover:opacity-92 hover:brightness-95'
                    : 'border-line/90 hover:border-side-a/45 hover:brightness-[1.03] active:scale-[0.985]'
                }`}
              >
                <Image
                  src={comp1.photoUrl}
                  alt={comp1.name}
                  fill
                  priority
                  unoptimized={shouldBeUnoptimized(comp1.photoUrl)}
                  className={`object-cover object-center transition-transform duration-700 ease-out ${
                    isSelected1 ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'
                  }`}
                  sizes="(max-width: 767px) 96vw, (max-width: 1024px) 48vw, 36vw"
                  referrerPolicy="no-referrer"
                />

                {/* Soft Editorial Bottom Scrim */}
                <div className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/52 to-transparent pointer-events-none" />

                {/* Bottom-left: Unboxed Editorial Title & Author (clicks open participant details) */}
                <div className="absolute bottom-3 left-3.5 right-20 md:bottom-4 md:left-4 md:right-24 z-10">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openContenderModal(comp1, comp2, 'red');
                    }}
                    className="group/author flex items-center gap-2.5 min-w-0 max-w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-side-a rounded-md"
                    aria-label={`Inspect ${comp1.name} details`}
                  >
                    {comp1.authorAvatar && (
                      <div className="relative w-7 h-7 md:w-8 md:h-8 rounded-full overflow-hidden border border-side-a/50 shadow-md shrink-0">
                        <Image
                          src={resolveImageUrl(comp1.authorAvatar, 'avatars')}
                          alt={comp1.author || comp1.name}
                          fill
                          unoptimized={shouldBeUnoptimized(comp1.authorAvatar)}
                          className="object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-[15px] sm:text-base md:text-lg font-semibold text-ink font-display [text-shadow:0_2px_12px_rgba(0,0,0,0.92)] truncate block leading-snug group-hover/author:text-side-a transition-colors">
                        {comp1.name}
                      </span>
                      {comp1.author && (
                        <span className="text-[11px] sm:text-xs text-ink/75 font-medium [text-shadow:0_1px_8px_rgba(0,0,0,0.88)] truncate block leading-tight mt-0.5">
                          {comp1.author}
                        </span>
                      )}
                    </div>
                  </button>
                </div>

                {/* Bottom-right: Editorial Percentage Readout */}
                {(hasVoted || battle.totalVotes > 0) && (
                  <div className="absolute bottom-3 right-3.5 md:bottom-4 md:right-4 z-10 pointer-events-none text-right animate-fade-in">
                    <span
                      className={`font-display leading-none block tabular-nums [text-shadow:0_2px_14px_rgba(0,0,0,0.9)] transition-all ${
                        isSelected1
                          ? 'text-2xl sm:text-3xl md:text-4xl font-bold text-side-a'
                          : 'text-xl sm:text-2xl md:text-3xl font-semibold text-ink/80'
                      }`}
                    >
                      {comp1Percent}%
                    </span>
                    {isSelected1 && (
                      <span className="block text-[11px] font-semibold text-side-a tracking-wide mt-0.5 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
                        Your pick
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Subtle Semi-Transparent Central "VS" Medallion */}
              <div
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-9 h-9 md:w-10 md:h-10 rounded-full bg-[#131110]/55 backdrop-blur-md border border-accent/30 flex items-center justify-center font-semibold text-[11px] md:text-xs text-ink/75 pointer-events-none font-display tracking-wider"
              >
                VS
              </div>

              {/* Contender 2 (Side B — Cool Slate) */}
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isSelected2}
                aria-label={`Vote for ${comp2.name}`}
                onClick={() => handleVote(comp2.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleVote(comp2.id);
                  }
                }}
                className={`group relative aspect-[4/3] sm:aspect-[16/10] md:aspect-[4/5] md:max-h-[clamp(280px,calc(100dvh-210px),500px)] lg:aspect-auto lg:max-h-none lg:h-[clamp(300px,calc(100dvh-216px),600px)] w-full overflow-hidden transition-all duration-300 origin-center rounded-2xl md:rounded-[22px] border bg-surface cursor-pointer ${
                  isSelected2
                    ? 'scale-[0.985] border-side-b ring-2 ring-side-b/85 shadow-[0_0_32px_rgba(138,160,196,0.28)] z-10'
                    : isSelected1
                    ? 'border-line opacity-68 brightness-[0.76] hover:opacity-92 hover:brightness-95'
                    : 'border-line/90 hover:border-side-b/45 hover:brightness-[1.03] active:scale-[0.985]'
                }`}
              >
                <Image
                  src={comp2.photoUrl}
                  alt={comp2.name}
                  fill
                  priority
                  unoptimized={shouldBeUnoptimized(comp2.photoUrl)}
                  className={`object-cover object-center transition-transform duration-700 ease-out ${
                    isSelected2 ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'
                  }`}
                  sizes="(max-width: 767px) 96vw, (max-width: 1024px) 48vw, 36vw"
                  referrerPolicy="no-referrer"
                />

                {/* Soft Editorial Bottom Scrim */}
                <div className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/52 to-transparent pointer-events-none" />

                {/* Bottom-left: Unboxed Editorial Title & Author */}
                <div className="absolute bottom-3 left-3.5 right-20 md:bottom-4 md:left-4 md:right-24 z-10">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openContenderModal(comp2, comp1, 'blue');
                    }}
                    className="group/author flex items-center gap-2.5 min-w-0 max-w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-side-b rounded-md"
                    aria-label={`Inspect ${comp2.name} details`}
                  >
                    {comp2.authorAvatar && (
                      <div className="relative w-7 h-7 md:w-8 md:h-8 rounded-full overflow-hidden border border-side-b/50 shadow-md shrink-0">
                        <Image
                          src={resolveImageUrl(comp2.authorAvatar, 'avatars')}
                          alt={comp2.author || comp2.name}
                          fill
                          unoptimized={shouldBeUnoptimized(comp2.authorAvatar)}
                          className="object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-[15px] sm:text-base md:text-lg font-semibold text-ink font-display [text-shadow:0_2px_12px_rgba(0,0,0,0.92)] truncate block leading-snug group-hover/author:text-side-b transition-colors">
                        {comp2.name}
                      </span>
                      {comp2.author && (
                        <span className="text-[11px] sm:text-xs text-ink/75 font-medium [text-shadow:0_1px_8px_rgba(0,0,0,0.88)] truncate block leading-tight mt-0.5">
                          {comp2.author}
                        </span>
                      )}
                    </div>
                  </button>
                </div>

                {/* Bottom-right: Editorial Percentage Readout */}
                {(hasVoted || battle.totalVotes > 0) && (
                  <div className="absolute bottom-3 right-3.5 md:bottom-4 md:right-4 z-10 pointer-events-none text-right animate-fade-in">
                    <span
                      className={`font-display leading-none block tabular-nums [text-shadow:0_2px_14px_rgba(0,0,0,0.9)] transition-all ${
                        isSelected2
                          ? 'text-2xl sm:text-3xl md:text-4xl font-bold text-side-b'
                          : 'text-xl sm:text-2xl md:text-3xl font-semibold text-ink/80'
                      }`}
                    >
                      {comp2Percent}%
                    </span>
                    {isSelected2 && (
                      <span className="block text-[11px] font-semibold text-side-b tracking-wide mt-0.5 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
                        Your pick
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Clean Frameless Live Split Bar Centered Under the Battle */}
            <div className="px-1 pt-0.5 flex flex-col items-center gap-1.5">
              <div className="w-full max-w-xl flex items-center gap-3">
                <span
                  className={`text-sm md:text-base font-bold font-display tabular-nums whitespace-nowrap ${
                    isSelected1 ? 'text-side-a' : 'text-side-a/85'
                  }`}
                >
                  {comp1Percent}%
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-surface-2 overflow-hidden flex border border-line/70 shadow-inner">
                  <div
                    className="h-full bg-side-a transition-all duration-500"
                    style={{ width: `${comp1Percent}%` }}
                  />
                  <div
                    className="h-full bg-side-b transition-all duration-500"
                    style={{ width: `${comp2Percent}%` }}
                  />
                </div>
                <span
                  className={`text-sm md:text-base font-bold font-display tabular-nums whitespace-nowrap ${
                    isSelected2 ? 'text-side-b' : 'text-side-b/85'
                  }`}
                >
                  {comp2Percent}%
                </span>
              </div>

              <div className="flex items-center justify-center gap-2 text-[11px] text-faint tabular-nums">
                <span className="truncate max-w-[140px] text-muted/85">{comp1.name}</span>
                <span>·</span>
                <span>
                  {battle.totalVotes > 0
                    ? `${battle.totalVotes.toLocaleString()} votes`
                    : 'No votes yet'}
                </span>
                <span>·</span>
                <span className="truncate max-w-[140px] text-muted/85">{comp2.name}</span>
              </div>
            </div>
          </div>

          {/* ── RIGHT COLUMN (~30%): Editorial Brief, Duration & Contenders ── */}
          <aside className="lg-sticky space-y-5 lg:rounded-2xl lg:bg-surface/90 lg:border lg:border-line lg:p-5 xl:p-6">
            {/* Desktop Title & Inline Save/Share Controls */}
            <div className="hidden lg:block space-y-2">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-accent pt-1.5">
                  {battle.category || 'Opinion Arena'}
                </p>
                {inlineActionButtons}
              </div>
              <h1 className="font-display text-2xl xl:text-[26px] font-bold text-ink tracking-tight leading-tight">
                {battle.title}
              </h1>
              {battle.description && (
                <p className="text-[13px] text-muted leading-relaxed pt-1">{battle.description}</p>
              )}
            </div>

            {/* Mobile Description (placed cleanly below battle photos & vote bar) */}
            {battle.description && (
              <p className="lg:hidden text-sm text-muted leading-relaxed">
                {battle.description}
              </p>
            )}

            {/* Duration & Live Tally */}
            <div className="flex items-center gap-2.5 py-3 border-y border-line">
              <Clock size={15} strokeWidth={2} className="text-accent shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink truncate">
                  {durationInfo.primary}
                  {durationInfo.secondary ? (
                    <span className="text-muted font-normal"> · {durationInfo.secondary}</span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Contenders Presentation */}
            <div className="space-y-2">
              <h2 className="text-xs font-medium text-muted">Contenders</h2>

              <div className="divide-y divide-line">
                {[
                  { comp: comp1, opponent: comp2, corner: 'red' as const, selected: isSelected1 },
                  { comp: comp2, opponent: comp1, corner: 'blue' as const, selected: isSelected2 },
                ].map(({ comp, opponent, corner, selected }) => {
                  const isSideA = corner === 'red';
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => openContenderModal(comp, opponent, corner)}
                      className="w-full text-left py-3 px-1.5 -mx-1.5 rounded-xl hover:bg-surface-2/60 transition-colors group cursor-pointer flex items-start gap-3"
                    >
                      <div
                        className={`relative w-12 h-14 rounded-lg overflow-hidden shrink-0 bg-surface-2 border ${
                          selected
                            ? isSideA
                              ? 'border-side-a/80'
                              : 'border-side-b/80'
                            : 'border-line'
                        }`}
                      >
                        <Image
                          src={comp.photoUrl}
                          alt={comp.name}
                          fill
                          unoptimized={shouldBeUnoptimized(comp.photoUrl)}
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                          sizes="56px"
                          referrerPolicy="no-referrer"
                        />
                        <span
                          aria-hidden="true"
                          className={`absolute bottom-1 left-1 w-2 h-2 rounded-full ring-2 ring-[#131110]/80 ${
                            isSideA ? 'bg-side-a' : 'bg-side-b'
                          }`}
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-display text-sm font-semibold text-ink truncate transition-colors ${
                              isSideA
                                ? 'group-hover:text-side-a'
                                : 'group-hover:text-side-b'
                            }`}
                          >
                            {comp.name}
                          </span>
                          <ChevronRight
                            size={14}
                            className="text-faint group-hover:text-ink group-hover:translate-x-0.5 transition-all shrink-0"
                          />
                        </div>
                        {comp.author && (
                          <p className="text-xs text-muted truncate mt-0.5">
                            {comp.author}
                          </p>
                        )}
                        {comp.authorBio && (
                          <p className="text-xs text-muted/90 leading-relaxed line-clamp-2 mt-1">
                            {comp.authorBio}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* ── Unified Battle Participant Modal (same clean experience as Battles page) ── */}
      {participantModal && (
        <BattleParticipantModal
          {...participantModal}
          onClose={() => setParticipantModal(null)}
        />
      )}

      {battle && comp1 && comp2 && (
        <ShareContestModal
          isOpen={isShareOpen}
          onClose={() => setIsShareOpen(false)}
          contestId={battle.id}
          title={battle.title}
          subtitle={battle.category}
          statusLabel={durationInfo.primary}
          totalVotes={battle.totalVotes}
          battleSides={[
            {
              name: comp1.name,
              photo: comp1.photoUrl,
              percent: comp1.percentage,
              votes: comp1.votes,
            },
            {
              name: comp2.name,
              photo: comp2.photoUrl,
              percent: comp2.percentage,
              votes: comp2.votes,
            },
          ]}
        />
      )}
    </div>
  );
}

export default BattleDetailsView;
