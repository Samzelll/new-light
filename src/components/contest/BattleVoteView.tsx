"use client";

import { useEffect, useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Share2,
  Copy,
  Send,
  Sparkles,
} from 'lucide-react';
import { BattleParticipantModal, BattleParticipantModalProps } from '@/components/battle/BattleParticipantModal';
import {
  BattleContest,
  BattleCompetitor,
  getBattle,
  castVote,
  getNextBattle,
} from '@/services/battleDataService';

interface BattleVoteViewProps {
  initialContestId?: string;
  onBack?: () => void;
}

export function BattleVoteView({ initialContestId, onBack }: BattleVoteViewProps) {

  const [battle, setBattle] = useState<BattleContest | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [userVotedCorner, setUserVotedCorner] = useState<'red' | 'blue' | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [activeTapCorner, setActiveTapCorner] = useState<'red' | 'blue' | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [lightboxData, setLightboxData] = useState<BattleParticipantModalProps | null>(null);

  // Cached next battle for instant swipe transition
  const nextBattleRef = useRef<BattleContest | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  // Load battle data
  const loadBattleData = useCallback(async (contestId?: string) => {
    setLoading(true);
    const data = await getBattle(contestId);
    if (data) {
      setBattle(data);
      if (data.userVotedId) {
        const picked = data.competitors.find((c) => c.id === data.userVotedId);
        if (picked) setUserVotedCorner(picked.corner);
      } else {
        setUserVotedCorner(null);
      }

      // Preload next battle in the feed
      getNextBattle(data.id).then((next) => {
        if (next) {
          nextBattleRef.current = next;
          // Preload next pair of images into browser cache
          next.competitors.forEach((c) => {
            if (c.photoUrl) {
              const img = new Image();
              img.src = c.photoUrl;
            }
          });
        }
      });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadBattleData(initialContestId);
  }, [initialContestId, loadBattleData]);

  // Navigate to next battle in the feed
  const goToNextBattle = useCallback(async () => {
    if (!battle || isTransitioning) return;
    setIsTransitioning(true);

    let next = nextBattleRef.current;
    if (!next || next.id === battle.id) {
      next = await getNextBattle(battle.id);
    }

    if (next) {
      // Update browser history without full page reload
      window.history.pushState({}, '', `/contest/${next.id}`);
      setBattle(next);
      if (next.userVotedId) {
        const picked = next.competitors.find((c) => c.id === next.userVotedId);
        setUserVotedCorner(picked ? picked.corner : null);
      } else {
        setUserVotedCorner(null);
      }

      // Preload the subsequent battle
      getNextBattle(next.id).then((subsequent) => {
        if (subsequent) {
          nextBattleRef.current = subsequent;
          subsequent.competitors.forEach((c) => {
            if (c.photoUrl) {
              const img = new Image();
              img.src = c.photoUrl;
            }
          });
        }
      });
    }

    setTimeout(() => {
      setIsTransitioning(false);
    }, 250);
  }, [battle, isTransitioning]);

  // Handle card tap to vote or re-tap to cancel/unvote
  const handleVote = useCallback(async (competitor: BattleCompetitor) => {
    if (!battle) return;

    // ── СЦЕНАРИЙ 1: Повторный тап на уже выбранный угол -> ОТМЕНА ГОЛОСА ──
    if (userVotedCorner === competitor.corner) {
      setUserVotedCorner(null);

      let weightToDeduct = 1.0;
      try {
        const { getMyTrust } = await import('@/services/trustService');
        const { data: trustData } = await getMyTrust();
        if (trustData?.score && trustData.score > 0) {
          weightToDeduct = Number(trustData.score);
        }
      } catch {}

      const updatedCompetitors = battle.competitors.map((c) => {
        const isPick = c.id === competitor.id;
        const newVotes = isPick ? Math.max(0, Math.round((c.votes - weightToDeduct) * 10) / 10) : c.votes;
        return {
          ...c,
          votes: newVotes,
          isUserPick: false,
        };
      }) as [BattleCompetitor, BattleCompetitor];

      const total = Math.round((updatedCompetitors[0].votes + updatedCompetitors[1].votes) * 10) / 10;
      if (total > 0) {
        updatedCompetitors[0].percentage = Number(((updatedCompetitors[0].votes / total) * 100).toFixed(1));
        updatedCompetitors[1].percentage = Number((100 - updatedCompetitors[0].percentage).toFixed(1));
      } else {
        updatedCompetitors[0].percentage = 50;
        updatedCompetitors[1].percentage = 50;
      }

      setBattle({
        ...battle,
        totalVotes: Math.round(total),
        competitors: updatedCompetitors,
        userVotedId: null,
      });

      try {
        const { cancelBattleVote } = await import('@/services/battleDataService');
        await cancelBattleVote(battle.id);
      } catch (e) {
        console.warn('Cancel battle vote notice:', e);
      }
      return;
    }

    // ── СЦЕНАРИЙ 2: Голосование (первый выбор или переключение на противоположный) ──
    setActiveTapCorner(competitor.corner);
    setTimeout(() => setActiveTapCorner(null), 200);

    const prevCorner = userVotedCorner;
    setUserVotedCorner(competitor.corner);

    let weightToAdd = 1.0;
    try {
      const { getMyTrust } = await import('@/services/trustService');
      const { data: trustData } = await getMyTrust();
      if (trustData?.score && trustData.score > 0) {
        weightToAdd = Number(trustData.score);
      }
    } catch {}

    const updatedCompetitors = battle.competitors.map((c) => {
      const isPick = c.id === competitor.id;
      const isPrev = prevCorner && c.corner === prevCorner;
      let newVotes = c.votes;
      if (isPick) newVotes += weightToAdd;
      if (isPrev) newVotes = Math.max(0, newVotes - weightToAdd);
      return {
        ...c,
        votes: Math.round(newVotes * 10) / 10,
        isUserPick: isPick,
      };
    }) as [BattleCompetitor, BattleCompetitor];

    const total = Math.round((updatedCompetitors[0].votes + updatedCompetitors[1].votes) * 10) / 10;
    if (total > 0) {
      updatedCompetitors[0].percentage = Number(((updatedCompetitors[0].votes / total) * 100).toFixed(1));
      updatedCompetitors[1].percentage = Number((100 - updatedCompetitors[0].percentage).toFixed(1));
    }

    setBattle({
      ...battle,
      totalVotes: Math.round(total),
      competitors: updatedCompetitors,
      userVotedId: competitor.id,
    });

    await castVote(battle.id, competitor.id);
  }, [battle, userVotedCorner]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleShare = async () => {
    if (!battle) return;
    const [red, blue] = battle.competitors;
    const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/contest/${battle.id}` : '';
    const shareText = `⚔️ ${battle.title}: ${red.name} vs ${blue.name}! Vote for your favorite in Opinion Net:`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${battle.title} · Live Battle`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {}
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2400);
        showToast('Battle link copied to clipboard!');
        return;
      } catch {}
    }
  };

  // Deep Link handler: ?pick=red or ?pick=blue / ?pick=1 or 2
  useEffect(() => {
    if (typeof window === 'undefined' || !battle) return;
    const params = new URLSearchParams(window.location.search);
    const pick = params.get('pick');
    if (pick === 'red' || pick === '1') {
      if (!userVotedCorner && battle.competitors[0]) {
        handleVote(battle.competitors[0]);
        showToast(`Auto-selected ${battle.competitors[0].name} from deep link`);
      }
    } else if (pick === 'blue' || pick === 'green' || pick === '2') {
      if (!userVotedCorner && battle.competitors[1]) {
        handleVote(battle.competitors[1]);
        showToast(`Auto-selected ${battle.competitors[1].name} from deep link`);
      }
    }
  }, [battle, handleVote, userVotedCorner]);

  // Desktop keyboard shortcuts: 1/A for Red, 2/D for Blue, ↓/J for Next, Esc to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        goToNextBattle();
      } else if (e.key === '1' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        if (battle?.competitors[0]) handleVote(battle.competitors[0]);
      } else if (e.key === '2' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        if (battle?.competitors[1]) handleVote(battle.competitors[1]);
      } else if (e.key === 'Escape') {
        if (lightboxData) setLightboxData(null);
        else if (isDetailsOpen) setIsDetailsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [battle, goToNextBattle, handleVote, lightboxData, isDetailsOpen]);

  // Touch handlers for vertical swipe up gesture
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const deltaY = touchStartYRef.current - e.changedTouches[0].clientY;
    touchStartYRef.current = null;

    // Swipe up detected (swiped upward by more than 50px)
    if (deltaY > 50) {
      goToNextBattle();
    }
  };

  if (loading || !battle) {
    return (
      <main className="fixed inset-0 z-30 bg-bg text-ink flex items-center justify-center overflow-hidden font-sans">
        <div className="w-full h-full flex flex-col justify-between stage-pad animate-pulse select-none">
          <div className="flex items-center justify-between py-1">
            <div className="w-9 h-9 rounded-full bg-surface-2" />
            <div className="space-y-1 text-center flex-1 px-4">
              <div className="h-4 w-28 bg-surface-2 rounded mx-auto" />
              <div className="h-3 w-36 bg-surface-2 rounded mx-auto" />
            </div>
            <div className="w-9 h-9 rounded-full bg-surface-2" />
          </div>
          <div className="flex-1 my-2 battle-stage-grid">
            <div className="bg-surface-2 rounded-3xl" />
            <div className="bg-surface-2 rounded-3xl" />
          </div>
          <div className="h-4 w-36 bg-surface-2 rounded mx-auto my-2" />
        </div>
      </main>
    );
  }

  const [redComp, blueComp] = battle.competitors;
  const hasVoted = Boolean(userVotedCorner);

  return (
    <main
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="fixed inset-0 z-30 bg-bg text-ink flex items-center justify-center overflow-hidden font-sans"
    >
      <div
        className={`w-full h-full flex flex-col justify-between stage-pad select-none relative overflow-hidden transition-all duration-200 ${
          isTransitioning ? 'opacity-60 scale-[0.99]' : 'opacity-100 scale-100'
        }`}
      >
        {/* Toast Feedback */}
        {toastMsg && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-surface-2 border border-accent/50 text-accent text-xs font-bold shadow-2xl animate-fade-in pointer-events-none whitespace-nowrap">
            {toastMsg}
          </div>
        )}

        {/* ── Top Bar: Back Button + Centered Clickable Contest Title + Share Button ── */}
        <header className="flex items-center justify-between px-1 py-1 relative z-20 shrink-0 bg-transparent border-none">
          {/* Back Button (Seamless) */}
          <Link
            href="/?tab=battles"
            onClick={(e) => {
              if (onBack) {
                e.preventDefault();
                onBack();
              }
            }}
            aria-label="Back"
            className="w-8 h-8 rounded-full bg-transparent hover:bg-surface-2 text-ink/80 hover:text-ink flex items-center justify-center transition-all active:scale-95 border-none shrink-0 cursor-pointer"
          >
            <ChevronLeft size={20} strokeWidth={2.5} />
          </Link>

          {/* Centered Clickable Title */}
          <button
            type="button"
            onClick={() => setIsDetailsOpen(true)}
            className="group inline-flex items-center justify-center gap-1.5 px-2 flex-1 min-w-0 transition-all cursor-pointer text-center active:scale-95"
            title="Open contest details & rules"
          >
            <span className="text-sm sm:text-base font-bold tracking-wider text-ink uppercase truncate drop-shadow-sm group-hover:text-accent transition-colors font-display">
              {battle.title}
            </span>
            <ChevronRight
              size={15}
              className="text-muted group-hover:text-accent group-hover:translate-x-0.5 transition-all shrink-0 opacity-70 group-hover:opacity-100"
            />
          </button>

          {/* Share Button (Web Share API + Direct Copy) */}
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share battle"
            className="w-8 h-8 rounded-full bg-surface hover:bg-surface-2 text-ink flex items-center justify-center transition-all active:scale-90 border border-line shrink-0"
            title="Share this battle"
          >
            <Share2 size={15} strokeWidth={2.4} />
          </button>
        </header>

        {/* ── Arena: Top/Bottom on mobile portrait -> Left/Right side-by-side on desktop & landscape tablet ── */}
        <div className="flex-1 min-h-0 battle-stage-grid relative my-1 bg-transparent border-0">
          {/* 1. First Photo Card: Competitor 1 */}
          <div
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              handleVote(redComp);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleVote(redComp);
              }
            }}
            aria-label={`Vote for: ${redComp.name}`}
            className={`group relative min-h-0 min-w-0 w-full h-full rounded-2xl md:rounded-[24px] overflow-hidden cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-side-a transition-all duration-300 origin-center border bg-surface ${
              hasVoted
                ? userVotedCorner === 'red'
                  ? 'scale-[0.96] md:scale-[0.985] border-side-a ring-2 ring-side-a/85 shadow-[0_0_32px_rgba(196,165,116,0.3)] z-10'
                  : 'border-line opacity-68 brightness-[0.75] hover:opacity-90'
                : activeTapCorner === 'red'
                ? 'border-side-a scale-[0.98]'
                : 'border-line/90 hover:border-side-a/45 hover:brightness-[1.03] active:scale-[0.985]'
            }`}
          >
            {/* Photo */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={redComp.photoUrl}
              alt={redComp.name}
              className={`w-full h-full object-cover object-center pointer-events-none transition-transform duration-700 ease-out ${
                userVotedCorner === 'red' ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'
              }`}
            />

            {/* Editorial Scrims */}
            <div className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/52 to-transparent pointer-events-none" />

            {/* Entry Author Avatar + Handle + Work Title (Unboxed Editorial Typography) */}
            <div className="absolute bottom-3 left-3.5 right-24 md:bottom-4 md:left-4 md:right-28 z-10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  const authorTag = redComp.author || undefined;
                  setLightboxData({
                    isOpen: true,
                    onClose: () => setLightboxData(null),
                    photoUrl: redComp.photoUrl,
                    photos: redComp.photos || [redComp.photoUrl],
                    title: redComp.name,
                    author: authorTag,
                    authorAvatar: redComp.author ? redComp.authorAvatar : undefined,
                    authorBio: redComp.author ? ((redComp as any).authorBio || `Challenger in ${battle.title}.`) : undefined,
                    category: battle.title,
                    corner: 'red',
                    opponentName: blueComp.name,
                    opponentCorner: 'blue',
                    percentage: redComp.percentage.toFixed(1),
                    opponentPercentage: blueComp.percentage.toFixed(1),
                    socialLinks: authorTag ? {
                      instagram: `https://instagram.com/${authorTag.replace('@', '')}`,
                      telegram: `https://t.me/${authorTag.replace('@', '')}`,
                      twitter: `https://x.com/${authorTag.replace('@', '')}`,
                      portfolio: `https://${authorTag.replace('@', '')}.design`,
                    } : undefined,
                    isSelected: userVotedCorner === 'red',
                    onVote: () => handleVote(redComp),
                  });
                }}
                className="group/author flex items-center gap-2.5 min-w-0 max-w-full text-left cursor-pointer pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-side-a rounded-md"
                aria-label={`Inspect ${redComp.name || redComp.author || 'competitor'} photo`}
              >
                {redComp.author && redComp.authorAvatar && (
                  <div className="relative w-7 h-7 md:w-8 md:h-8 rounded-full overflow-hidden border border-side-a/50 shadow-md shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={redComp.authorAvatar}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <span className="text-[15px] sm:text-base md:text-lg font-semibold text-ink font-display [text-shadow:0_2px_12px_rgba(0,0,0,0.92)] truncate block leading-snug group-hover/author:text-side-a transition-colors">
                    {redComp.name}
                  </span>
                  {redComp.author && (
                    <span className="text-[11px] sm:text-xs text-ink/75 font-medium [text-shadow:0_1px_8px_rgba(0,0,0,0.88)] truncate block leading-tight mt-0.5">
                      {redComp.author}
                    </span>
                  )}
                </div>
              </button>
            </div>

            {/* Percentage & Standing (Symmetrical Bottom-Right) */}
            {hasVoted && (
              <div className="battle-pct-pos z-10 pointer-events-none text-right animate-fade-in">
                <span
                  className={`font-display leading-none block tabular-nums [text-shadow:0_2px_14px_rgba(0,0,0,0.9)] transition-all ${
                    userVotedCorner === 'red'
                      ? 'font-bold text-2xl sm:text-3xl md:text-4xl text-side-a'
                      : 'font-semibold text-xl sm:text-2xl md:text-3xl text-ink/75'
                  }`}
                >
                  {redComp.percentage.toFixed(1)}%
                </span>
                <span className="block text-[10px] md:text-[11px] font-semibold text-ink/70 tracking-wide mt-0.5 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
                  {userVotedCorner === 'red' ? 'Your pick' : 'Standing'}
                </span>
              </div>
            )}

          </div>

          {/* 2. Subtle Semi-Transparent "VS" Badge */}
          <div
            aria-hidden="true"
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-9 h-9 md:w-10 md:h-10 rounded-full bg-[#131110]/55 backdrop-blur-md text-ink/75 font-semibold text-[11px] md:text-xs flex items-center justify-center border border-accent/30 select-none pointer-events-none font-display tracking-wider"
          >
            VS
          </div>

          {/* 3. Second Photo Card: Competitor 2 */}
          <div
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              handleVote(blueComp);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleVote(blueComp);
              }
            }}
            aria-label={`Vote for: ${blueComp.name}`}
            className={`group relative min-h-0 min-w-0 w-full h-full rounded-2xl md:rounded-[24px] overflow-hidden cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-side-b transition-all duration-300 origin-center border bg-surface ${
              hasVoted
                ? userVotedCorner === 'blue'
                  ? 'scale-[0.96] md:scale-[0.985] border-side-b ring-2 ring-side-b/85 shadow-[0_0_32px_rgba(138,160,196,0.3)] z-10'
                  : 'border-line opacity-68 brightness-[0.75] hover:opacity-90'
                : activeTapCorner === 'blue'
                ? 'border-side-b scale-[0.98]'
                : 'border-line/90 hover:border-side-b/45 hover:brightness-[1.03] active:scale-[0.985]'
            }`}
          >
            {/* Photo */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={blueComp.photoUrl}
              alt={blueComp.name}
              className={`w-full h-full object-cover object-center pointer-events-none transition-transform duration-700 ease-out ${
                userVotedCorner === 'blue' ? 'scale-[1.02]' : 'group-hover:scale-[1.035]'
              }`}
            />

            {/* Editorial Scrims */}
            <div className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/52 to-transparent pointer-events-none" />

            {/* Entry Author Avatar + Handle + Work Title (Unboxed Editorial Typography) */}
            <div className="absolute bottom-3 left-3.5 right-24 md:bottom-4 md:left-4 md:right-28 z-10">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  const authorTag = blueComp.author || undefined;
                  setLightboxData({
                    isOpen: true,
                    onClose: () => setLightboxData(null),
                    photoUrl: blueComp.photoUrl,
                    photos: blueComp.photos || [blueComp.photoUrl],
                    title: blueComp.name,
                    author: authorTag,
                    authorAvatar: blueComp.author ? blueComp.authorAvatar : undefined,
                    authorBio: blueComp.author ? ((blueComp as any).authorBio || `Challenger in ${battle.title}.`) : undefined,
                    category: battle.title,
                    corner: 'blue',
                    opponentName: redComp.name,
                    opponentCorner: 'red',
                    percentage: blueComp.percentage.toFixed(1),
                    opponentPercentage: redComp.percentage.toFixed(1),
                    socialLinks: authorTag ? {
                      instagram: `https://instagram.com/${authorTag.replace('@', '')}`,
                      telegram: `https://t.me/${authorTag.replace('@', '')}`,
                      twitter: `https://x.com/${authorTag.replace('@', '')}`,
                      portfolio: `https://${authorTag.replace('@', '')}.design`,
                    } : undefined,
                    isSelected: userVotedCorner === 'blue',
                    onVote: () => handleVote(blueComp),
                  });
                }}
                className="group/author flex items-center gap-2.5 min-w-0 max-w-full text-left cursor-pointer pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-side-b rounded-md"
                aria-label={`Inspect ${blueComp.name || blueComp.author || 'competitor'} photo`}
              >
                {blueComp.author && blueComp.authorAvatar && (
                  <div className="relative w-7 h-7 md:w-8 md:h-8 rounded-full overflow-hidden border border-side-b/50 shadow-md shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={blueComp.authorAvatar}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <span className="text-[15px] sm:text-base md:text-lg font-semibold text-ink font-display [text-shadow:0_2px_12px_rgba(0,0,0,0.92)] truncate block leading-snug group-hover/author:text-side-b transition-colors">
                    {blueComp.name}
                  </span>
                  {blueComp.author && (
                    <span className="text-[11px] sm:text-xs text-ink/75 font-medium [text-shadow:0_1px_8px_rgba(0,0,0,0.88)] truncate block leading-tight mt-0.5">
                      {blueComp.author}
                    </span>
                  )}
                </div>
              </button>
            </div>

            {/* Percentage & Standing (Symmetrical Bottom-Right) */}
            {hasVoted && (
              <div className="battle-pct-pos z-10 pointer-events-none text-right animate-fade-in">
                <span
                  className={`font-display leading-none block tabular-nums [text-shadow:0_2px_14px_rgba(0,0,0,0.9)] transition-all ${
                    userVotedCorner === 'blue'
                      ? 'font-bold text-2xl sm:text-3xl md:text-4xl text-side-b'
                      : 'font-semibold text-xl sm:text-2xl md:text-3xl text-ink/75'
                  }`}
                >
                  {blueComp.percentage.toFixed(1)}%
                </span>
                <span className="block text-[10px] md:text-[11px] font-semibold text-ink/70 tracking-wide mt-0.5 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
                  {userVotedCorner === 'blue' ? 'Your pick' : 'Standing'}
                </span>
              </div>
            )}

          </div>
        </div>

      {/* ── Bottom Section: Viral Sharing Strip & Navigation Controls ── */}
      <footer className="shrink-0 pt-1 pb-1 space-y-1">
        {hasVoted ? (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-surface border border-line animate-fade-in text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles size={13} className="text-accent shrink-0" />
              <span className="text-[11px] font-bold text-ink truncate">
                Share duel to boost score:
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Telegram */}
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(typeof window !== 'undefined' ? `${window.location.origin}/contest/${battle.id}` : '')}&text=${encodeURIComponent(`⚔️ Vote in ${battle.title}: ${redComp.name} vs ${blueComp.name}!`)}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Share to Telegram"
                className="w-7 h-7 rounded-lg bg-surface-2 hover:bg-surface text-accent flex items-center justify-center transition-colors active:scale-95 border border-line"
              >
                <Send size={13} />
              </a>

              {/* WhatsApp */}
              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`⚔️ Vote in ${battle.title}: ${redComp.name} vs ${blueComp.name}! ${typeof window !== 'undefined' ? `${window.location.origin}/contest/${battle.id}` : ''}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Share to WhatsApp"
                className="w-7 h-7 rounded-lg bg-surface-2 hover:bg-surface text-accent flex items-center justify-center transition-colors active:scale-95 border border-line"
              >
                <Share2 size={13} />
              </a>

              {/* Copy Link */}
              <button
                type="button"
                onClick={handleShare}
                title="Copy Link"
                className="w-7 h-7 rounded-lg bg-surface-2 hover:bg-surface text-ink flex items-center justify-center transition-colors active:scale-95 border border-line"
              >
                {copiedLink ? <Check size={13} className="text-accent" /> : <Copy size={13} />}
              </button>

              {/* Next Battle Button */}
              <button
                type="button"
                onClick={goToNextBattle}
                aria-label="Next battle"
                className="px-2.5 h-7 rounded-lg bg-accent-solid hover:bg-accent-hover text-white font-bold text-[11px] flex items-center gap-1 transition-all active:scale-95 ml-1 whitespace-nowrap"
              >
                <span>Next</span>
                <ChevronDown size={14} />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs text-muted px-1 py-0.5">
            <span className="text-[11px] text-faint">Tap a photo to cast your vote</span>
            <button
              type="button"
              onClick={goToNextBattle}
              aria-label="Skip to next battle"
              className="text-[11px] font-semibold text-muted hover:text-ink flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <span>Skip duel</span>
              <ChevronDown size={14} />
            </button>
          </div>
        )}

        {/* Desktop-only keyboard shortcuts helper */}
        <div className="hidden lg:flex items-center justify-center gap-3 text-[10px] text-faint pt-0.5">
          <span>Keys: <kbd className="px-1.5 py-0.5 rounded bg-surface-2 text-ink font-mono border border-line">1/A</kbd> Left</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-surface-2 text-ink font-mono border border-line">2/D</kbd> Right</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-surface-2 text-ink font-mono border border-line">↓/J</kbd> Next</span>
        </div>
      </footer>

      {/* ── Details Bottom Sheet (State 3: "i" button) ── */}
      {isDetailsOpen && (
        <DetailsSheet battle={battle} onClose={() => setIsDetailsOpen(false)} />
      )}

      {/* ── Battle Participant Details Modal (with Swipe Carousel) ── */}
      {lightboxData && (
        <BattleParticipantModal
          {...lightboxData}
          onClose={() => setLightboxData(null)}
        />
      )}
      </div>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// DetailsSheet Component
// ─────────────────────────────────────────────────────────────────────────────
interface DetailsSheetProps {
  battle: BattleContest;
  onClose: () => void;
}

export function DetailsSheet({ battle, onClose }: DetailsSheetProps) {
  const [showFullRules, setShowFullRules] = useState(false);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-scrim backdrop-blur-xs animate-fade-in flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Contest Details"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-surface-2 rounded-t-3xl border-t border-line p-5 space-y-4 shadow-2xl z-50 animate-slide-up text-ink"
      >
        {/* Drag Handle */}
        <div className="w-10 h-1 rounded-full bg-line-strong mx-auto mb-2" />

        {/* Title */}
        <h2 className="text-xl font-bold text-ink tracking-tight uppercase font-display">
          {battle.title}
        </h2>

        {/* Description */}
        <p className="text-xs sm:text-sm text-muted leading-relaxed font-normal">
          {battle.description}
        </p>

        {/* Key-Value Rows */}
        <div className="space-y-3 pt-2 border-t border-line text-xs">
          <div className="flex items-center justify-between py-1">
            <span className="text-faint font-medium">Format</span>
            <span className="text-ink font-semibold">{battle.format}</span>
          </div>

          <div className="flex items-center justify-between py-1 border-t border-line">
            <span className="text-faint font-medium">Votes / Points</span>
            <span className="text-accent font-bold">{battle.totalVotes} pts</span>
          </div>

          <div className="flex items-center justify-between py-1 border-t border-line">
            <span className="text-faint font-medium">Rules</span>
            <button
              type="button"
              onClick={() => setShowFullRules(!showFullRules)}
              className="text-accent font-bold hover:underline flex items-center gap-1 focus:outline-none"
            >
              <span>{showFullRules ? 'Hide rules' : 'Read →'}</span>
            </button>
          </div>

          {showFullRules && (
            <div className="p-3 bg-surface rounded-xl text-xs text-muted leading-relaxed border border-line animate-fade-in">
              {battle.rules}
            </div>
          )}
        </div>

        {/* Primary Action Button: Join this contest */}
        <Link
          href={`/apply/${battle.id}`}
          className="w-full block py-3.5 rounded-2xl bg-accent-solid hover:bg-accent-hover text-white font-bold text-sm text-center shadow-lg transition-transform active:scale-[0.98] mt-4"
        >
          Join this contest
        </Link>

        {/* Secondary Action: Back to battle */}
        <button
          type="button"
          onClick={onClose}
          className="w-full py-2 text-xs text-muted hover:text-ink transition-colors font-medium text-center focus:outline-none"
        >
          Back to battle
        </button>
      </div>
    </div>
  );
}
