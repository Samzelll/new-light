"use client";

import dynamic from 'next/dynamic';
import { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { Bookmark, MoreHorizontal, Check, Trash2, X, Plus, Share2, AlertTriangle, Camera } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  getContestById,
  Contest,
  updateContestStatus,
  subscribeToContest,
  unsubscribeFromContest,
  isContestSavedLocally,
  getMySubscriptions,
} from '@/services/contestService';
import { getParticipants, Participant, addBattleParticipant, deleteParticipant } from '@/services/participantService';
import { castVote, cancelVote, getContestVotes } from '@/services/voteService';
import { ADMIN_BOOTSTRAP_EMAIL } from '@/lib/firebase';
import type { ContestParticipantModalProps } from '@/components/contest/ContestParticipantModal';
import { ContestPage as RegistrationContestPage } from '@/components/contest/RegistrationContestPage';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageShell } from '@/components/navigation/PageShell';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import {
  getPersistedBattleVotes,
  persistBattleVote,
  removePersistedBattleVote,
  getBattle,
} from '@/services/battleDataService';

const BattleDetailsView = dynamic(
  () => import('@/components/battle/BattleDetailsView').then((m) => m.BattleDetailsView),
  { ssr: false }
);

const ContestParticipantModal = dynamic(
  () => import('@/components/contest/ContestParticipantModal').then((m) => m.ContestParticipantModal),
  { ssr: false }
);

const DEFAULT_COVER = '/img/contests/tennis_court.jpg';

const DEFAULT_RULES_RU = [
  'Принимаются только оригинальные фото без сильной обработки',
  'Один голос на конкурс, его можно изменить в любой момент',
  'Голосование бессрочное, работы можно добавлять в любое время',
];

const DEFAULT_RULES_EN = [
  'Only original photography without heavy post-processing is accepted',
  'One vote per contest; can be changed or undone at any time',
  'Ongoing continuous contest: new entries can be added anytime',
];

const DEFAULT_BATTLE_RULES_RU = [
  '1v1 дуэль двух участников в реальном времени',
  'Один голос на дуэль, его можно изменить в любой момент',
  'Статистика и процентный перевес обновляются мгновенно',
];

const DEFAULT_BATTLE_RULES_EN = [
  'Real-time 1v1 duel between two competitors',
  'One vote per duel; can be changed or undone at any time',
  'Live percentages and split update instantly',
];

