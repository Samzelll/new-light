"use client";

import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { resolveImageUrl, shouldBeUnoptimized } from '@/services/storageService';
import { ChevronRight, ChevronUp, ChevronDown, RotateCcw, ArrowUp } from 'lucide-react';
import type { Group } from '@/services/types';
import { DescriptionSheet } from './DescriptionSheet';
import { PhotoLightbox } from '../common/PhotoLightbox';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import { useCohesiveImageGroup } from '@/hooks/useCohesiveImageGroup';
import { prefetchContestById } from '@/services/contestService';
import { photoLoader, GRID_SIZES } from '@/perf/imageUrls';
import { HAPTIC, haptic } from '@/perf/haptics';
import { prefetchPhotos } from '@/perf/imageScheduler';

interface FeedLightboxPayload {
  photoUrl: string;
  photos?: string[];
  title: string;
  author?: string;
  authorAvatar?: string;
  authorBio?: string;
  category?: string;
  tags?: string[];
  socialLinks?: {
    instagram?: string;
    telegram?: string;
    twitter?: string;
    portfolio?: string;
  };
  isSelected?: boolean;
  percentage?: number | string;
  onVote?: () => void;
}

interface FeedGroupSlideProps {
  group: Group;
  groupIndex: number;
  isNearActive: boolean;
  currentContest: any;
  currentVoteId: string | null;
  onMemberTap: (groupId: string, participantId: string) => void;
  onStep: (delta: 1 | -1) => void;
  onOpenLightbox: (payload: FeedLightboxPayload) => void;
}

