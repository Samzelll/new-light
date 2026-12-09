"use client";

import dynamic from 'next/dynamic';
import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  Bookmark,
  Check,
  X,
  Plus,
  AlertTriangle,
  Flame,
  ArrowRight,
  Camera,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  getContestById,
  getCachedContest,
  Contest,
  updateContestStatus,
  subscribeToContest,
  unsubscribeFromContest,
  isContestSavedLocally,
  getMySubscriptions,
} from '@/services/contestService';
import {
  getParticipants,
  getCachedParticipants,
  Participant,
  addBattleParticipant,
} from '@/services/participantService';
import { castVote, cancelVote, getContestVotes } from '@/services/voteService';
import { ADMIN_BOOTSTRAP_EMAIL } from '@/lib/firebase';
import type { ContestParticipantModalProps } from '@/components/contest/ContestParticipantModal';
import { ContestPage as RegistrationContestPage } from '@/components/contest/RegistrationContestPage';
import { CompletedContestPage } from '@/components/contest/CompletedContestPage';
import { PageHeader } from '@/components/layout/PageHeader';
import type { MainTab } from '@/components/layout/AppHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { useChrome } from '@/components/navigation/ChromeContext';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import {
  getPersistedBattleVotes,
  persistBattleVote,
  removePersistedBattleVote,
} from '@/services/battleDataService';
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
import { LoadingSpinner, PageLoader } from '@/components/common/LoadingSpinner';
import { useCohesiveImageGroup } from '@/hooks/useCohesiveImageGroup';

const BattleDetailsView = dynamic(
  () => import('@/components/battle/BattleDetailsView').then((m) => m.BattleDetailsView),
  { ssr: false, loading: () => <PageLoader fullScreen /> }
);

const ContestParticipantModal = dynamic(
  () => import('@/components/contest/ContestParticipantModal').then((m) => m.ContestParticipantModal),
  { ssr: false }
);

const DEFAULT_COVER = '/img/contests/tennis_court.jpg';