export default function ContestPageClient({ id: propId }: { id?: string }) {
  const router = useRouter();
  const routeParams = useParams();
  const id =
    (typeof routeParams?.id === 'string'
      ? routeParams.id
      : Array.isArray(routeParams?.id)
      ? routeParams.id[0]
      : propId) || '';

  const { user, profile, isAuthenticated } = useAuth();

  const [contest, setContest] = useState<Contest | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [votes, setVotes] = useState<{ id: string; participant_id: string; voter_id: string }[]>([]);
  const [userVotedParticipantId, setUserVotedParticipantId] = useState<string | null>(null);
  const [submittingVoteId, setSubmittingVoteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [showStatusSheet, setShowStatusSheet] = useState(false);
  const [showAllEntries, setShowAllEntries] = useState(false);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  // Creator direct competitor modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCompName, setNewCompName] = useState('');
  const [newCompPhoto, setNewCompPhoto] = useState('');
  const [newCompDesc, setNewCompDesc] = useState('');
  const [addingComp, setAddingComp] = useState(false);

  const [lightboxData, setLightboxData] = useState<ContestParticipantModalProps | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  const isCreator = Boolean(
    user &&
      contest &&
      (contest.created_by === user.id ||
        user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL ||
        profile?.role === 'admin')
  );

  // Detect Russian/Cyrillic content for adaptive copy matching localized contests
  const isRu = useMemo(() => {
    if (!contest) return false;
    return /[а-яё]/i.test(contest.title + ' ' + (contest.description || ''));
  }, [contest]);

  const reloadParticipants = async () => {
    const { data: participantsData } = await getParticipants(id, 'all');
    if (participantsData && participantsData.length > 0) {
      setParticipants(participantsData);
    }
  };

  const handleDeleteCompetitor = async (participantId: string) => {
    const { success, error: delErr } = await deleteParticipant(participantId);
    if (success) {
      setParticipants((prev) => prev.filter((p) => p.id !== participantId));
      await reloadParticipants();
      showToast(isRu ? 'Работа удалена' : 'Entry removed.');
    } else if (delErr) {
      showToast(delErr);
    }
  };

  const handleAddCompetitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompName.trim() || !newCompPhoto.trim()) {
      showToast(isRu ? 'Укажите название и ссылку на фото' : 'Please provide name and photo URL.');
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
      showToast(isRu ? 'Работа успешно добавлена!' : 'Competitor added successfully!');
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
      showToast(isRu ? `Статус обновлён: ${newStatus}` : `Status updated to ${newStatus}`);
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoading(true);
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
        getContestVotes(id).catch(() => ({ data: [] as { id: string; participant_id: string; voter_id: string }[], error: null })),
      ]);

      if (cancelled) return;

      const { data: contestData, error: contestError } = contestRes;
      if (contestError || !contestData) {
        setError(contestError || 'Contest not found');
        setLoading(false);
        return;
      }
      setContest(contestData);

      let currentParts = participantsRes.data || [];

      if (contestData.type === 'battle') {
        try {
          const battleData = await getBattle(id);
          if (!cancelled && battleData) {
            if (battleData.userVotedId) {
              setUserVotedParticipantId(battleData.userVotedId);
            }
            if (currentParts.length < 2 && battleData.competitors?.length >= 2) {
              const syntheticParts: Participant[] = battleData.competitors.map((c) => ({
                id: c.id,
                contest_id: id,
                user_id: c.id,
                submission_data: {
                  name: c.name,
                  photos: c.photos || (c.photoUrl ? [c.photoUrl] : []),
                  description: c.authorBio || '',
                  votes: c.votes,
                },
                status: 'approved',
                admin_note: null,
                submitted_at: new Date().toISOString(),
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              }));
              currentParts = syntheticParts;
            }
          }
        } catch (bErr) {
          console.warn('Battle data fetch note:', bErr);
        }
      }

      if (cancelled) return;
      setParticipants(currentParts);

      let initialVotes = (votesRes?.data as { id: string; participant_id: string; voter_id: string }[]) || [];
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
              { id: `local_p_${Date.now()}`, participant_id: localVote, voter_id: user?.id || 'guest' },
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
      showToast(isRu ? 'Войдите в аккаунт, чтобы проголосовать' : 'Please sign in to vote.');
      return;
    }

    if (userVotedParticipantId === participantId) {
      setSubmittingVoteId(participantId);
      try {
        await cancelVote({ contestId: id });
      } catch (err) {
        console.warn('Cancel vote error:', err);
      }
      removePersistedBattleVote(id);
      if (typeof window !== 'undefined') {
        localStorage.removeItem(`contest_vote_${id}`);
      }
      setUserVotedParticipantId(null);
      setVotes((prev) => prev.filter((v) => v.voter_id !== user.id && v.participant_id !== participantId));
      setSubmittingVoteId(null);
      showToast(isRu ? 'Голос отменён' : 'Vote removed.');
      return;
    }

    setSubmittingVoteId(participantId);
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
      const name = targetP?.submission_data?.name || targetP?.profiles?.display_name || 'Participant';
      showToast(isRu ? `Голос за «${name}» учтён!` : `Vote for ${name} recorded!`);
    }
    setSubmittingVoteId(null);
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
      const pB = getParticipantVotePercent(b.id);
      const pA = getParticipantVotePercent(a.id);
      if (pB !== pA) return pB - pA;
      return b.id.localeCompare(a.id);
    });
  }, [participants, getParticipantVotePercent]);

  const INITIAL_LIMIT = 8;
  const displayedParticipants = showAllEntries
    ? sortedParticipants
    : sortedParticipants.slice(0, INITIAL_LIMIT);

  const rulesList = useMemo(() => {
    if (contest?.rules && contest.rules.trim()) {
      const splitLines = contest.rules
        .split(/\n+/)
        .map((r) => r.replace(/^[-*•\d.)\s]+/, '').trim())
        .filter(Boolean);
      if (splitLines.length > 0) {
        return splitLines.slice(0, 3);
      }
    }
    if (contest?.type === 'battle') {
      return isRu ? DEFAULT_BATTLE_RULES_RU : DEFAULT_BATTLE_RULES_EN;
    }
    return isRu ? DEFAULT_RULES_RU : DEFAULT_RULES_EN;
  }, [contest?.rules, contest?.type, isRu]);

  const votedParticipant = useMemo(() => {
    if (!userVotedParticipantId) return null;
    return participants.find((p) => p.id === userVotedParticipantId) || null;
  }, [userVotedParticipantId, participants]);

  const votedParticipantName = useMemo(() => {
    if (!votedParticipant) return '';
    return (
      votedParticipant.submission_data?.name ||
      votedParticipant.profiles?.display_name ||
      votedParticipant.profiles?.username ||
      (isRu ? 'Участник' : 'Participant')
    );
  }, [votedParticipant, isRu]);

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
    showToast(
      next
        ? isRu
          ? 'Сохранено в профиле'
          : 'Saved to your profile'
        : isRu
        ? 'Удалено из сохранённых'
        : 'Removed from saved'
    );
  };

  const handleShareContest = async () => {
    if (!contest) return;
    const shareUrl = typeof window !== 'undefined' ? `${window.location.origin}/contest/${contest.id}` : '';
    const shareText = isRu
      ? `Конкурс «${contest.title}» в Opinion Net. Проголосуй за лучшие работы:`
      : `Contest "${contest.title}" on Opinion Net. Vote for top entries:`;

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
        showToast(isRu ? 'Ссылка скопирована' : 'Contest link copied');
      } catch {}
    }
  };

  const handleGoBack = () => {
    router.push('/');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg text-ink font-sans">
        <PageHeader backHref="/" />
        <PageShell size="wide">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
            <div className="lg:col-span-5 space-y-4">
              <div className="w-full h-[280px] bg-surface rounded-2xl animate-pulse border border-line" />
              <div className="h-8 w-3/4 bg-surface rounded-xl animate-pulse border border-line" />
              <div className="h-24 bg-surface rounded-2xl animate-pulse border border-line" />
            </div>
            <div className="lg:col-span-7 space-y-3">
              <div className="h-7 w-44 bg-surface rounded-lg animate-pulse border border-line" />
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-22 bg-surface rounded-2xl animate-pulse border border-line" />
              ))}
            </div>
          </div>
        </PageShell>
      </div>
    );
  }

  if (error || !contest) {
    return (
      <div className="min-h-screen bg-bg text-ink font-sans flex flex-col">
        <PageHeader title="Contest" backHref="/" />
        <PageShell size="narrow" className="flex-1 flex flex-col items-center justify-center text-center py-20">
          <div className="w-14 h-14 rounded-full bg-surface border border-line flex items-center justify-center mb-4 text-accent">
            <AlertTriangle size={24} />
          </div>
          <h2 className="text-xl font-bold text-ink font-display">
            {error === 'Row not found'
              ? isRu
                ? 'Конкурс или дуэль не найдены'
                : 'Contest or duel not found'
              : error || (isRu ? 'Конкурс не найден' : 'Contest not found')}
          </h2>
          <p className="text-sm text-muted mt-2 max-w-sm leading-relaxed">
            {isRu
              ? 'Возможно, страница была завершена или перемещена. Вы можете вернуться к ленте.'
              : 'This entry may have concluded or moved. Return to the active spotlight feed.'}
          </p>
          <div className="flex items-center justify-center gap-3 mt-6">
            <Link
              href="/"
              className="px-5 py-2.5 rounded-full bg-accent-solid hover:bg-accent-hover text-white text-sm font-semibold transition-all active:scale-95"
            >
              {isRu ? 'На главную' : 'Back to Contests'}
            </Link>
            <button
              type="button"
              onClick={handleGoBack}
              className="px-5 py-2.5 rounded-full bg-surface border border-line-strong text-sm font-semibold text-ink hover:bg-surface-2 transition-all"
            >
              {isRu ? 'Назад' : 'Go back'}
            </button>
          </div>
        </PageShell>
      </div>
    );
  }

  if (contest.type === 'battle') {
    return <BattleDetailsView battleId={contest.id} onBack={handleGoBack} />;
  }

  if (contest.status === 'registration') {
    return (
      <RegistrationContestPage
        contest={contest}
        participants={participants}
        userHasApplied={userHasApplied}
      />
    );
  }

  const coverUrl =
    contest.cover_url ||
    (participants[0]?.submission_data?.photos?.[0]
      ? resolveImageUrl(participants[0].submission_data.photos[0], 'submissions')
      : DEFAULT_COVER);

  const headerActions = (
    <>
      <button
        type="button"
        onClick={handleShareContest}
        aria-label={isRu ? 'Поделиться' : 'Share'}
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line/60 bg-bg/70 text-ink backdrop-blur-md transition-colors hover:bg-surface lg:border-line lg:bg-surface lg:backdrop-blur-none"
      >
        <Share2 size={17} strokeWidth={2.2} />
      </button>

      <button
        type="button"
        onClick={handleToggleSubscribe}
        aria-label={isRu ? 'Подписаться' : 'Subscribe'}
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border backdrop-blur-md transition-colors lg:backdrop-blur-none ${
          isSubscribed
            ? 'bg-accent/20 border-accent/50 text-accent-soft'
            : 'border-line/60 bg-bg/70 hover:bg-surface text-ink lg:border-line lg:bg-surface'
        }`}
      >
        <Bookmark size={17} strokeWidth={2.2} className={isSubscribed ? 'fill-accent' : ''} />
      </button>

      {isCreator && (
        <button
          type="button"
          onClick={() => setShowStatusSheet(true)}
          aria-label={isRu ? 'Управление конкурсом' : 'Manage contest'}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line/60 bg-bg/70 text-ink backdrop-blur-md transition-colors hover:bg-surface lg:border-line lg:bg-surface lg:backdrop-blur-none"
        >
          <MoreHorizontal size={18} strokeWidth={2.2} />
        </button>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-bg text-ink font-sans selection:bg-accent/30 pb-24">
      <PageHeader backHref="/" overlay actions={headerActions} />

      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 lg:top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-surface-2 border border-accent/50 text-accent text-xs font-semibold shadow-2xl animate-fade-in pointer-events-none whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}

      {/* Dual-Mode Layout: Mobile single-column edge-to-edge cover → Desktop 12-col sticky editorial split */}
      <main className="mx-auto w-full lg:max-w-[1320px] lg:px-[var(--edge-pad)] lg:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 card-gap lg:gap-8 lg:items-start">
          {/* ── LEFT COLUMN (Mobile: Top Hero + Details / Desktop: Sticky Contest Brief) ── */}
          <div className="lg:col-span-5 lg-sticky">
            {/* Cover Image: Full-bleed on mobile, framed editorial card on desktop */}
            <div className="relative w-full h-[270px] sm:h-[320px] lg:h-[300px] overflow-hidden bg-surface lg:rounded-2xl lg:border lg:border-line">
              <Image
                src={coverUrl}
                alt={contest.title}
                fill
                priority
                unoptimized={shouldBeUnoptimized(coverUrl)}
                className="object-cover"
                sizes="(max-width: 1024px) 100vw, 540px"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/55 to-black/25 lg:from-bg/85 lg:via-transparent lg:to-black/15 pointer-events-none" />
            </div>

            {/* Contest Details Block */}
            <div className="-mt-8 lg:mt-5 relative z-10 page-edge-pad lg:px-0 space-y-3 md:space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-accent-soft">
                  {isRu ? 'Голосование идёт · Вечный конкурс' : 'Voting live · Eternal contest'}
                </p>

                <h1 className="text-[28px] sm:text-[32px] font-bold text-ink leading-tight tracking-tight mt-1.5 font-display">
                  {contest.title}
                </h1>

                {contest.description && (
                  <p className="text-muted text-sm leading-relaxed mt-2">
                    {contest.description}
                  </p>
                )}
              </div>

              {/* 3-Cell Stats Strip */}
              <div className="rounded-2xl bg-surface border border-line p-3.5 grid grid-cols-3 divide-x divide-line">
                <div className="px-3 flex flex-col justify-between">
                  <div>
                    <div className="text-base sm:text-lg font-bold text-ink tabular-nums font-display">
                      {participants.length} / {contest.max_participants || 50}
                    </div>
                    <div className="text-[11px] text-muted mt-0.5">
                      {isRu ? 'участников' : 'participants'}
                    </div>
                  </div>
                  <div className="w-full h-1 bg-surface-2 rounded-full overflow-hidden mt-2">
                    <div
                      className="h-full bg-accent rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(4, Math.round((participants.length / (contest.max_participants || 50)) * 100))
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="px-3 flex flex-col justify-center">
                  <div className="text-base sm:text-lg font-bold text-ink font-display">
                    {isRu ? 'Вечный' : 'Eternal'}
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    {isRu ? 'формат' : 'format'}
                  </div>
                </div>

                <div className="px-3 flex flex-col justify-center">
                  <div className="text-base sm:text-lg font-bold text-ink font-display tabular-nums">
                    {totalVotes > 0 ? totalVotes.toLocaleString() : 'Live'}
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    {totalVotes > 0 ? (isRu ? 'голосов' : 'votes') : isRu ? 'рейтинг' : 'rating'}
                  </div>
                </div>
              </div>

              {/* Rules */}
              <div className="space-y-2 py-0.5">
                {rulesList.map((rule, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-ink/90 leading-snug">
                    <Check size={15} className="text-accent shrink-0 mt-0.5" strokeWidth={2.6} />
                    <span>{rule}</span>
                  </div>
                ))}
              </div>

              {/* Primary CTA Row */}
              <div className="flex items-center gap-3 pt-1">
                <Link
                  href={`/apply/${contest.id}`}
                  className="flex-1 h-12 rounded-xl bg-accent-solid hover:bg-accent-hover active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center transition-all shadow-md whitespace-nowrap"
                >
                  {isRu ? 'Добавить работу' : 'Add entry'}
                </Link>

                <button
                  type="button"
                  onClick={handleToggleSubscribe}
                  className={`h-12 px-5 rounded-xl border text-sm font-semibold transition-all shrink-0 whitespace-nowrap ${
                    isSubscribed
                      ? 'bg-accent/15 border-accent/40 text-accent-soft'
                      : 'bg-surface hover:bg-surface-2 border-line text-ink'
                  }`}
                >
                  {isSubscribed
                    ? isRu
                      ? 'Вы подписаны'
                      : 'Subscribed'
                    : isRu
                    ? 'Подписаться'
                    : 'Subscribe'}
                </button>
              </div>
            </div>
          </div>

          {/* ── RIGHT COLUMN (Ranked Entries Leaderboard & Voting) ── */}
          <div className="lg:col-span-7 page-edge-pad lg:px-0 pt-5 lg:pt-0 space-y-3 md:space-y-4">
            <div className="flex items-baseline justify-between border-b border-line pb-3">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-ink tracking-tight font-display">
                  {isRu ? 'Популярные работы' : 'Popular entries'}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  {isRu
                    ? 'Нажмите на фото для просмотра или проголосуйте прямо в списке'
                    : 'Click any photo to inspect full size, or cast your vote directly'}
                </p>
              </div>
              <span className="text-xs text-muted font-medium whitespace-nowrap shrink-0">
                {participants.length} {isRu ? 'работ' : 'entries'}
              </span>
            </div>

            {votedParticipant && (
              <div className="rounded-xl bg-accent/10 border border-accent/30 text-accent-soft px-4 py-3 text-xs sm:text-sm font-medium leading-relaxed animate-fade-in">
                {isRu
                  ? `Вы проголосовали за «${votedParticipantName}». Нажмите ещё раз, чтобы отменить.`
                  : `You voted for "${votedParticipantName}". Tap your vote again to undo.`}
              </div>
            )}

            {participants.length === 0 ? (
              <div className="p-10 text-center rounded-2xl bg-surface border border-line space-y-3">
                <div className="mx-auto w-12 h-12 rounded-full bg-surface-2 border border-line flex items-center justify-center text-muted">
                  <Camera size={22} />
                </div>
                <p className="text-sm text-muted">
                  {isRu ? 'В конкурсе пока нет работ' : 'No entries submitted yet.'}
                </p>
                <Link
                  href={`/apply/${contest.id}`}
                  className="inline-flex px-5 py-2.5 rounded-full bg-accent-solid hover:bg-accent-hover text-white text-xs font-semibold shadow transition-colors"
                >
                  {isRu ? 'Добавить первую работу' : 'Submit first entry'}
                </Link>
              </div>
            ) : (
              <div className="flex flex-col card-gap">
                {displayedParticipants.map((p, idx) => {
                  const rank = idx + 1;
                  const isVoted = userVotedParticipantId === p.id;
                  const percent = getParticipantVotePercent(p.id);
                  const rawPhoto = p.submission_data?.photos?.[0];
                  const photoUrl = rawPhoto
                    ? resolveImageUrl(rawPhoto, 'submissions')
                    : DEFAULT_COVER;
                  const name =
                    p.submission_data?.name ||
                    p.profiles?.display_name ||
                    p.profiles?.username ||
                    (isRu ? `Участник ${rank}` : `Participant ${rank}`);
                  const desc = p.submission_data?.description || '';
                  const isExpanded = expandedRowId === p.id;

                  return (
                    <div
                      key={p.id}
                      onClick={() => setExpandedRowId(isExpanded ? null : p.id)}
                      className={`rounded-2xl bg-surface border p-3 sm:p-3.5 flex items-center gap-3 sm:gap-4 transition-colors cursor-pointer select-none ${
                        isVoted ? 'border-accent ring-1 ring-accent/30' : 'border-line hover:border-line-strong'
                      }`}
                    >
                      {/* Rank */}
                      <div className="w-6 text-center shrink-0">
                        <span
                          className={`text-sm sm:text-base font-bold font-display tabular-nums ${
                            rank === 1 || isVoted ? 'text-accent' : 'text-muted'
                          }`}
                        >
                          {rank}
                        </span>
                      </div>

                      {/* Thumbnail */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const submissionPhotos =
                            p.submission_data?.photos && p.submission_data.photos.length > 0
                              ? p.submission_data.photos.map((ph: string) => resolveImageUrl(ph, 'submissions'))
                              : [photoUrl];
                          setLightboxData({
                            isOpen: true,
                            onClose: () => setLightboxData(null),
                            photoUrl,
                            photos: submissionPhotos,
                            title: name,
                            rank: idx + 1,
                            totalParticipants: participants.length,
                            contestTitle: contest.title,
                            author: p.profiles?.username ? `@${p.profiles.username}` : undefined,
                            authorAvatar: p.profiles?.avatar_url
                              ? resolveImageUrl(p.profiles.avatar_url, 'avatars')
                              : undefined,
                            authorBio: desc,
                            rulesVerified: true,
                            submissionDate: p.submitted_at ? new Date(p.submitted_at).toLocaleDateString() : undefined,
                            isSelected: isVoted,
                            percentage: percent,
                            onVote: () => handleToggleVote(p.id),
                          });
                        }}
                        aria-label={`Inspect ${name}`}
                        className="w-16 h-16 lg:w-[72px] lg:h-[72px] rounded-xl overflow-hidden shrink-0 relative bg-surface-2 border border-line hover:opacity-90 transition-opacity"
                      >
                        <Image
                          src={photoUrl}
                          alt={name}
                          fill
                          unoptimized={shouldBeUnoptimized(photoUrl)}
                          className="object-cover"
                          sizes="72px"
                          referrerPolicy="no-referrer"
                        />
                      </button>

                      {/* Name / Caption / Progress Bar */}
                      <div className="flex-1 min-w-0 pr-1">
                        <div className="text-sm sm:text-[15px] font-bold text-ink truncate font-display">
                          {name}
                        </div>
                        {desc ? (
                          <p
                            className={`text-xs sm:text-[13px] text-muted mt-0.5 leading-snug transition-all ${
                              isExpanded ? 'line-clamp-5' : 'line-clamp-1'
                            }`}
                          >
                            {desc}
                          </p>
                        ) : null}

                        <div className="w-full h-1.5 bg-surface-2 rounded-full overflow-hidden mt-2.5">
                          <div
                            className="h-full bg-accent rounded-full transition-all duration-300"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>

                      {/* Right: Percent + Vote Button */}
                      <div className="shrink-0 flex flex-col items-end gap-1.5 pl-1">
                        <span className="text-base sm:text-lg font-bold text-ink tabular-nums leading-none font-display">
                          {percent}%
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleVote(p.id);
                          }}
                          disabled={submittingVoteId === p.id}
                          className={`text-xs font-semibold rounded-full px-3.5 py-1.5 transition-all active:scale-95 flex items-center gap-1 whitespace-nowrap ${
                            isVoted
                              ? 'bg-accent text-on-accent hover:bg-accent-soft'
                              : 'border border-accent/60 text-accent hover:bg-accent/10'
                          }`}
                        >
                          {submittingVoteId === p.id ? (
                            '...'
                          ) : isVoted ? (
                            <span>{isRu ? '✓ Ваш' : '✓ Yours'}</span>
                          ) : (
                            <span>{isRu ? 'Голос' : 'Vote'}</span>
                          )}
                        </button>
                      </div>

                      {/* Owner/Creator Row Actions */}
                      {(isCreator || (user && p.user_id === user.id)) && (
                        <div className="shrink-0 relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMenuOpenId(menuOpenId === p.id ? null : p.id);
                            }}
                            aria-label="Actions"
                            className="w-8 h-8 rounded-full flex items-center justify-center text-muted hover:text-ink hover:bg-surface-2 transition-colors"
                          >
                            <MoreHorizontal size={15} />
                          </button>
                          {menuOpenId === p.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-9 z-30 bg-surface-2 border border-line rounded-xl shadow-xl p-1 min-w-[136px] animate-fade-in"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  handleDeleteCompetitor(p.id);
                                }}
                                className="w-full text-left px-3 py-2 text-xs font-medium text-danger hover:bg-danger/10 rounded-lg transition-colors flex items-center gap-2"
                              >
                                <Trash2 size={13} />
                                <span>{isRu ? 'Удалить' : 'Remove'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {sortedParticipants.length > INITIAL_LIMIT && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowAllEntries((prev) => !prev)}
                  className="w-full py-3 rounded-xl bg-surface hover:bg-surface-2 border border-line text-xs sm:text-sm font-semibold text-ink transition-colors"
                >
                  {showAllEntries
                    ? isRu
                      ? 'Свернуть список'
                      : 'Show fewer entries'
                    : isRu
                    ? `Показать все работы (${sortedParticipants.length})`
                    : `Show all entries (${sortedParticipants.length})`}
                </button>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* ── Status Switching Sheet (Bottom Sheet on Mobile, Centered Modal on Desktop) ── */}
      {showStatusSheet && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4">
          <div
            className="absolute inset-0 bg-scrim backdrop-blur-xs transition-opacity"
            onClick={() => setShowStatusSheet(false)}
          />

          <div className="relative w-full max-w-lg bg-surface-2 border-t md:border border-line rounded-t-[24px] md:rounded-[24px] p-6 space-y-4 z-10 animate-fade-in pb-safe md:pb-6 text-ink shadow-2xl">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-bold text-ink font-display">
                  {isRu ? 'Статус конкурса' : 'Contest status'}
                </h3>
                <p className="text-xs text-muted mt-0.5">
                  {isRu ? 'Панель управления организатора' : 'Organizer management controls'}
                </p>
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
                    labelRu: 'Активно (голосование)',
                    labelEn: 'Active (Voting)',
                    descRu: 'Открыто для голосования пользователей',
                    descEn: 'Open for live user voting',
                  },
                  {
                    key: 'registration',
                    labelRu: 'Регистрация открыта',
                    labelEn: 'Registration open',
                    descRu: 'Приём заявок участников',
                    descEn: 'Open for entry submissions',
                  },
                  {
                    key: 'paused',
                    labelRu: 'Приостановлен (пауза)',
                    labelEn: 'Paused',
                    descRu: 'Временно на паузе',
                    descEn: 'Temporarily on hold',
                  },
                  {
                    key: 'blocked',
                    labelRu: 'На проверке / скрыт',
                    labelEn: 'Flagged / Caution',
                    descRu: 'Скрыт из общей ленты с плашкой',
                    descEn: 'Unlisted with caution badge',
                  },
                  {
                    key: 'completed',
                    labelRu: 'Завершён',
                    labelEn: 'Completed',
                    descRu: 'Итоги подведены',
                    descEn: 'Finished and archived',
                  },
                ] as const
              ).map((opt) => {
                const isCurrent = contest.status === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      handleChangeStatus(opt.key as Contest['status']);
                      setShowStatusSheet(false);
                    }}
                    className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between transition-colors ${
                      isCurrent
                        ? 'border-accent bg-accent/15'
                        : 'border-line bg-surface hover:bg-surface-2'
                    }`}
                  >
                    <div>
                      <div className={`text-sm font-bold ${isCurrent ? 'text-accent font-display' : 'text-ink'}`}>
                        {isRu ? opt.labelRu : opt.labelEn}
                      </div>
                      <div className="text-xs text-muted mt-0.5">
                        {isRu ? opt.descRu : opt.descEn}
                      </div>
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
                <span>{isRu ? 'Добавить участника напрямую' : 'Directly add competitor'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Creator Add Competitor Modal ── */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-scrim backdrop-blur-xs" onClick={() => setShowAddModal(false)} />
          <div className="relative w-full max-w-md bg-surface border border-line rounded-[24px] p-6 space-y-4 z-10 animate-fade-in shadow-2xl text-ink">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h4 className="text-sm font-bold text-ink font-display">
                {isRu ? 'Добавить участника в конкурс' : 'Add competitor to contest'}
              </h4>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-surface-2 border border-line flex items-center justify-center text-muted hover:text-ink"
              >
                <X size={14} />
              </button>
            </div>

            <form onSubmit={handleAddCompetitor} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-muted block mb-1">
                  {isRu ? 'Имя участника / название работы *' : 'Name / Title *'}
                </label>
                <input
                  type="text"
                  placeholder={isRu ? 'например, Участник 1' : 'e.g. Challenger 1'}
                  value={newCompName}
                  onChange={(e) => setNewCompName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-bg border border-line text-sm text-ink focus:outline-none focus:border-accent"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted block mb-1">
                  {isRu ? 'Ссылка на фото *' : 'Photo URL *'}
                </label>
                <input
                  type="text"
                  placeholder="https://..."
                  value={newCompPhoto}
                  onChange={(e) => setNewCompPhoto(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-bg border border-line text-sm text-ink focus:outline-none focus:border-accent"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-muted block mb-1">
                  {isRu ? 'Описание работы (необязательно)' : 'Description / Story (optional)'}
                </label>
                <textarea
                  rows={2}
                  placeholder={isRu ? 'Пара слов о кадре...' : 'A few words about the photo...'}
                  value={newCompDesc}
                  onChange={(e) => setNewCompDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-bg border border-line text-sm text-ink focus:outline-none focus:border-accent resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-muted hover:text-ink"
                >
                  {isRu ? 'Отмена' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={addingComp}
                  className="px-4 py-2 rounded-xl bg-accent-solid hover:bg-accent-hover text-white text-xs font-semibold transition-colors shadow"
                >
                  {addingComp ? '...' : isRu ? 'Добавить' : 'Add'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {lightboxData && (
        <ContestParticipantModal
          {...lightboxData}
          onClose={() => setLightboxData(null)}
        />
      )}
    </div>
  );
}