function normalizePercentages(weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (n === 1) return [100];
  const total = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (total <= 0) {
    const base = Math.floor(100 / n);
    const rem = 100 - base * n;
    return weights.map((_, i) => base + (i < rem ? 1 : 0));
  }
  const exact = weights.map((w) => (Math.max(0, w) / total) * 100);
  const floors = exact.map((v) => Math.floor(v));
  let remainder = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((v, idx) => ({ idx, frac: v - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < remainder; i++) {
    floors[order[i % n].idx] += 1;
  }
  return floors;
}

const FALLBACK_SHARE_PRESETS: Record<number, number[]> = {
  1: [100],
  2: [58, 42],
  3: [46, 33, 21],
  4: [42, 31, 16, 11],
  5: [32, 25, 19, 14, 10],
  6: [27, 22, 18, 14, 11, 8],
  7: [24, 19, 16, 13, 11, 9, 8],
  8: [22, 18, 15, 13, 11, 9, 7, 5],
};

function computeMemberShares(members: Group['members']): number[] {
  const n = members.length;
  if (n === 0) return [];

  const hasSharePercent = members.some(
    (m) => typeof m.sharePercent === 'number' && Number.isFinite(m.sharePercent) && m.sharePercent > 0
  );
  if (hasSharePercent) {
    return normalizePercentages(members.map((m) => Math.max(0, m.sharePercent ?? 0)));
  }

  return FALLBACK_SHARE_PRESETS[n] ?? normalizePercentages(members.map((_, idx) => n - idx + 1));
}

const FeedGroupSlide = React.memo(function FeedGroupSlide({
  group,
  groupIndex,
  isNearActive,
  currentContest,
  currentVoteId,
  onMemberTap,
  onStep,
  onOpenLightbox,
}: FeedGroupSlideProps) {
  const members = useMemo(() => group.members.slice(0, 8), [group.members]);
  const memberCount = members.length;
  const isDuelLayout = memberCount <= 2;
  const isDenseLayout = memberCount > 4;

  const memberShares = useMemo(() => computeMemberShares(members), [members]);

  const cardImageSizes = useMemo(() => {
    if (memberCount <= 1) return '(max-width: 767px) 100vw, 60vw';
    if (memberCount === 2) return '(max-width: 767px) 100vw, 50vw';
    if (memberCount === 3 || memberCount === 5 || memberCount === 6) {
      return '(max-width: 767px) 50vw, 33vw';
    }
    return '(max-width: 767px) 50vw, 25vw';
  }, [memberCount]);

  const resolvedPhotos = useMemo(
    () => members.map((m) => (m.photo ? resolveImageUrl(m.photo, 'submissions') : null)),
    [members]
  );

  const { ready: isGroupReady } = useCohesiveImageGroup(resolvedPhotos, {
    enabled: isNearActive,
    timeoutMs: 1300,
  });

  const shortTitle =
    group.contestTitle?.replace(/·.*/, '').trim() ||
    currentContest?.title ||
    'GROUP ROUND';
  const stageSubtitle =
    group.contestTitle?.includes('·')
      ? group.contestTitle.split('·')[1].trim()
      : `Round ${group.roundNumber || 1}`;

  const warmContestRoute = () => {
    if (group.contestId) {
      void prefetchContestById(group.contestId);
    }
  };

  return (
    <section
      data-group-id={group.id}
      className="h-full w-full snap-start snap-always relative overflow-hidden shrink-0 flex flex-col stage-pad select-none min-h-0 [content-visibility:auto] [contain-intrinsic-size:auto_100dvh]"
    >
      {/* ── Adaptive stage grid: 2 (Battle split), 3 (centered), 4 (full-bleed row), 6 (centered 3x2), 8 (full-bleed 4x2) ── */}
      <div
        data-count={memberCount}
        className="flex-1 feed-stage-grid relative min-h-0 w-full h-full"
      >
        {!isGroupReady && (
          <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
            <LoadingSpinner size="lg" />
          </div>
        )}

        {members.map((member, idx) => {
          const isSelected = currentVoteId === member.participantId;
          const sharePct = memberShares[idx] ?? 0;
          const authorTag = (member as any).author || `@creator_${idx + 1}`;
          const resolvedPhoto = resolvedPhotos[idx];

          const openInspectModal = (e: React.MouseEvent) => {
            e.stopPropagation();
            e.preventDefault();
            const contestTags: string[] = Array.isArray(currentContest?.tags)
              ? currentContest.tags
              : [shortTitle, stageSubtitle].filter(Boolean);

            onOpenLightbox({
              photoUrl: member.photo,
              photos: (member as any).photos || [member.photo],
              title: member.title,
              author: authorTag,
              authorAvatar: (member as any).authorAvatar,
              authorBio:
                (member as any).authorBio ||
                `Featured creative work in ${shortTitle}. Captured with sharp depth-of-field and nuanced natural grading.`,
              category: `${shortTitle} · Round ${group.roundNumber || 1}`,
              tags: contestTags,
              socialLinks: {
                instagram: `https://instagram.com/${authorTag.replace('@', '')}`,
                telegram: `https://t.me/${authorTag.replace('@', '')}`,
                twitter: `https://x.com/${authorTag.replace('@', '')}`,
                portfolio: `https://${authorTag.replace('@', '')}.design`,
              },
              isSelected,
              percentage: sharePct,
              onVote: () => onMemberTap(group.id, member.participantId),
            });
          };

          return (
            <div
              key={member.participantId}
              data-card-index={idx}
              role="button"
              tabIndex={isGroupReady ? 0 : -1}
              aria-disabled={!isGroupReady}
              aria-pressed={isSelected}
              aria-label={`Vote for ${member.title || authorTag}`}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (isGroupReady) {
                  onMemberTap(group.id, member.participantId);
                }
              }}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && isGroupReady) {
                  e.preventDefault();
                  onMemberTap(group.id, member.participantId);
                }
              }}
              className={`group relative ${
                isDenseLayout ? 'rounded-xl md:rounded-[18px]' : 'rounded-2xl md:rounded-[22px]'
              } overflow-hidden bg-surface border transition-all duration-300 origin-center flex flex-col min-h-0 min-w-0 h-full w-full ${
                isSelected
                  ? 'scale-[0.96] md:scale-[0.985] border-accent ring-2 ring-accent/85 shadow-[0_0_32px_rgba(196,165,116,0.28)] z-10 cursor-pointer'
                  : currentVoteId
                  ? 'border-line opacity-65 brightness-[0.76] hover:opacity-90 hover:brightness-95 cursor-pointer'
                  : isGroupReady
                  ? 'border-line/90 hover:border-accent/45 hover:brightness-[1.03] active:scale-[0.985] cursor-pointer'
                  : 'border-line cursor-wait'
              }`}
            >
              {/* Фото участника — синхронное появление всех карточек группы */}
              <div className="relative w-full h-full min-h-0 overflow-hidden bg-surface-2">
                {resolvedPhoto ? (
                  <Image
                    src={resolvedPhoto}
                    alt={member.title}
                    fill
                    loader={photoLoader}
                    sizes={cardImageSizes}
                    className={`object-cover object-center transition-all duration-300 ease-out ${
                      isGroupReady ? 'opacity-100' : 'opacity-0'
                    } ${isSelected ? 'scale-[1.02]' : 'group-hover:scale-[1.04]'}`}
                    priority={groupIndex === 0 && idx < memberCount}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-faint text-xs">
                    Photo
                  </div>
                )}

                {/* Refined Editorial Scrims */}
                <div
                  className={`absolute inset-x-0 top-0 pointer-events-none transition-all duration-300 ${
                    isGroupReady ? 'opacity-100' : 'opacity-0'
                  } ${
                    currentVoteId
                      ? 'h-28 bg-gradient-to-b from-[#131110]/72 via-[#131110]/26 to-transparent'
                      : 'h-20 bg-gradient-to-b from-[#131110]/48 via-[#131110]/12 to-transparent'
                  }`}
                />
                <div
                  className={`absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#131110]/95 via-[#131110]/52 to-transparent pointer-events-none transition-opacity duration-300 ${
                    isGroupReady ? 'opacity-100' : 'opacity-0'
                  }`}
                />

                {/* Top-Left Overlay */}
                <div
                  className={`absolute ${
                    isDenseLayout
                      ? 'top-2.5 left-2.5 md:top-3 md:left-3.5'
                      : 'top-3 left-3.5 md:top-4 md:left-4'
                  } z-10 pointer-events-none transition-opacity duration-300 ${
                    isGroupReady ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  {currentVoteId ? (
                    <div className="animate-fade-in text-left">
                      <span
                        className={`font-display leading-none block tabular-nums [text-shadow:0_2px_14px_rgba(0,0,0,0.92)] transition-all ${
                          isDenseLayout
                            ? isSelected
                              ? 'text-lg sm:text-xl md:text-2xl font-bold text-accent'
                              : 'text-base sm:text-lg md:text-xl font-semibold text-ink/80'
                            : isDuelLayout
                            ? isSelected
                              ? 'text-3xl sm:text-4xl md:text-5xl font-bold text-accent'
                              : 'text-2xl sm:text-3xl md:text-4xl font-semibold text-ink/80'
                            : isSelected
                            ? 'text-2xl sm:text-3xl md:text-4xl font-bold text-accent'
                            : 'text-xl sm:text-2xl md:text-3xl font-semibold text-ink/80'
                        }`}
                      >
                        {sharePct}%
                      </span>
                      <span className="block text-[10px] md:text-[11px] font-semibold text-ink/75 tracking-wide mt-0.5 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]">
                        {isSelected ? 'Your pick' : 'Standing'}
                      </span>
                    </div>
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`hidden md:inline-flex items-center justify-center ${
                        isDenseLayout ? 'w-6 h-6 text-[10px]' : 'w-7 h-7 text-[11px]'
                      } rounded-full bg-[#131110]/52 backdrop-blur-md border border-white/10 font-semibold text-ink/80 tabular-nums transition-colors group-hover:border-accent/50 group-hover:text-accent`}
                    >
                      {idx + 1}
                    </span>
                  )}
                </div>

                {/* Bottom-left: Unboxed Editorial Work Title & Author */}
                <div
                  className={`absolute ${
                    isDenseLayout
                      ? 'bottom-2.5 left-2.5 right-2.5 md:bottom-3 md:left-3.5 md:right-3.5'
                      : 'bottom-3 left-3 right-3 md:bottom-4 md:left-4 md:right-4'
                  } z-10 transition-opacity duration-300 ${
                    isGroupReady ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <button
                    type="button"
                    onClick={openInspectModal}
                    className="group/author flex items-center gap-2 min-w-0 max-w-full text-left cursor-pointer pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-md"
                    aria-label={`Inspect ${member.title || authorTag} details`}
                  >
                    {(member as any).authorAvatar && (() => {
                      const resolvedAvatar = resolveImageUrl(
                        (member as any).authorAvatar,
                        'avatars'
                      );
                      return (
                        <div
                          className={`relative ${
                            isDenseLayout ? 'w-5 h-5 md:w-6 md:h-6' : 'w-6 h-6 md:w-7 md:h-7'
                          } rounded-full overflow-hidden border border-white/25 shadow-md shrink-0`}
                        >
                          <Image
                            src={resolvedAvatar}
                            alt=""
                            fill
                            unoptimized={shouldBeUnoptimized(resolvedAvatar)}
                            className="object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      );
                    })()}
                    <div className="min-w-0">
                      <span
                        className={`${
                          isDenseLayout
                            ? 'text-xs md:text-[13px]'
                            : isDuelLayout
                            ? 'text-sm md:text-base'
                            : 'text-[13px] md:text-[15px]'
                        } font-semibold text-ink font-display [text-shadow:0_2px_10px_rgba(0,0,0,0.9)] truncate block leading-snug group-hover/author:text-accent transition-colors`}
                      >
                        {member.title || authorTag}
                      </span>
                      {member.title && (member as any).author && (
                        <span className="text-[11px] md:text-xs text-ink/75 font-medium [text-shadow:0_1px_8px_rgba(0,0,0,0.85)] truncate block leading-tight mt-0.5">
                          {(member as any).author}
                        </span>
                      )}
                    </div>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Editorial Footer Strip: Two Separate Up/Down Buttons & Bottom-Right Contest Title ── */}
      <footer className="stage-contest-footer">
        {/* Desktop & Landscape Tablet Controls (Left): Two Separate Up / Down Buttons */}
        <div className="stage-desktop-only items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => onStep(-1)}
            disabled={groupIndex === 0}
            aria-label="Previous group"
            className="w-9 h-9 rounded-full bg-surface/90 hover:bg-surface-2 border border-line hover:border-line-strong text-muted hover:text-ink disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center transition-colors active:scale-95"
          >
            <ChevronUp size={17} strokeWidth={2.4} />
          </button>
          <button
            type="button"
            onClick={() => onStep(1)}
            aria-label="Next group"
            className="w-9 h-9 rounded-full bg-surface/90 hover:bg-surface-2 border border-line hover:border-line-strong text-muted hover:text-ink flex items-center justify-center transition-colors active:scale-95"
          >
            <ChevronDown size={17} strokeWidth={2.4} />
          </button>
        </div>

        {/* Contest Title Link (Bottom-Right Corner) */}
        <Link
          href={`/contest/${group.contestId}?from=feed`}
          onMouseEnter={warmContestRoute}
          onFocus={warmContestRoute}
          onTouchStart={warmContestRoute}
          className="stage-contest-link group max-w-[88vw] md:max-w-[420px]"
          title="Open contest details & rules"
        >
          <span className="text-xs md:text-[13px] font-bold tracking-wide text-ink group-hover:text-accent font-display transition-colors truncate">
            {currentContest?.title || shortTitle}
          </span>
          <span className="hidden md:inline text-[11px] font-medium text-muted shrink-0 whitespace-nowrap">
            · {stageSubtitle}
          </span>
          <ChevronRight
            size={14}
            className="text-accent group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </Link>
      </footer>
    </section>
  );
});

export interface ContestFeedViewProps {
  groups: Group[];
  contestsMap: Record<string, any>;
  groupVotes: Record<string, string>;
  onVote: (groupId: string, participantId: string | null) => void;
  onResetFilters?: () => void;
  onLoadMore?: () => void;
  activeGroupId?: string | null;
  onActiveGroupChange?: (groupId: string) => void;
  modalOpen?: boolean;
}

export function ContestFeedView({
  groups,
  contestsMap,
  groupVotes,
  onVote,
  onResetFilters,
  onLoadMore,
  activeGroupId,
  onActiveGroupChange,
  modalOpen = false,
}: ContestFeedViewProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Стабильная позиция по activeId, а не числовому индексу
  const [activeId, setActiveId] = useState<string | null>(
    activeGroupId || (groups[0]?.id ?? null)
  );
  const activeIdRef = useRef<string | null>(activeId);

  const updateActiveId = useCallback(
    (newId: string | null) => {
      if (newId && newId !== activeIdRef.current) {
        activeIdRef.current = newId;
        setActiveId(newId);
        onActiveGroupChange?.(newId);
      }
    },
    [onActiveGroupChange]
  );

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  // Синхронизация при внешнем изменении activeGroupId
  useEffect(() => {
    if (activeGroupId && activeGroupId !== activeIdRef.current) {
      activeIdRef.current = activeGroupId;
      setActiveId(activeGroupId);
    }
  }, [activeGroupId]);

  const activeIndex = useMemo(() => {
    const idx = groups.findIndex((g) => g.id === activeId);
    return idx >= 0 ? idx : 0;
  }, [groups, activeId]);

  const [isDescriptionOpen, setIsDescriptionOpen] = useState(false);
  const [descriptionContest] = useState<any>(null);
  const [descriptionStage] = useState<string>('');

  const [lightboxData, setLightboxData] = useState<FeedLightboxPayload | null>(null);

  // Синхронизация activeId при первой загрузке или фильтрации
  useEffect(() => {
    if (groups.length > 0 && (!activeId || !groups.some((g) => g.id === activeId))) {
      const fallback =
        activeGroupId && groups.some((g) => g.id === activeGroupId)
          ? activeGroupId
          : groups[0].id;
      setActiveId(fallback);
      activeIdRef.current = fallback;
    }
  }, [groups, activeId, activeGroupId]);

  // Восстановление и удержание позиции скролла по точному DOM-якорю
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !activeIdRef.current) return;
    const targetSection = scroller.querySelector(
      `[data-group-id="${activeIdRef.current}"]`
    ) as HTMLElement | null;
    if (targetSection) {
      const expectedTop = targetSection.offsetTop;
      if (Math.abs(scroller.scrollTop - expectedTop) > 5) {
        scroller.scrollTop = expectedTop;
      }
    }
  }, [groups, groupVotes]);

  // Отслеживание позиции при скролле
  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.clientHeight === 0) return;
    const idx = Math.round(scroller.scrollTop / scroller.clientHeight);
    if (idx >= 0 && idx < groups.length) {
      const g = groups[idx];
      if (g && g.id !== activeIdRef.current) {
        updateActiveId(g.id);
      }
    }
  }, [groups, updateActiveId]);

  // IntersectionObserver для надежной смены активного слайда
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || groups.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const gId = (entry.target as HTMLElement).dataset.groupId;
            if (gId && gId !== activeIdRef.current) {
              updateActiveId(gId);
            }
          }
        }
      },
      { root, threshold: 0.6 }
    );

    const sections = root.querySelectorAll('[data-group-id]');
    sections.forEach((sec) => observer.observe(sec));

    return () => observer.disconnect();
  }, [groups, updateActiveId]);

  // Подгрузка при приближении к концу очереди
  useEffect(() => {
    if (groups.length > 0 && activeIndex >= groups.length - 2 && onLoadMore) {
      onLoadMore();
    }
  }, [activeIndex, groups.length, onLoadMore]);

  // Аппаратная предзагрузка фото текущей и следующих групп через единый планировщик
  useEffect(() => {
    if (typeof window === 'undefined' || groups.length === 0) return;
    const currentGroup = groups[activeIndex];
    const nextGroup = groups[activeIndex + 1];
    const lookaheadGroup = groups[activeIndex + 2];

    if (currentGroup) {
      const currentPhotos = currentGroup.members
        .map((m) => resolveImageUrl(m.photo, 'submissions'))
        .filter(Boolean);
      prefetchPhotos(currentPhotos, { priority: 0, sizes: GRID_SIZES, scope: 'groups', direct: true });
    }
    if (nextGroup) {
      const nextPhotos = nextGroup.members
        .map((m) => resolveImageUrl(m.photo, 'submissions'))
        .filter(Boolean);
      prefetchPhotos(nextPhotos, { priority: 1, sizes: GRID_SIZES, scope: 'groups', direct: true });
    }
    if (lookaheadGroup) {
      const lookaheadPhotos = lookaheadGroup.members
        .map((m) => resolveImageUrl(m.photo, 'submissions'))
        .filter(Boolean);
      prefetchPhotos(lookaheadPhotos, { priority: 2, sizes: GRID_SIZES, scope: 'groups', direct: true });
    }
  }, [activeIndex, groups]);

  const handleScrollToTop = useCallback(() => {
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const scrollStep = useCallback((delta: 1 | -1) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollBy({ top: delta * scroller.clientHeight, behavior: 'smooth' });
  }, []);

  // Тап по участнику: голос или отмена голоса (unvote)
  const handleMemberTap = useCallback(
    (groupId: string, participantId: string) => {
      updateActiveId(groupId);

      // Блокируем скролл на текущей группе в DOM
      const scroller = scrollerRef.current;
      if (scroller) {
        const targetSection = scroller.querySelector(
          `[data-group-id="${groupId}"]`
        ) as HTMLElement | null;
        if (targetSection) {
          scroller.scrollTop = targetSection.offsetTop;
        }
      }

      const currentVote = groupVotes[groupId] || null;

      // ── Повторный тап на выбранного участника -> ОТМЕНА ГОЛОСА ──
      if (currentVote === participantId) {
        haptic(HAPTIC.unvote);
        onVote(groupId, null);
        return;
      }

      // ── Первый тап или смена выбора -> ГОЛОСОВАНИЕ ──
      haptic(HAPTIC.vote);
      onVote(groupId, participantId);
    },
    [groupVotes, onVote, updateActiveId]
  );

  // Клавиатурная навигация (ArrowUp / ArrowDown) + быстрое голосование (1-4)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const scroller = scrollerRef.current;
      if (!scroller || isDescriptionOpen || lightboxData || modalOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scroller.scrollBy({ top: scroller.clientHeight, behavior: 'smooth' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scroller.scrollBy({ top: -scroller.clientHeight, behavior: 'smooth' });
      } else if (['1', '2', '3', '4', '5', '6', '7', '8'].includes(e.key)) {
        const currentGroup = groups[activeIndex];
        const targetMember = currentGroup?.members.slice(0, 8)[Number(e.key) - 1];
        if (currentGroup && targetMember) {
          e.preventDefault();
          handleMemberTap(currentGroup.id, targetMember.participantId);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDescriptionOpen, lightboxData, modalOpen, groups, activeIndex, handleMemberTap]);

  if (groups.length === 0) {
    return (
      <div className="flex-1 px-4 py-16 flex flex-col items-center justify-center text-center">
        <div className="w-16 h-16 rounded-full bg-surface border border-line flex items-center justify-center text-2xl mb-4">
          🔍
        </div>
        <h3 className="text-base font-bold text-ink font-display mb-1.5">
          No groups match your current filters
        </h3>
        <p className="text-xs text-muted mb-6 max-w-xs">
          Try resetting tags or search parameters to view all active voting groups.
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
      {/* ── Нативный вертикальный контейнер со Scroll-Snap (60 FPS) ── */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex-1 w-full h-full overflow-y-scroll snap-y snap-mandatory overscroll-y-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {groups.map((group, groupIndex) => (
          <FeedGroupSlide
            key={group.id}
            group={group}
            groupIndex={groupIndex}
            isNearActive={Math.abs(groupIndex - activeIndex) <= 1}
            currentContest={contestsMap[group.contestId] || null}
            currentVoteId={groupVotes[group.id] || null}
            onMemberTap={handleMemberTap}
            onStep={scrollStep}
            onOpenLightbox={setLightboxData}
          />
        ))}

        {/* ── Финальный экран завершения очереди ── */}
        <section className="h-full w-full snap-start snap-always relative overflow-hidden shrink-0 flex items-center justify-center p-6 text-center select-none bg-bg">
          <div className="max-w-sm flex flex-col items-center">
            <div className="w-16 h-16 rounded-full bg-surface border border-accent/40 text-accent flex items-center justify-center text-2xl mb-4 shadow-lg shadow-black/40">
              ✓
            </div>
            <h3 className="text-lg font-black text-ink font-display mb-2">
              You&apos;ve viewed all available groups
            </h3>
            <p className="text-xs text-muted mb-6 leading-relaxed">
              All your votes are counted live. New groups appear every 24 hours at 06:00 UTC.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 w-full">
              <button
                type="button"
                onClick={handleScrollToTop}
                className="flex-1 py-3 px-4 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-extrabold text-xs uppercase tracking-wide flex items-center justify-center gap-1.5 shadow-lg shadow-black/25 transition-all active:scale-95"
              >
                <ArrowUp size={14} strokeWidth={2.5} />
                <span>Back to top</span>
              </button>
              {onResetFilters && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="py-3 px-4 rounded-xl bg-surface-2 hover:bg-line text-ink font-extrabold text-xs uppercase tracking-wide flex items-center justify-center gap-1.5 transition-all active:scale-95 border border-line-strong"
                >
                  <RotateCcw size={14} strokeWidth={2.5} />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* ── Описание конкурса ── */}
      {isDescriptionOpen && (
        <DescriptionSheet
          isOpen={isDescriptionOpen}
          onClose={() => setIsDescriptionOpen(false)}
          contest={descriptionContest}
          stageInfo={descriptionStage}
        />
      )}

      {/* ── Лайтбокс фото ── */}
      {lightboxData && (
        <PhotoLightbox
          isOpen={Boolean(lightboxData)}
          onClose={() => setLightboxData(null)}
          photoUrl={lightboxData.photoUrl}
          photos={lightboxData.photos}
          title={lightboxData.title}
          author={lightboxData.author}
          authorAvatar={lightboxData.authorAvatar}
          authorBio={lightboxData.authorBio}
          category={lightboxData.category}
          tags={lightboxData.tags}
          socialLinks={lightboxData.socialLinks}
          isSelected={lightboxData.isSelected}
          percentage={lightboxData.percentage}
          onVote={lightboxData.onVote}
        />
      )}
    </div>
  );
}

export default ContestFeedView;