export default function ContestPageClient({
  id: propId,
  initialFrom,
}: {
  id?: string;
  initialFrom?: string;
}) {
  const router = useRouter();
  const routeParams = useParams();
  const searchParams = useSearchParams();
  const { goBack } = useChrome();
  const id =
    (typeof routeParams?.id === 'string'
      ? routeParams.id
      : Array.isArray(routeParams?.id)
      ? routeParams.id[0]
      : propId) || '';

  const fromParam = searchParams.get('from') || initialFrom || 'contests';
  const activeTab: MainTab =
    fromParam === 'battles' || fromParam === 'feed' ? fromParam : 'contests';
  const fallbackBackHref =
    activeTab === 'battles' ? '/?tab=battles' : activeTab === 'feed' ? '/?tab=feed' : '/';

  const { user, profile, isAuthenticated } = useAuth();

  const initialCachedContest = useMemo(() => getCachedContest(id), [id]);
  const initialCachedParticipants = useMemo(
    () => getCachedParticipants(id, 'approved') || [],
    [id]
  );

  const [contest, setContest] = useState<Contest | null>(() => initialCachedContest);
  const [participants, setParticipants] = useState<Participant[]>(() => initialCachedParticipants);
  const [votes, setVotes] = useState<{ id: string; participant_id: string; voter_id: string }[]>([]);
  const [userVotedParticipantId, setUserVotedParticipantId] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !initialCachedContest);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(() => isContestSavedLocally(id));
  const [showStatusSheet, setShowStatusSheet] = useState(false);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [showAllEntries, setShowAllEntries] = useState(false);

  // Creator direct competitor modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCompName, setNewCompName] = useState('');
  const [newCompPhoto, setNewCompPhoto] = useState('');
  const [newCompDesc, setNewCompDesc] = useState('');
  const [addingComp, setAddingComp] = useState(false);

  const [lightboxData, setLightboxData] = useState<ContestParticipantModalProps | null>(null);
  const rulesTriggerRef = useRef<HTMLButtonElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const isCreator = Boolean(
    user &&
      contest &&
      (contest.created_by === user.id ||
        user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL ||
        profile?.role === 'admin' ||
        profile?.role === 'developer')
  );

  const reloadParticipants = async () => {
    const { data: participantsData } = await getParticipants(id, 'all', { forceRefresh: true });
    if (participantsData && participantsData.length > 0) {
      setParticipants(participantsData);
    }
  };

  const handleAddCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompName.trim() || !newCompPhoto.trim()) {
      showToast('Please provide entry title and photo URL.');
      return;
    }
    if (!contest) return;

    setAddingComp(true);
    const { error: addErr } = await addBattleParticipant({
      contestId: contest.id,
      name: newCompName.trim(),
      photoUrl: newCompPhoto.trim(),
      description: newCompDesc.trim(),
    });

    if (addErr) {
      showToast(addErr);
    } else {
      setNewCompName('');
      setNewCompPhoto('');
      setNewCompDesc('');
      setShowAddModal(false);
      showToast('Entry added successfully');
      await reloadParticipants();
    }
    setAddingComp(false);
  };

  const handleChangeStatus = async (newStatus: Contest['status']) => {
    if (!contest) return;
    const { error: statusErr } = await updateContestStatus(contest.id, newStatus);
    if (statusErr) {
      showToast(statusErr);
    } else {
      setContest((prev) => (prev ? { ...prev, status: newStatus } : null));
      showToast(`Status updated to ${newStatus}`);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const warmContest = getCachedContest(id);
    const warmParticipants = getCachedParticipants(id, 'approved');

    if (warmContest) {
      setContest(warmContest);
      setLoading(false);
    } else {
      setLoading(true);
    }
    if (warmParticipants && warmParticipants.length > 0) {
      setParticipants(warmParticipants);
    }

    async function loadData() {
      setError(null);
      setIsSubscribed(isContestSavedLocally(id));
      getMySubscriptions()
        .then((res) => {
          if (!cancelled && res.data?.includes(id)) {
            setIsSubscribed(true);
          }
        })
        .catch(() => {});

      const [contestRes, participantsRes, votesRes] = await Promise.all([
        getContestById(id),
        getParticipants(id, 'approved'),
        getContestVotes(id).catch(() => ({
          data: [] as { id: string; participant_id: string; voter_id: string }[],
          error: null,
        })),
      ]);

      if (cancelled) return;

      const { data: contestData, error: contestError } = contestRes;
      if (contestError || !contestData) {
        setError(contestError || 'Contest not found');
        setLoading(false);
        return;
      }
      setContest(contestData);

      // Battle contests hand off straight to BattleDetailsView — avoid duplicate battle fetches
      if (contestData.type === 'battle') {
        setLoading(false);
        return;
      }

      const currentParts = participantsRes.data || [];
      if (cancelled) return;
      setParticipants(currentParts);

      let initialVotes =
        (votesRes?.data as { id: string; participant_id: string; voter_id: string }[]) || [];
      try {
        const persisted = getPersistedBattleVotes();
        const localVote =
          persisted[id] ||
          (typeof window !== 'undefined' ? localStorage.getItem(`contest_vote_${id}`) : null);
        if (localVote) {
          setUserVotedParticipantId(localVote);
          if (!initialVotes.some((v) => v.participant_id === localVote)) {
            initialVotes = [
              ...initialVotes,
              {
                id: `local_p_${Date.now()}`,
                participant_id: localVote,
                voter_id: user?.id || 'guest',
              },
            ];
          }
        }
      } catch {}

      setVotes(initialVotes);
      setLoading(false);
    }

    loadData();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!user?.id || votes.length === 0) return;
    const myVote = votes.find((v) => v.voter_id === user.id);
    if (myVote) {
      setUserVotedParticipantId(myVote.participant_id);
    }
  }, [user?.id, votes]);

  const userHasApplied = user ? participants.some((p) => p.user_id === user.id) : false;

  const handleToggleVote = async (participantId: string) => {
    if (!isAuthenticated || !user) {
      showToast('Please sign in to vote.');
      return;
    }

    if (userVotedParticipantId === participantId) {
      try {
        await cancelVote({ contestId: id });
      } catch {}
      removePersistedBattleVote(id);
      if (typeof window !== 'undefined') {
        localStorage.removeItem(`contest_vote_${id}`);
      }
      setUserVotedParticipantId(null);
      setVotes((prev) =>
        prev.filter((v) => v.voter_id !== user.id && v.participant_id !== participantId)
      );
      showToast('Vote removed');
      return;
    }

    if (userVotedParticipantId) {
      try {
        await cancelVote({ contestId: id });
      } catch {}
    }

    persistBattleVote(id, participantId);
    if (typeof window !== 'undefined') {
      localStorage.setItem(`contest_vote_${id}`, participantId);
    }

    const { error: voteErr } = await castVote({
      contestId: id,
      stageId: id,
      groupId: id,
      participantId,
      trustWeight: 1.0,
    });

    if (voteErr && !voteErr.toLowerCase().includes('duplicate')) {
      showToast(voteErr);
    } else {
      setUserVotedParticipantId(participantId);
      setVotes((prev) => [
        ...prev.filter((v) => v.voter_id !== user.id),
        { id: `local_${Date.now()}`, participant_id: participantId, voter_id: user.id },
      ]);
      const targetP = participants.find((p) => p.id === participantId);
      const name = targetP?.submission_data?.name || targetP?.profiles?.display_name || 'Entry';
      showToast(`Vote for ${name} recorded`);
    }
  };

  const getParticipantVoteCount = useCallback(
    (pId: string) => {
      const direct = votes.filter((v) => v.participant_id === pId).length;
      if (direct > 0) return direct;
      const participant = participants.find((p) => p.id === pId);
      return Number((participant?.submission_data as { votes?: number } | undefined)?.votes ?? 0);
    },
    [votes, participants]
  );

  const totalVotes = useMemo(() => {
    const directTotal = votes.length;
    if (directTotal > 0) return directTotal;
    return participants.reduce(
      (acc, p) => acc + Number((p.submission_data as { votes?: number } | undefined)?.votes ?? 0),
      0
    );
  }, [votes, participants]);

  const getParticipantVotePercent = useCallback(
    (pId: string) => {
      const count = getParticipantVoteCount(pId);
      if (totalVotes === 0) {
        return participants.length > 0 ? Math.round(100 / participants.length) : 0;
      }
      return Math.round((count / totalVotes) * 100);
    },
    [getParticipantVoteCount, totalVotes, participants.length]
  );

  const sortedParticipants = useMemo(() => {
    return [...participants].sort((a, b) => {
      const vB = getParticipantVoteCount(b.id);
      const vA = getParticipantVoteCount(a.id);
      if (vB !== vA) return vB - vA;
      return a.id.localeCompare(b.id);
    });
  }, [participants, getParticipantVoteCount]);

  const handleToggleSubscribe = async () => {
    const next = !isSubscribed;
    setIsSubscribed(next);
    try {
      if (next) {
        await subscribeToContest(id);
      } else {
        await unsubscribeFromContest(id);
      }
    } catch {}
    showToast(next ? 'Saved to your favorites' : 'Removed from saved');
  };

  const handleVoteInContest = async () => {
    if (!contest) return;
    if (!isSubscribed) {
      setIsSubscribed(true);
      try {
        await subscribeToContest(contest.id);
      } catch {}
    }
    router.push(`/?tab=feed&contest=${encodeURIComponent(contest.id)}&subscribed=1`);
  };

  const handleShareContest = async () => {
    if (!contest) return;
    const shareUrl =
      typeof window !== 'undefined' ? `${window.location.origin}/contest/${contest.id}` : '';
    const shareText = `Contest "${contest.title}" on Opinion Net`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: contest.title,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {}
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Contest link copied');
      } catch {}
    }
  };

  const handleGoBack = () => {
    goBack(fallbackBackHref);
  };

  const handleCloseRules = () => {
    setIsRulesOpen(false);
    setTimeout(() => rulesTriggerRef.current?.focus(), 50);
  };

  const visibleEntries = useMemo(
    () => (showAllEntries ? sortedParticipants : sortedParticipants.slice(0, 8)),
    [showAllEntries, sortedParticipants]
  );

  const visibleEntryPhotoUrls = useMemo(
    () =>
      visibleEntries.map((p) => {
        const rawPhoto = p.submission_data?.photos?.[0];
        return rawPhoto ? resolveImageUrl(rawPhoto, 'submissions') : DEFAULT_COVER;
      }),
    [visibleEntries]
  );

  const { ready: entriesPhotosReady } = useCohesiveImageGroup(visibleEntryPhotoUrls, {
    enabled: Boolean(
      !loading &&
        contest &&
        contest.type !== 'battle' &&
        contest.status !== 'registration' &&
        contest.status !== 'completed' &&
        visibleEntryPhotoUrls.length > 0
    ),
    timeoutMs: 1400,
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-bg text-ink font-sans flex flex-col">
        <PageHeader backHref={fallbackBackHref} activeTab={activeTab} />
        <div className="flex-1 flex items-center justify-center p-6">
          <LoadingSpinner size="lg" />
        </div>
      </div>
    );
  }

  if (error || !contest) {
    return (
      <div className="min-h-screen bg-bg text-ink font-sans flex flex-col">
        <PageHeader backHref={fallbackBackHref} activeTab={activeTab} />
        <PageShell
          size="narrow"
          className="flex-1 flex flex-col items-center justify-center text-center py-20"
        >
          <div className="w-14 h-14 rounded-full bg-surface border border-line flex items-center justify-center mb-4 text-accent">
            <AlertTriangle size={24} />
          </div>
          <h2 className="text-xl font-bold text-ink font-display">
            {error === 'Row not found'
              ? 'Contest or duel not found'
              : error || 'Contest not found'}
          </h2>
          <p className="text-sm text-muted mt-2 max-w-sm leading-relaxed">
            This entry may have concluded or moved. Return to the active contests catalog.
          </p>
          <div className="flex items-center justify-center gap-3 mt-6">
            <Link
              href={fallbackBackHref}
              className="px-5 py-2.5 rounded-full bg-accent-solid hover:bg-accent-hover text-white text-sm font-semibold transition-all active:scale-95"
            >
              Back to Contests
            </Link>
            <button
              type="button"
              onClick={handleGoBack}
              className="px-5 py-2.5 rounded-full bg-surface border border-line-strong text-sm font-semibold text-ink hover:bg-surface-2 transition-all"
            >
              Go back
            </button>
          </div>
        </PageShell>
      </div>
    );
  }

  if (contest.type === 'battle') {
    return (
      <BattleDetailsView
        battleId={contest.id}
        activeTab={activeTab}
        backHref={fallbackBackHref}
      />
    );
  }

  if (contest.status === 'registration') {
    return (
      <RegistrationContestPage
        contest={contest}
        participants={participants}
        userHasApplied={userHasApplied}
        activeTab={activeTab}
        backHref={fallbackBackHref}
      />
    );
  }

  if (contest.status === 'completed') {
    return (
      <>
        <CompletedContestPage
          contest={contest}
          participants={participants}
          getParticipantVoteCount={getParticipantVoteCount}
          getParticipantVotePercent={getParticipantVotePercent}
          totalVotes={totalVotes}
          isSaved={isSubscribed}
          onToggleSave={handleToggleSubscribe}
          onShare={handleShareContest}
          isCreator={isCreator}
          onOpenManage={() => setShowStatusSheet(true)}
          toastMessage={toastMessage}
          activeTab={activeTab}
          backHref={fallbackBackHref}
        />

        {/* Creator Management Sheet if opened from Completed view */}
        {showStatusSheet && (
          <div className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4">
            <div
              className="absolute inset-0 bg-scrim backdrop-blur-xs"
              onClick={() => setShowStatusSheet(false)}
            />
            <div className="relative w-full max-w-lg bg-surface-2 border-t md:border border-line rounded-t-[24px] md:rounded-[24px] p-6 space-y-4 z-10 pb-safe md:pb-6 text-ink shadow-2xl">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <h3 className="text-base font-bold text-ink font-display">Contest status</h3>
                <button
                  type="button"
                  onClick={() => setShowStatusSheet(false)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full bg-surface border border-line flex items-center justify-center text-muted hover:text-ink"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-2">
                {(
                  [
                    { key: 'active', label: 'Active (Voting)' },
                    { key: 'registration', label: 'Registration Open' },
                    { key: 'paused', label: 'Paused' },
                    { key: 'completed', label: 'Completed' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      handleChangeStatus(opt.key);
                      setShowStatusSheet(false);
                    }}
                    className={`w-full p-3 rounded-xl border text-left text-sm font-semibold flex items-center justify-between ${
                      contest.status === opt.key
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-line bg-surface text-ink hover:bg-surface-2'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {contest.status === opt.key && <Check size={15} />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  /* ════════════════════════════════════════════════════════════════════════ */
  /* ── ACTIVE / VOTING CONTEST VIEW ──────────────────────────────────────── */
  /* ════════════════════════════════════════════════════════════════════════ */
  const fallbackPhoto = participants[0]?.submission_data?.photos?.[0]
    ? resolveImageUrl(participants[0].submission_data.photos[0], 'submissions')
    : DEFAULT_COVER;
  const galleryPhotos = getContestGalleryPhotos(contest, fallbackPhoto);
  const tags = getContestTags(contest);
  const quickRules = getSanitizedQuickRules(contest);
  const rulesSections = getSanitizedRulesSections(contest);

  const openEntryLightbox = (p: Participant, idx: number) => {
    const rawPhoto = p.submission_data?.photos?.[0];
    const photoUrl = rawPhoto ? resolveImageUrl(rawPhoto, 'submissions') : galleryPhotos[0];
    const submissionPhotos =
      p.submission_data?.photos && p.submission_data.photos.length > 0
        ? p.submission_data.photos.map((ph: string) => resolveImageUrl(ph, 'submissions'))
        : [photoUrl];
    const name =
      p.submission_data?.name ||
      p.profiles?.display_name ||
      p.profiles?.username ||
      `Entry #${idx + 1}`;

    setLightboxData({
      isOpen: true,
      onClose: () => setLightboxData(null),
      photoUrl,
      photos: submissionPhotos,
      title: name,
      rank: idx + 1,
      totalParticipants: participants.length,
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
      rulesVerified: true,
      submissionDate: p.submitted_at ? new Date(p.submitted_at).toLocaleDateString() : undefined,
      isSelected: userVotedParticipantId === p.id,
      percentage: getParticipantVotePercent(p.id),
      onVote: () => handleToggleVote(p.id),
    });
  };

  const renderVotingActions = (compactMobile = false) => (
    <div className="flex items-center gap-2.5 w-full">
      <button
        type="button"
        onClick={handleVoteInContest}
        className="flex-1 h-12 px-5 rounded-xl bg-accent-solid hover:bg-accent-hover active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer whitespace-nowrap"
      >
        <Flame size={16} strokeWidth={2.2} />
        <span>Vote in this contest</span>
        <ArrowRight size={15} strokeWidth={2.2} />
      </button>

      <button
        type="button"
        onClick={handleToggleSubscribe}
        aria-label={isSubscribed ? 'Remove from saved' : 'Save contest'}
        className={`h-12 px-4 rounded-xl border text-sm font-semibold transition-colors flex items-center justify-center gap-2 shrink-0 cursor-pointer whitespace-nowrap ${
          isSubscribed
            ? 'bg-accent/15 border-accent/50 text-accent-soft'
            : 'bg-surface hover:bg-surface-2 border-line text-ink'
        }`}
      >
        <Bookmark
          size={16}
          strokeWidth={2.1}
          className={isSubscribed ? 'fill-accent text-accent' : ''}
        />
        {!compactMobile && <span>{isSubscribed ? 'Saved' : 'Save'}</span>}
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-bg text-ink font-sans selection:bg-accent/30 pb-24 lg:pb-16">
      <PageHeader backHref={fallbackBackHref} activeTab={activeTab} />

      <ContestToast message={toastMessage} />

      <main className="mx-auto w-full max-w-[1320px] page-edge-pad py-4 sm:py-6 lg:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 lg:items-start">
          {/* ── LEFT COLUMN: 1–4 Reference Photos + Entries Showcase ── */}
          <div className="lg:col-span-6 space-y-6">
            <ContestMediaGallery photos={galleryPhotos} title={contest.title} />

            {/* Participating Entries Preview */}
            <section className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-line pb-2.5">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-ink font-display">
                    Contest Entries
                  </h2>
                  <p className="text-xs text-muted mt-0.5">
                    Inspect any entry in full resolution or vote through the Feed stream
                  </p>
                </div>
                <span className="text-xs text-muted font-medium tabular-nums shrink-0">
                  {participants.length} entries
                </span>
              </div>

              {participants.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-surface border border-line space-y-2">
                  <div className="mx-auto w-11 h-11 rounded-full bg-surface-2 border border-line flex items-center justify-center text-muted">
                    <Camera size={20} />
                  </div>
                  <p className="text-sm text-muted">Entries are being prepared for voting.</p>
                </div>
              ) : (
                <>
                  <div className="relative min-h-[180px]">
                    {!entriesPhotosReady && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center py-10">
                        <LoadingSpinner size="md" />
                      </div>
                    )}
                    <div
                      className={`grid grid-cols-2 sm:grid-cols-4 card-gap transition-opacity duration-300 ease-out ${
                        entriesPhotosReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      }`}
                    >
                      {visibleEntries.map((p, idx) => {
                        const rawPhoto = p.submission_data?.photos?.[0];
                        const photoUrl = rawPhoto
                          ? resolveImageUrl(rawPhoto, 'submissions')
                          : galleryPhotos[0];
                        const name =
                          p.submission_data?.name ||
                          p.profiles?.display_name ||
                          p.profiles?.username ||
                          `Entry #${idx + 1}`;
                        const percent = getParticipantVotePercent(p.id);

                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => openEntryLightbox(p, idx)}
                            className="group relative aspect-[4/5] rounded-xl overflow-hidden bg-surface border border-line hover:border-accent/60 text-left transition-colors cursor-pointer"
                          >
                            <Image
                              src={photoUrl}
                              alt={name}
                              fill
                              unoptimized={shouldBeUnoptimized(photoUrl)}
                              sizes="(max-width: 640px) 50vw, 180px"
                              className="object-cover group-hover:scale-105 transition-transform duration-300"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent pointer-events-none" />
                            <div className="absolute inset-x-2 bottom-2 flex items-end justify-between gap-1.5">
                              <span className="text-[11px] font-semibold text-white truncate">
                                {name}
                              </span>
                              {totalVotes > 0 && (
                                <span className="text-[11px] font-bold font-display text-accent tabular-nums shrink-0">
                                  {percent}%
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {sortedParticipants.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllEntries((prev) => !prev)}
                      className="w-full py-2.5 rounded-xl bg-surface hover:bg-surface-2 border border-line text-xs font-semibold text-ink transition-colors cursor-pointer"
                    >
                      {showAllEntries
                        ? 'Show fewer entries'
                        : `Show all entries (${sortedParticipants.length})`}
                    </button>
                  )}
                </>
              )}
            </section>
          </div>

          {/* ── RIGHT COLUMN: Sticky Contest Details Panel ── */}
          <div className="lg:col-span-6 lg-sticky rounded-2xl bg-surface border border-line p-4 sm:p-6 lg:p-7 space-y-5">
            {/* Eyebrow + Save/Share Controls */}
            <div className="flex items-start justify-between gap-3">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-accent pt-1">
                Voting live · {contest.categories?.name || 'Featured Contest'}
              </p>
              <ContestDetailActions
                isSaved={isSubscribed}
                onToggleSave={handleToggleSubscribe}
                onShare={handleShareContest}
                onManage={isCreator ? () => setShowStatusSheet(true) : undefined}
              />
            </div>

            {/* Title, Description, Tags */}
            <div className="space-y-2.5">
              <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-bold tracking-tight text-ink leading-tight font-display">
                {contest.title}
              </h1>
              {contest.description && (
                <p className="text-muted text-sm leading-relaxed">{contest.description}</p>
              )}
              <div className="pt-1">
                <ContestTagsRow tags={tags} />
              </div>
            </div>

            {/* Participants Ratio + Dates + Stage 1/2/3 Schedule */}
            <ContestTimelineBlock
              contest={contest}
              entriesCount={participants.length}
              showStages
            />

            {/* Sponsors Block */}
            <ContestSponsorsBlock sponsors={contest.sponsors} />

            {/* Rules Summary + Detailed Rules Link */}
            <div className="space-y-2.5 pt-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Rules
              </div>
              <div className="space-y-2">
                {quickRules.map((rule, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 text-xs sm:text-[13px] text-ink/90"
                  >
                    <Check size={14} className="text-accent shrink-0 mt-0.5" strokeWidth={2.5} />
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

            {/* Desktop Primary CTA: Registration Closed -> Vote in Feed + Save */}
            <div className="hidden lg:block pt-4 border-t border-line space-y-2">
              {renderVotingActions(false)}
              <p className="text-[11px] text-faint text-center">
                Registration is closed · Voting opens this contest directly in your Feed
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Sticky Bottom CTA */}
      <div className="fixed bottom-0 inset-x-0 p-3.5 pb-safe bg-gradient-to-t from-bg via-bg/95 to-transparent z-[60] pointer-events-none lg:hidden">
        <div className="pointer-events-auto mx-auto max-w-lg">
          {renderVotingActions(true)}
        </div>
      </div>

      {/* Detailed Rules Modal */}
      <DetailedRulesModal
        isOpen={isRulesOpen}
        onClose={handleCloseRules}
        rulesSections={rulesSections}
        contestTitle={contest.title}
      />

      {/* Full-Resolution Entry Viewer */}
      {lightboxData && <ContestParticipantModal {...lightboxData} />}

      {/* Creator Status Management Sheet */}
      {showStatusSheet && (
        <div className="fixed inset-0 z-[90] flex items-end md:items-center justify-center md:p-4">
          <div
            className="absolute inset-0 bg-scrim backdrop-blur-xs transition-opacity"
            onClick={() => setShowStatusSheet(false)}
          />

          <div className="relative w-full max-w-lg bg-surface-2 border-t md:border border-line rounded-t-[24px] md:rounded-[24px] p-6 space-y-4 z-10 animate-fade-in pb-safe md:pb-6 text-ink shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-bold text-ink font-display">Contest status</h3>
                <p className="text-xs text-muted mt-0.5">Organizer management controls</p>
              </div>
              <button
                type="button"
                onClick={() => setShowStatusSheet(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-surface hover:bg-surface-2 border border-line flex items-center justify-center text-muted hover:text-ink"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              {(
                [
                  {
                    key: 'active',
                    label: 'Active (Voting)',
                    desc: 'Open for live community voting',
                  },
                  {
                    key: 'registration',
                    label: 'Registration open',
                    desc: 'Open for entry submissions',
                  },
                  {
                    key: 'paused',
                    label: 'Paused',
                    desc: 'Temporarily on hold',
                  },
                  {
                    key: 'completed',
                    label: 'Completed',
                    desc: 'Finalized with Top 10 podium',
                  },
                ] as const
              ).map((opt) => {
                const isCurrent = contest.status === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      handleChangeStatus(opt.key);
                      setShowStatusSheet(false);
                    }}
                    className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between transition-colors ${
                      isCurrent
                        ? 'border-accent bg-accent/15'
                        : 'border-line bg-surface hover:bg-surface-2'
                    }`}
                  >
                    <div>
                      <div
                        className={`text-sm font-bold ${
                          isCurrent ? 'text-accent font-display' : 'text-ink'
                        }`}
                      >
                        {opt.label}
                      </div>
                      <div className="text-xs text-muted mt-0.5">{opt.desc}</div>
                    </div>
                    {isCurrent && (
                      <span className="w-6 h-6 rounded-full bg-accent text-on-accent flex items-center justify-center shrink-0">
                        <Check size={14} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => {
                  setShowStatusSheet(false);
                  setShowAddModal(true);
                }}
                className="w-full py-3 rounded-xl bg-surface hover:bg-surface-2 border border-line-strong text-xs font-semibold text-ink transition-colors flex items-center justify-center gap-2"
              >
                <Plus size={14} />
                <span>Directly add competitor</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Creator Add Competitor Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-scrim backdrop-blur-xs"
            onClick={() => setShowAddModal(false)}
          />
          <form
            onSubmit={handleAddCompetitor}
            className="relative w-full max-w-md bg-surface-2 border border-line rounded-2xl p-6 space-y-4 z-10 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-base font-bold text-ink font-display">Add competitor</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-surface border border-line flex items-center justify-center text-muted hover:text-ink"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Entry title</label>
                <input
                  type="text"
                  required
                  value={newCompName}
                  onChange={(e) => setNewCompName(e.target.value)}
                  placeholder="e.g. Dusk Horizon"
                  className="w-full rounded-xl bg-surface border border-line px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Photo URL</label>
                <input
                  type="url"
                  required
                  value={newCompPhoto}
                  onChange={(e) => setNewCompPhoto(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl bg-surface border border-line px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  value={newCompDesc}
                  onChange={(e) => setNewCompDesc(e.target.value)}
                  placeholder="Short caption..."
                  className="w-full rounded-xl bg-surface border border-line px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-accent resize-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-surface border border-line text-sm font-semibold text-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addingComp}
                className="flex-1 py-2.5 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-sm font-semibold disabled:opacity-60"
              >
                {addingComp ? 'Adding...' : 'Add entry'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
