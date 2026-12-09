"use client";

import React, { Suspense, useEffect, useState, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  X,
  RotateCcw,
  Check,
  Sparkles,
  Flame,
  Zap,
  Users,
  Trophy,
  ChevronRight,
  Clock,
  Star,
  Swords,
  Layers,
  ArrowRight,
  SlidersHorizontal,
  Bookmark,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '@/hooks/useAuth';
import { useColumns } from '@/hooks/useColumns';
import { useChrome } from '@/components/navigation/ChromeContext';
import { AppHeader, type MainTab } from '@/components/layout/AppHeader';
import { TikTokFeedView } from '@/components/feed/TikTokFeedView';
import { LiveBattleFeedComplete } from '@/components/contest/LiveBattleFeedComplete';
import type { BattleItem } from '@/types/battle';
import { getMoreRecommendedBattles } from '@/services/recommendationService';
import { getContests, getMySubscriptions, Contest } from '@/services/contestService';
import { SEED_PARTICIPANTS } from '@/services/seedData';
import { resolveImageUrl } from '@/services/storageService';
import {
  getAllBattleItems,
  SEED_SAMPLE_BATTLES,
  castVote as castBattleVote,
  cancelBattleVote,
  getPersistedBattleVotes,
} from '@/services/battleDataService';
import { feedService, voteService } from '@/services/mock';
import { cancelVote as cancelContestVote } from '@/services/voteService';
import type { Group, GroupMember } from '@/services/types';
import { PinGrid, type PinItem } from '@/features/pin-grid';
import { LazyImage } from '@/components/common/LazyImage';
import {
  ContestGridSkeleton,
  BattleArenaSkeleton,
  FeedGroupSkeleton,
} from '@/components/common/Skeletons';
import { LazyScrollTrigger } from '@/components/common/LazyScrollTrigger';
import { ContestSearchInput } from '@/components/search/ContestSearchInput';
import { filterAndRankContests } from '@/lib/contestSearch';
import {
  recordPreferenceSignalForVote,
  removePreferenceSignalForVote,
} from '@/services/analyticsService';

// Available categories/tags
const ALL_TAGS = ['Sports', 'Photography', 'Art', 'Design', 'Creative'];

// Contest types
const CONTEST_TYPES = [
  { id: 'battle', label: 'Battles' },
  { id: 'race', label: 'Races' },
  { id: 'standard', label: 'Standard' },
  { id: 'eternal', label: 'Hall of Fame' },
];

// Contest statuses
const CONTEST_STATUSES = [
  { id: 'registration', label: 'Registration' },
  { id: 'active', label: 'Voting' },
  { id: 'completed', label: 'Finished' },
];

function HomePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated } = useAuth();
  const { filtersOpen, closeFilters, setActiveFilterCount } = useChrome();
  const [mounted, setMounted] = useState(false);

  // ── 3 Main Navigation Tabs synced to URL: '/' | '/?tab=feed' | '/?tab=battles' ──
  const tabParam = searchParams.get('tab');
  const contestParam = searchParams.get('contest');
  const subscribedParam = searchParams.get('subscribed');
  const qParam = searchParams.get('q');
  const mainTab: MainTab =
    tabParam === 'feed' || tabParam === 'battles' ? tabParam : 'contests';

  // Catalog Contests state
  const [contests, setContests] = useState<Contest[]>([]);
  const [subscriptions, setSubscriptions] = useState<string[]>([]);
  const [loadingContests, setLoadingContests] = useState(true);

  // Feed (Groups of 4) state
  const [feedGroups, setFeedGroups] = useState<Group[]>([]);
  const [groupVotes, setGroupVotes] = useState<Record<string, string>>({}); // groupId -> participantId
  const [loadingFeed, setLoadingFeed] = useState(true);

  // Battles state (Dynamic from DB + Seeds)
  const [dbBattles, setDbBattles] = useState<BattleItem[]>([]);
  const [loadingBattles, setLoadingBattles] = useState(false);
  const [extraBattles, setExtraBattles] = useState<BattleItem[]>([]);
  const [battleVotes, setBattleVotes] = useState<Record<string, 'red' | 'green'>>({});
  const [battleOverrides, setBattleOverrides] = useState<Record<string, { redPercent: number; greenPercent: number }>>({});
  const [activeBattleId, setActiveBattleId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  // Filter & Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [searchBarVisible, setSearchBarVisible] = useState(false);
  const [sortBy, setSortBy] = useState<'popular' | 'for_you' | 'ending_soon' | 'newest'>('popular');
  const [onlySubscribed, setOnlySubscribed] = useState(false);
  const [selectedContestId, setSelectedContestId] = useState<string | null>(contestParam);
  const [selectedTypes, setSelectedTypes] = useState<string[]>(['battle', 'race', 'standard', 'eternal']);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(['registration', 'active', 'completed']);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  // Sync URL ?q=<query> (e.g. redirected from legacy /search?q=...)
  useEffect(() => {
    if (qParam && qParam.trim()) {
      const cleaned = qParam.trim();
      setSearchQuery(cleaned);
      setAppliedSearch(cleaned);
      setSearchBarVisible(true);
    }
  }, [qParam]);

  // Sync URL ?contest=<id> param (e.g. arriving from "Vote in this contest" button)
  useEffect(() => {
    if (contestParam) {
      setSelectedContestId(contestParam);
      setActiveGroupId(null);
    }
  }, [contestParam]);

  // Progressive lazy pagination for Contests list
  const [visibleContestsCount, setVisibleContestsCount] = useState(10);
  const pendingScrollRestoreRef = useRef<number>(0);
  const hydratedViewStateRef = useRef(false);
  const skipNextPaginationResetRef = useRef(true);

  // Restore saved Contests scroll position & filter state when returning via Back
  useEffect(() => {
    if (typeof window === 'undefined' || hydratedViewStateRef.current) return;
    hydratedViewStateRef.current = true;
    try {
      const raw = window.sessionStorage.getItem('opinion_net_contests_view_v1');
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        scrollY?: number;
        visibleCount?: number;
        appliedSearch?: string;
        searchBarVisible?: boolean;
        sortBy?: 'popular' | 'for_you' | 'ending_soon' | 'newest';
        onlySubscribed?: boolean;
        selectedTypes?: string[];
        selectedStatuses?: string[];
        selectedTags?: string[];
        ts?: number;
      };
      if (saved.ts && Date.now() - saved.ts > 30 * 60 * 1000) return;

      skipNextPaginationResetRef.current = true;
      if (typeof saved.visibleCount === 'number' && saved.visibleCount > 10) {
        setVisibleContestsCount(saved.visibleCount);
      }
      if (typeof saved.appliedSearch === 'string' && saved.appliedSearch) {
        setSearchQuery(saved.appliedSearch);
        setAppliedSearch(saved.appliedSearch);
        setSearchBarVisible(true);
      } else if (saved.searchBarVisible) {
        setSearchBarVisible(true);
      }
      if (saved.sortBy) setSortBy(saved.sortBy);
      if (typeof saved.onlySubscribed === 'boolean') setOnlySubscribed(saved.onlySubscribed);
      if (Array.isArray(saved.selectedTypes) && saved.selectedTypes.length > 0) {
        setSelectedTypes(saved.selectedTypes);
      }
      if (Array.isArray(saved.selectedStatuses) && saved.selectedStatuses.length > 0) {
        setSelectedStatuses(saved.selectedStatuses);
      }
      if (Array.isArray(saved.selectedTags)) {
        setSelectedTags(saved.selectedTags);
      }
      if (typeof saved.scrollY === 'number' && saved.scrollY > 0) {
        pendingScrollRestoreRef.current = saved.scrollY;
      }
    } catch {}
  }, []);

  // Reset pagination when user actively changes filters/search/sort (not during initial restore)
  useEffect(() => {
    if (skipNextPaginationResetRef.current) {
      skipNextPaginationResetRef.current = false;
      return;
    }
    setVisibleContestsCount(10);
  }, [appliedSearch, onlySubscribed, selectedContestId, selectedTypes, selectedStatuses, selectedTags, sortBy]);

  // Persist Contests scroll position & filter state for seamless Back navigation
  useEffect(() => {
    if (typeof window === 'undefined' || mainTab !== 'contests') return;
    let rafTimer: number | null = null;

    const persistState = () => {
      try {
        window.sessionStorage.setItem(
          'opinion_net_contests_view_v1',
          JSON.stringify({
            scrollY: window.scrollY,
            visibleCount: visibleContestsCount,
            appliedSearch,
            searchBarVisible,
            sortBy,
            onlySubscribed,
            selectedTypes,
            selectedStatuses,
            selectedTags,
            ts: Date.now(),
          })
        );
      } catch {}
    };

    const onScroll = () => {
      if (rafTimer !== null) window.clearTimeout(rafTimer);
      rafTimer = window.setTimeout(persistState, 120);
    };

    persistState();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafTimer !== null) window.clearTimeout(rafTimer);
      persistState();
    };
  }, [
    mainTab,
    visibleContestsCount,
    appliedSearch,
    searchBarVisible,
    sortBy,
    onlySubscribed,
    selectedTypes,
    selectedStatuses,
    selectedTags,
  ]);

  // Restore scroll Y once Contests catalog finishes loading
  useEffect(() => {
    if (
      mainTab !== 'contests' ||
      loadingContests ||
      contests.length === 0 ||
      pendingScrollRestoreRef.current <= 0
    ) {
      return;
    }
    const targetY = pendingScrollRestoreRef.current;
    pendingScrollRestoreRef.current = 0;

    const rafId = window.requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'auto' });
    });
    const retryTimer = window.setTimeout(() => {
      if (Math.abs(window.scrollY - targetY) > 40) {
        window.scrollTo({ top: targetY, behavior: 'auto' });
      }
    }, 140);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(retryTimer);
    };
  }, [mainTab, loadingContests, contests.length]);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Responsive columns for PinGrid (2 / 3 / 4 / 5)
  const columnsCount = useColumns();

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleTabChange = useCallback(
    (tab: MainTab) => {
      if (tab === 'feed' && selectedContestId) {
        router.replace(`/?tab=feed&contest=${encodeURIComponent(selectedContestId)}`, {
          scroll: false,
        });
        return;
      }
      router.replace(tab === 'contests' ? '/' : `/?tab=${tab}`, {
        scroll: false,
      });
    },
    [router, selectedContestId]
  );

  // 1. Load Contests catalog & Subscriptions (always loads local + Firestore subscriptions)
  const loadContestsData = useCallback(async () => {
    setLoadingContests(true);
    try {
      const [{ data }, { data: subs }] = await Promise.all([
        getContests({ includePausedOrBlocked: false }),
        getMySubscriptions(),
      ]);
      if (data) setContests(data);
      if (subs) setSubscriptions(subs);
    } catch (err) {
      console.error('Error loading contests:', err);
    } finally {
      setLoadingContests(false);
    }
  }, []);

  // Re-sync saved/subscribed list when returning from contest detail with ?subscribed=1
  useEffect(() => {
    if (subscribedParam === '1' || isAuthenticated) {
      getMySubscriptions()
        .then(({ data: subs }) => {
          if (subs) setSubscriptions(subs);
        })
        .catch(() => {});
    }
  }, [subscribedParam, isAuthenticated]);

  // 2. Load Battle items from database & seeds
  const loadBattlesData = useCallback(async (isInitial = false) => {
    if (isInitial && dbBattles.length === 0) {
      setLoadingBattles(true);
    }
    try {
      const items = await getAllBattleItems();
      if (items && items.length > 0) {
        setDbBattles(items);
      }
    } catch (err) {
      console.error('Error loading battles:', err);
    } finally {
      if (isInitial) {
        setLoadingBattles(false);
      }
    }
  }, [dbBattles.length]);

  useEffect(() => {
    loadContestsData();
  }, [loadContestsData]);

  // Background route pre-warm: compile & cache /contest/[id] quietly while user scans the grid
  const prewarmedContestRouteRef = useRef(false);
  useEffect(() => {
    if (prewarmedContestRouteRef.current || contests.length === 0) return;
    prewarmedContestRouteRef.current = true;
    const topIds = contests.slice(0, 3).map((c) => c.id).filter(Boolean);
    if (topIds.length === 0) return;
    const timer = window.setTimeout(() => {
      topIds.forEach((cid) => {
        router.prefetch(`/contest/${cid}?from=contests`);
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [contests, router]);

  useEffect(() => {
    loadBattlesData(true);
  }, [loadBattlesData]);

  // Re-sync data when local mock DB is updated (catalog changes only)
  // Per Performance Playbook v2 §7.10: Never refetch battle feed on mockdb:updated.
  // Votes update optimistically in-place with zero re-mounting.
  useEffect(() => {
    const handleDbUpdate = () => {
      loadContestsData();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('mockdb:updated', handleDbUpdate);
      return () => {
        window.removeEventListener('mockdb:updated', handleDbUpdate);
      };
    }
  }, [loadContestsData]);

  // 2. Load Feed Groups (Groups of 4)
  useEffect(() => {
    async function loadFeedData() {
      setLoadingFeed(true);
      try {
        const groups = await feedService.getNextGroups();
        if (groups && groups.length > 0) {
          setFeedGroups(groups);
          // Restore prior picks
          const initialVotes: Record<string, string> = {};
          groups.forEach((g) => {
            if (g.myPickId) {
              initialVotes[g.id] = g.myPickId;
            }
          });
          setGroupVotes(initialVotes);
        }
      } catch (err) {
        console.error('Error loading feed groups:', err);
      } finally {
        setLoadingFeed(false);
      }
    }
    loadFeedData();
  }, []);

  // Count active filters for header badge
  const activeFilterCount = useMemo(() => {
    return (
      (appliedSearch.trim().length > 0 ? 1 : 0) +
      (onlySubscribed ? 1 : 0) +
      (selectedContestId ? 1 : 0) +
      (sortBy !== 'popular' ? 1 : 0) +
      (selectedTypes.length < 4 ? 1 : 0) +
      (selectedStatuses.length < 3 ? 1 : 0) +
      selectedTags.length
    );
  }, [appliedSearch, onlySubscribed, selectedContestId, sortBy, selectedTypes, selectedStatuses, selectedTags]);

  useEffect(() => {
    setActiveFilterCount(activeFilterCount);
  }, [activeFilterCount, setActiveFilterCount]);

  // Clear contest filter helper
  const clearSelectedContest = useCallback(() => {
    setSelectedContestId(null);
    setActiveGroupId(null);
    if (contestParam) {
      router.replace(mainTab === 'contests' ? '/' : `/?tab=${mainTab}`, { scroll: false });
    }
  }, [contestParam, mainTab, router]);

  // Run keyword/tag search: always shows inline search bar on Contests tab
  const handleRunSearch = useCallback(
    (rawQuery: string) => {
      const cleaned = rawQuery.trim();
      setSearchQuery(cleaned);
      setAppliedSearch(cleaned);
      setSearchBarVisible(true);
      closeFilters();

      if (mainTab !== 'contests') {
        router.replace('/', { scroll: false });
      } else if (qParam && qParam !== cleaned) {
        router.replace(cleaned ? `/?q=${encodeURIComponent(cleaned)}` : '/', {
          scroll: false,
        });
      }

      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [closeFilters, mainTab, qParam, router]
  );

  // Close inline search bar and restore Contests to default view
  const handleCloseSearchBar = useCallback(() => {
    setSearchQuery('');
    setAppliedSearch('');
    setSearchBarVisible(false);
    if (qParam) {
      router.replace('/', { scroll: false });
    }
  }, [qParam, router]);

  // Navigate directly when user clicks a specific contest in autocomplete suggestions
  const handleSelectSuggestedContest = useCallback(
    (contestId: string) => {
      closeFilters();
      router.push(`/contest/${contestId}`);
    },
    [closeFilters, router]
  );

  // Reset filters
  const handleResetFilters = () => {
    setSearchQuery('');
    setAppliedSearch('');
    setSearchBarVisible(false);
    setSortBy('popular');
    setOnlySubscribed(false);
    setSelectedContestId(null);
    setActiveGroupId(null);
    setSelectedTypes(['battle', 'race', 'standard', 'eternal']);
    setSelectedStatuses(['registration', 'active', 'completed']);
    setSelectedTags([]);
    if (contestParam || qParam) {
      router.replace(mainTab === 'contests' ? '/' : `/?tab=${mainTab}`, { scroll: false });
    }
  };

  const handleApplyFilters = () => {
    const cleaned = searchQuery.trim();
    const hadNewSearch = cleaned.length > 0 && cleaned !== appliedSearch;
    setAppliedSearch(cleaned);

    if (cleaned.length > 0) {
      setSearchBarVisible(true);
      if (mainTab !== 'contests' && hadNewSearch) {
        router.replace('/', { scroll: false });
        closeFilters();
        return;
      }
    } else {
      setSearchBarVisible(false);
      if (qParam) {
        router.replace(mainTab === 'contests' ? '/' : `/?tab=${mainTab}`, { scroll: false });
      }
    }

    if (mainTab === 'feed') {
      if (selectedContestId) {
        router.replace(`/?tab=feed&contest=${encodeURIComponent(selectedContestId)}`, { scroll: false });
      } else if (contestParam) {
        router.replace('/?tab=feed', { scroll: false });
      }
    }
    closeFilters();
  };

  // Filtered & sorted contests for Tab 1
  const displayedContests = useMemo(() => {
    let list = [...contests];

    // Forgiving search query across contest titles, tags, categories, and description
    const q = appliedSearch.trim();
    if (q) {
      list = filterAndRankContests(list, q);
    }

    // Subscriptions only
    if (onlySubscribed && subscriptions.length > 0) {
      list = list.filter((c) => subscriptions.includes(c.id));
    }

    // Types filter
    if (selectedTypes.length < 4) {
      list = list.filter((c) => selectedTypes.includes(c.type));
    }

    // Status filter
    if (selectedStatuses.length < 3) {
      list = list.filter((c) => {
        const s = (c.status as string) === 'voting' ? 'active' : c.status;
        return selectedStatuses.includes(s);
      });
    }

    // Tags / Categories filter
    if (selectedTags.length > 0) {
      list = list.filter((c) => {
        const text = `${c.title} ${c.description}`.toLowerCase();
        return selectedTags.some((tag) => {
          if (tag === 'Sports') return text.includes('sport') || text.includes('tennis');
          if (tag === 'Photography') return text.includes('photo') || text.includes('street') || text.includes('portrait');
          if (tag === 'Art') return text.includes('art') || text.includes('concept');
          if (tag === 'Design') return text.includes('design') || text.includes('architect');
          if (tag === 'Creative') return text.includes('creative') || text.includes('ideas') || text.includes('writing');
          return text.includes(tag.toLowerCase());
        });
      });
    }

    // Sorting
    if (sortBy === 'newest') {
      return list.sort((a, b) => {
        const dateA = new Date(a.created_at || 0).getTime();
        const dateB = new Date(b.created_at || 0).getTime();
        return dateB - dateA;
      });
    }

    if (sortBy === 'for_you') {
      return list.sort((a, b) => {
        const aSub = subscriptions.includes(a.id);
        const bSub = subscriptions.includes(b.id);
        if (aSub && !bSub) return -1;
        if (!aSub && bSub) return 1;
        if (b.is_featured !== a.is_featured) {
          return (b.is_featured ? 1 : 0) - (a.is_featured ? 1 : 0);
        }
        const dateA = new Date(a.created_at || 0).getTime();
        const dateB = new Date(b.created_at || 0).getTime();
        return dateB - dateA;
      });
    }

    if (sortBy === 'ending_soon') {
      return list.sort((a, b) => {
        const isAVoting = (a.status as string) === 'active' || (a.status as string) === 'voting';
        const isBVoting = (b.status as string) === 'active' || (b.status as string) === 'voting';
        if (isAVoting && !isBVoting) return -1;
        if (!isAVoting && isBVoting) return 1;
        const dateA = new Date(a.created_at || 0).getTime();
        const dateB = new Date(b.created_at || 0).getTime();
        return dateB - dateA;
      });
    }

    // When an explicit search query is active and default sort is used, preserve relevance ranking
    if (q && sortBy === 'popular') {
      return list;
    }

    // Default 'popular': featured first, and within featured / non-featured, newest first!
    return list.sort((a, b) => {
      if (a.is_featured && !b.is_featured) return -1;
      if (!a.is_featured && b.is_featured) return 1;
      const dateA = new Date(a.created_at || 0).getTime();
      const dateB = new Date(b.created_at || 0).getTime();
      return dateB - dateA;
    });
  }, [contests, appliedSearch, onlySubscribed, selectedTypes, selectedStatuses, selectedTags, sortBy, subscriptions]);

  // Progressive lazy batching for Contests catalog
  const paginatedContests = useMemo(() => {
    return displayedContests.slice(0, visibleContestsCount);
  }, [displayedContests, visibleContestsCount]);

  const hasMoreContests = visibleContestsCount < displayedContests.length;

  const handleLoadMoreContests = useCallback(() => {
    setVisibleContestsCount((prev) => Math.min(prev + 8, displayedContests.length));
  }, [displayedContests.length]);

  // Transform paginated contests into Pinterest-style PinItem batch entries
  const contestPins: PinItem[] = useMemo(() => {
    return paginatedContests.map((contest, index) => {
      const isSubscribed = subscriptions.includes(contest.id);
      const isVoting = (contest.status as string) === 'voting' || contest.status === 'active';
      const isNew =
        contest.created_at &&
        Date.now() - new Date(contest.created_at).getTime() < 1000 * 60 * 60 * 48;

      // Realistic dynamic aspect ratio variation for masonry harmony
      const heightVariants = [760, 620, 800, 680, 720, 580];
      const estimatedHeight =
        (contest as any).cover_height || heightVariants[index % heightVariants.length];
      const estimatedWidth = (contest as any).cover_width || 600;

      return {
        id: contest.id,
        photo: contest.cover_url || '',
        title: contest.title,
        subtitle: contest.categories?.name || 'Photography',
        width: estimatedWidth,
        height: estimatedHeight,
        dominantColor: (contest as any).dominantColor || '#1c1917',
        blurDataURL: (contest as any).cover_blur,
        isLive: isVoting,
        badge: isVoting
          ? undefined
          : contest.type === 'battle'
          ? 'Battle'
          : contest.type === 'race'
          ? 'Race'
          : contest.type === 'eternal'
          ? 'Hall of Fame'
          : 'Contest',
        isSubscribed: isSubscribed,
        tag: isNew ? 'NEW' : undefined,
        href: `/contest/${contest.id}`,
        raw: contest,
      };
    });
  }, [paginatedContests, subscriptions]);

  // Contests map for instant lookup across tabs
  const contestsMap = useMemo(() => {
    const map: Record<string, Contest> = {};
    contests.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [contests]);

  // ── Tab 2: Group Voting handler (with unvote / toggle support) ──
  const handleVoteInGroup = async (groupId: string, participantId: string | null) => {
    setActiveGroupId(groupId);
    if (!participantId) {
      setGroupVotes((prev) => {
        const next = { ...prev };
        delete next[groupId];
        return next;
      });
      try {
        await cancelContestVote({ contestId: groupId });
      } catch (e) {
        console.warn('Group vote cancel recorded locally:', e);
      }
      return;
    }

    setGroupVotes((prev) => ({ ...prev, [groupId]: participantId }));
    try {
      await voteService.castVote(groupId, participantId);
    } catch (e) {
      console.warn('Vote recorded locally');
    }
  };

  // ── Tab 3: Dynamic Battles data & vote handler ──
  const effectiveBattles = useMemo(() => {
    return dbBattles.length > 0 ? dbBattles : SEED_SAMPLE_BATTLES;
  }, [dbBattles]);

  const allBattles = useMemo(() => {
    const combined = [...effectiveBattles, ...extraBattles];
    return combined.map((b) => {
      const override = battleOverrides[b.id];
      if (!override) return b;
      return {
        ...b,
        red: { ...b.red, percent: override.redPercent },
        green: { ...b.green, percent: override.greenPercent },
      };
    });
  }, [effectiveBattles, extraBattles, battleOverrides]);

  const handleBattleVote = (battleId: string, corner: 'red' | 'green' | null) => {
    setActiveBattleId(battleId);
    if (!corner) {
      setBattleVotes((prev) => {
        const next = { ...prev };
        delete next[battleId];
        return next;
      });
      const targetBattle = allBattles.find((b) => b.id === battleId);
      if (targetBattle && targetBattle.contestId) {
        cancelBattleVote(targetBattle.contestId).catch((e) =>
          console.warn('Battle vote cancel notice:', e)
        );
        if (user?.id) {
          removePreferenceSignalForVote(user.id, targetBattle.contestId);
        }
      }
      return;
    }

    setBattleVotes((prev) => ({
      ...prev,
      [battleId]: corner,
    }));

    const targetBattle = allBattles.find((b) => b.id === battleId);
    if (targetBattle && targetBattle.contestId) {
      const chosenParticipantId = corner === 'red' ? targetBattle.red.id : targetBattle.green.id;
      castBattleVote(targetBattle.contestId, chosenParticipantId).catch((e) =>
        console.warn('Battle vote persist notice:', e)
      );
      if (user?.id) {
        recordPreferenceSignalForVote({
          userId: user.id,
          contestId: targetBattle.contestId,
          contestTitle: targetBattle.title,
          chosenSide: corner === 'red' ? 'a' : 'b',
          chosenLabel: corner === 'red' ? targetBattle.red.name : targetBattle.green.name,
          rejectedLabel: corner === 'red' ? targetBattle.green.name : targetBattle.red.name,
          trustWeight: 1,
        });
      }
    }
  };

  const handleLoadMoreBattles = useCallback(() => {
    setExtraBattles((prev) => {
      const existingIds = new Set([...effectiveBattles.map((b) => b.id), ...prev.map((b) => b.id)]);
      const newBatch = getMoreRecommendedBattles(effectiveBattles.length + prev.length, existingIds);
      if (newBatch.length === 0) return prev;
      return [...prev, ...newBatch];
    });
  }, [effectiveBattles]);

  const handleLoadMoreFeed = useCallback(() => {
    setFeedGroups((prev) => {
      if (prev.length === 0) return prev;
      const batchIdx = Math.floor(prev.length / 4) + 1;
      const moreGroups = prev.slice(0, 4).map((g, i) => ({
        ...g,
        id: `${g.id}-stream-${batchIdx}-${i}`,
        contestTitle: `${g.contestTitle} · Round ${batchIdx + 1}`,
      }));
      return [...prev, ...moreGroups];
    });
  }, []);

  // Build synthetic 4-card voting groups for any active/selected contest that has no mock feed groups yet
  const buildSyntheticGroupsForContest = useCallback((contest: Contest): Group[] => {
    const contestSeedParticipants = SEED_PARTICIPANTS.filter(
      (p) => p.contest_id === contest.id && p.submission_data?.photos?.[0]
    );

    const candidateMembers: Array<{ id: string; title: string; photo: string }> =
      contestSeedParticipants.map((p, idx) => ({
        id: p.id,
        title: p.submission_data?.name || `${contest.title} #${idx + 1}`,
        photo: resolveImageUrl(p.submission_data.photos![0], 'submissions'),
      }));

    // Fill from contest gallery_photos + cover_url if fewer than 4
    const fallbackGallery = [
      ...(contest.gallery_photos || []),
      ...(contest.cover_url ? [contest.cover_url] : []),
    ].map((url) => resolveImageUrl(url, 'contests'));

    const fallbackTitles = [
      'Golden Hour Frame',
      'Quiet Horizon',
      'Stillness in Light',
      'Editorial Study',
      'Evening Shadow',
      'Natural Contrast',
      'Chromatic Depth',
      'Pure Form',
    ];

    const fallbackPhotos = [
      'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=900&q=80',
      'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=900&q=80',
      'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=900&q=80',
      'https://images.unsplash.com/photo-1519681393784-d120267933ba?w=900&q=80',
    ];

    let cursor = 0;
    while (candidateMembers.length < 4) {
      const photo =
        fallbackGallery[cursor] ||
        fallbackPhotos[cursor % fallbackPhotos.length];
      candidateMembers.push({
        id: `${contest.id}-entry-${cursor + 1}`,
        title: fallbackTitles[cursor % fallbackTitles.length],
        photo,
      });
      cursor += 1;
    }

    const nowIso = new Date().toISOString();
    const endIso = new Date(Date.now() + 72 * 3600_000).toISOString();
    const weights = [34, 29, 22, 15];

    const group1Members: GroupMember[] = candidateMembers.slice(0, 4).map((m, idx) => ({
      participantId: m.id,
      title: m.title,
      photo: m.photo,
      rankInGroup: idx + 1,
      sharePercent: weights[idx],
      result: null,
    }));

    const groups: Group[] = [
      {
        id: `synth-${contest.id}-g1`,
        contestId: contest.id,
        contestTitle: contest.title,
        stageType: 'group_stage',
        roundNumber: 1,
        groupNumber: 1,
        status: 'active',
        startsAt: nowIso,
        endsAt: endIso,
        members: group1Members,
        myPickId: null,
      },
    ];

    if (candidateMembers.length >= 8) {
      const group2Members: GroupMember[] = candidateMembers.slice(4, 8).map((m, idx) => ({
        participantId: m.id,
        title: m.title,
        photo: m.photo,
        rankInGroup: idx + 1,
        sharePercent: weights[idx],
        result: null,
      }));
      groups.push({
        id: `synth-${contest.id}-g2`,
        contestId: contest.id,
        contestTitle: contest.title,
        stageType: 'group_stage',
        roundNumber: 1,
        groupNumber: 2,
        status: 'active',
        startsAt: nowIso,
        endsAt: endIso,
        members: group2Members,
        myPickId: null,
      });
    }

    return groups;
  }, []);

  // Contests eligible for Feed contest filter (saved/subscribed contests listed first)
  const filterableContests = useMemo(() => {
    const nonBattles = contests.filter((c) => c.type !== 'battle');
    return [...nonBattles].sort((a, b) => {
      const aSub = subscriptions.includes(a.id) ? 1 : 0;
      const bSub = subscriptions.includes(b.id) ? 1 : 0;
      if (aSub !== bSub) return bSub - aSub;
      const aLive = a.status === 'active' || (a.status as string) === 'voting' ? 1 : 0;
      const bLive = b.status === 'active' || (b.status as string) === 'voting' ? 1 : 0;
      if (aLive !== bLive) return bLive - aLive;
      return (a.title || '').localeCompare(b.title || '');
    });
  }, [contests, subscriptions]);

  // ── FILTERED FEED GROUPS (by contest, subscriptions, search query, tags, popularity) ──
  const displayedFeedGroups = useMemo(() => {
    const combinedGroups: Group[] = [...feedGroups];
    const presentContestIds = new Set(feedGroups.map((g) => g.contestId));

    // Ensure selectedContestId always has votable 4-card groups
    if (selectedContestId && !presentContestIds.has(selectedContestId)) {
      const targetContest = contestsMap[selectedContestId];
      if (targetContest) {
        combinedGroups.unshift(...buildSyntheticGroupsForContest(targetContest));
        presentContestIds.add(selectedContestId);
      }
    }

    // Ensure subscribed non-battle contests also have groups when filtering by My Subscriptions
    if (onlySubscribed) {
      subscriptions.forEach((subId) => {
        if (!presentContestIds.has(subId)) {
          const c = contestsMap[subId];
          if (c && c.type !== 'battle') {
            combinedGroups.push(...buildSyntheticGroupsForContest(c));
            presentContestIds.add(subId);
          }
        }
      });
    }

    return combinedGroups
      .filter((group) => {
        // 0. Specific Contest filter
        if (selectedContestId && group.contestId !== selectedContestId) {
          return false;
        }

        const parentContest = contestsMap[group.contestId];
        const searchTarget = `${group.contestTitle || ''} ${parentContest?.title || ''} ${parentContest?.description || ''} ${group.members?.map((m) => m.title).join(' ') || ''}`.toLowerCase();

        // 1. Search filter
        if (appliedSearch.trim() && !searchTarget.includes(appliedSearch.trim().toLowerCase())) {
          return false;
        }

        // 2. Subscribed filter
        if (onlySubscribed && !subscriptions.includes(group.contestId)) {
          return false;
        }

        // 3. Selected Tags filter
        if (selectedTags.length > 0) {
          const matchesTag = selectedTags.some((tag) => {
            const t = tag.toLowerCase();
            if (t === 'sports') return searchTarget.includes('sport') || searchTarget.includes('tennis');
            if (t === 'photography') return searchTarget.includes('photo') || searchTarget.includes('portrait') || searchTarget.includes('glamour');
            if (t === 'art') return searchTarget.includes('art') || searchTarget.includes('neon') || searchTarget.includes('illustration');
            if (t === 'design') return searchTarget.includes('design') || searchTarget.includes('concept') || searchTarget.includes('3d');
            if (t === 'creative') return searchTarget.includes('creative') || searchTarget.includes('talent') || searchTarget.includes('nature');
            return searchTarget.includes(t);
          });
          if (!matchesTag) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'popular') {
          const aPopular = (contestsMap[a.contestId]?.is_featured || (contestsMap[a.contestId] as any)?.isFeatured) ? 1 : 0;
          const bPopular = (contestsMap[b.contestId]?.is_featured || (contestsMap[b.contestId] as any)?.isFeatured) ? 1 : 0;
          return bPopular - aPopular;
        }
        return 0;
      });
  }, [
    feedGroups,
    contestsMap,
    selectedContestId,
    appliedSearch,
    onlySubscribed,
    selectedTags,
    sortBy,
    subscriptions,
    buildSyntheticGroupsForContest,
  ]);

  // ── FILTERED BATTLES (by search query, tags, popularity) ──
  const displayedBattles = useMemo(() => {
    return allBattles
      .filter((battle) => {
        const parentContest = battle.contestId ? contestsMap[battle.contestId] : null;
        const searchTarget = `${battle.title} ${battle.category} ${battle.red.name} ${battle.green.name} ${battle.red.author} ${battle.green.author} ${parentContest?.description || ''} ${battle.tags?.join(' ') || ''}`.toLowerCase();

        // 1. Search filter
        if (appliedSearch.trim() && !searchTarget.includes(appliedSearch.trim().toLowerCase())) {
          return false;
        }

        // 2. Subscribed filter
        if (onlySubscribed && battle.contestId && !subscriptions.includes(battle.contestId)) {
          return false;
        }

        // 3. Selected Tags filter
        if (selectedTags.length > 0) {
          const matchesTag = selectedTags.some((tag) => {
            if (battle.tags?.includes(tag)) return true;
            const t = tag.toLowerCase();
            if (t === 'sports') return searchTarget.includes('sport') || searchTarget.includes('tennis');
            if (t === 'photography') return searchTarget.includes('photo') || searchTarget.includes('portrait') || searchTarget.includes('glamour');
            if (t === 'art') return searchTarget.includes('art') || searchTarget.includes('neon') || searchTarget.includes('cyberpunk');
            if (t === 'design') return searchTarget.includes('design') || searchTarget.includes('concept') || searchTarget.includes('3d');
            if (t === 'creative') return searchTarget.includes('creative') || searchTarget.includes('talent') || searchTarget.includes('nature');
            return searchTarget.includes(t);
          });
          if (!matchesTag) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const aContest = a.contestId ? contestsMap[a.contestId] : null;
        const bContest = b.contestId ? contestsMap[b.contestId] : null;
        const dateA = aContest?.created_at ? new Date(aContest.created_at).getTime() : 0;
        const dateB = bContest?.created_at ? new Date(bContest.created_at).getTime() : 0;

        if (sortBy === 'newest') {
          return dateB - dateA;
        }

        if (sortBy === 'popular') {
          if (Boolean(b.isPopular) !== Boolean(a.isPopular)) {
            return (b.isPopular ? 1 : 0) - (a.isPopular ? 1 : 0);
          }
          return dateB - dateA;
        }

        return dateB - dateA;
      });
  }, [allBattles, contestsMap, appliedSearch, onlySubscribed, selectedTags, sortBy, subscriptions]);

  return (
    <div className="w-full min-h-dvh bg-bg text-ink flex flex-col selection:bg-accent/30">
      {/* ── Top Header with 3 Tabs: Contests | Feed | Battles ── */}
      <AppHeader mainTab={mainTab} onTabChange={handleTabChange} />

      {/* Responsive App Container */}
      <div
        className={`w-full flex flex-col bg-bg relative transition-all duration-300 ${
          mainTab === 'contests'
            ? 'max-w-[1600px] mx-auto min-h-0 pb-10 md:pb-20 page-edge-pad'
            : 'w-full max-w-none mx-auto h-app pb-0 overflow-hidden'
        }`}
      >

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* ── TAB 1: CONTESTS (Catalog of all contests) ───────────────────── */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {mainTab === 'contests' && (
          <motion.main
            key="tab-contests"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="flex-1 pt-[var(--edge-pad)]"
          >
            {/* Inline Search Bar — shown between navbar & cards only while search mode is active */}
            <AnimatePresence initial={false}>
              {searchBarVisible && (
                <motion.div
                  key="inline-contests-search"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="mb-[var(--edge-pad)] max-w-2xl"
                >
                  <div className="flex items-center gap-2 sm:gap-2.5">
                    <div className="min-w-0 flex-1">
                      <ContestSearchInput
                        value={searchQuery}
                        onChange={setSearchQuery}
                        onSubmit={handleRunSearch}
                        onSelectTag={handleRunSearch}
                        onSelectContest={handleSelectSuggestedContest}
                        contests={contests}
                        variant="inline"
                        placeholder="Search contests by name or #tag..."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCloseSearchBar}
                      aria-label="Close search and restore Contests"
                      title="Close search"
                      className="grid h-11 w-11 sm:h-12 sm:w-12 shrink-0 place-items-center rounded-2xl border border-line bg-surface text-muted hover:border-line-strong hover:text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      <X size={18} strokeWidth={2.2} />
                    </button>
                  </div>

                  {!loadingContests && appliedSearch.trim().length > 0 && (
                    <p className="mt-2 pl-1 text-xs text-muted">
                      {displayedContests.length}{' '}
                      {displayedContests.length === 1 ? 'contest' : 'contests'} for &ldquo;
                      {appliedSearch.trim()}&rdquo;
                    </p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {loadingContests ? (
              <ContestGridSkeleton count={6} />
            ) : displayedContests.length === 0 ? (
              <div className="bg-surface border border-line rounded-2xl p-8 text-center my-6 max-w-xl mx-auto">
                <div className="w-11 h-11 rounded-full bg-surface-2 border border-line flex items-center justify-center mx-auto mb-3 text-accent">
                  <Search size={20} strokeWidth={2} />
                </div>
                <h3 className="font-display text-lg font-bold text-ink mb-1">
                  No contests found
                </h3>
                <p className="text-xs text-muted mb-5">
                  Try another title, partial keyword, or tag — or reset active filters.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-5 py-2.5 rounded-full bg-accent-solid hover:bg-accent-hover text-white font-semibold text-xs transition-colors"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <PinGrid
                pins={contestPins}
                columns={columnsCount}
                batchSize={8}
                hasMore={hasMoreContests}
                onLoadMore={handleLoadMoreContests}
                onFail="placeholder"
              />
            )}
          </motion.main>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* ── TAB 2: FEED (TikTok-style swipe stream of groups of 4) ──────── */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {mainTab === 'feed' && (
          <motion.main
            key="tab-feed"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="flex-1 flex flex-col h-full min-h-0 overflow-hidden"
          >
            {loadingFeed ? (
              <FeedGroupSkeleton />
            ) : (
              <TikTokFeedView
                groups={displayedFeedGroups}
                contestsMap={contestsMap}
                groupVotes={groupVotes}
                onVote={handleVoteInGroup}
                onResetFilters={handleResetFilters}
                onLoadMore={handleLoadMoreFeed}
                activeGroupId={activeGroupId}
                onActiveGroupChange={setActiveGroupId}
                modalOpen={filtersOpen}
              />
            )}
          </motion.main>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* ── TAB 3: BATTLES (TikTok-style 1v1 duels & races) ──────────────── */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {mainTab === 'battles' && (
          <motion.main
            key="tab-battles"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="flex-1 flex flex-col h-full min-h-0 overflow-hidden"
          >
            {loadingBattles ? (
              <BattleArenaSkeleton />
            ) : (
              <LiveBattleFeedComplete
                battles={displayedBattles}
                contestsMap={contestsMap}
                battleVotes={battleVotes}
                onVote={handleBattleVote}
                onResetFilters={handleResetFilters}
                onLoadMore={handleLoadMoreBattles}
                modalOpen={filtersOpen}
                activeBattleId={activeBattleId}
                onActiveBattleChange={setActiveBattleId}
              />
            )}
          </motion.main>
        )}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* ── SEARCH & FILTER PANEL (Full-height drawer on all viewports) ──── */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {filtersOpen && (
          <div
            className="fixed inset-0 z-50 bg-scrim backdrop-blur-[2px] flex justify-end animate-fade-in"
            onClick={closeFilters}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg lg:max-w-none lg:w-[24rem] h-dvh bg-surface-2 border-l border-line flex flex-col shadow-2xl animate-fade-in pt-[env(safe-area-inset-top,0px)]"
              role="dialog"
              aria-modal="true"
              aria-label="Search and filters"
            >
              {/* Header */}
              <div className="flex shrink-0 items-center justify-between px-5 py-3.5 border-b border-line">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal size={17} className="text-accent" strokeWidth={2.2} />
                  <h3 className="text-title font-display font-semibold text-ink">
                    Filter &amp; Sort
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeFilters}
                  aria-label="Close filters"
                  className="w-10 h-10 -mr-1.5 rounded-full text-muted hover:bg-surface hover:text-ink flex items-center justify-center transition-colors"
                >
                  <X size={18} strokeWidth={2.4} />
                </button>
              </div>

              {/* Scrollable Filter Controls */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 thin-scroll">
                {/* Search input with live suggestions & explicit Search button */}
                <div>
                  <label className="text-xs font-medium text-faint block mb-2">
                    Keywords
                  </label>
                  <ContestSearchInput
                    inputRef={searchInputRef}
                    value={searchQuery}
                    onChange={setSearchQuery}
                    onSubmit={handleRunSearch}
                    onSelectTag={handleRunSearch}
                    onSelectContest={handleSelectSuggestedContest}
                    contests={contests}
                    variant="drawer"
                    placeholder="Search by contest name or #tag..."
                  />
                </div>

                {/* Sorting options */}
                <div>
                  <label className="text-xs font-medium text-faint block mb-2">
                    Sort By
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
                    {[
                      { id: 'popular', label: 'Popular' },
                      { id: 'newest', label: 'Newest' },
                      { id: 'for_you', label: 'For You' },
                      { id: 'ending_soon', label: 'Ending Soon' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSortBy(opt.id as typeof sortBy)}
                        className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition-colors text-center whitespace-nowrap ${
                          sortBy === opt.id
                            ? 'border border-accent bg-accent/15 text-accent-soft'
                            : 'bg-surface text-muted hover:text-ink border border-line'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Subscriptions toggle */}
                <button
                  type="button"
                  onClick={() => setOnlySubscribed((prev) => !prev)}
                  role="switch"
                  aria-checked={onlySubscribed}
                  className="w-full flex items-center justify-between p-3.5 rounded-xl bg-surface border border-line text-left hover:border-line-strong transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <Star size={16} className={onlySubscribed ? 'text-accent fill-accent' : 'text-muted'} />
                    <div>
                      <div className="text-sm font-semibold text-ink">My Subscriptions</div>
                      <div className="text-xs text-muted">
                        {subscriptions.length > 0
                          ? `${subscriptions.length} saved contest${subscriptions.length === 1 ? '' : 's'}`
                          : 'Only followed contests'}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                      onlySubscribed ? 'bg-accent' : 'bg-surface-2 border border-line'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-ink transition-transform ${
                        onlySubscribed ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </button>

                {/* Filter by Specific Contest (Saved contests highlighted first) */}
                {filterableContests.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-medium text-faint">
                        Vote in Contest
                      </label>
                      {selectedContestId && (
                        <button
                          type="button"
                          onClick={clearSelectedContest}
                          className="text-[11px] font-semibold text-accent hover:text-accent-soft cursor-pointer"
                        >
                          Show all
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedContestId(null);
                          setActiveGroupId(null);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          !selectedContestId
                            ? 'border border-accent bg-accent/15 text-accent-soft'
                            : 'bg-surface text-muted hover:text-ink border border-line'
                        }`}
                      >
                        All contests
                      </button>

                      {filterableContests.map((c) => {
                        const isChosen = selectedContestId === c.id;
                        const isSavedItem = subscriptions.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedContestId(isChosen ? null : c.id);
                              setActiveGroupId(null);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 max-w-full cursor-pointer ${
                              isChosen
                                ? 'border border-accent bg-accent/15 text-accent-soft'
                                : 'bg-surface text-muted hover:text-ink border border-line'
                            }`}
                          >
                            {isSavedItem && (
                              <Bookmark
                                size={11}
                                className="text-accent fill-accent shrink-0"
                              />
                            )}
                            <span className="truncate">{c.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Categories */}
                <div>
                  <label className="text-xs font-medium text-faint block mb-2">
                    Categories
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {ALL_TAGS.map((tag) => {
                      const isSelected = selectedTags.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setSelectedTags((prev) =>
                              isSelected ? prev.filter((t) => t !== tag) : [...prev, tag]
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            isSelected
                              ? 'border border-accent bg-accent/15 text-accent-soft'
                              : 'bg-surface text-muted hover:text-ink border border-line'
                          }`}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Contest formats */}
                <div>
                  <label className="text-xs font-medium text-faint block mb-2">
                    Formats
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {CONTEST_TYPES.map((t) => {
                      const isSelected = selectedTypes.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setSelectedTypes((prev) =>
                              isSelected
                                ? prev.length > 1
                                  ? prev.filter((id) => id !== t.id)
                                  : prev
                                : [...prev, t.id]
                            )
                          }
                          className={`py-2.5 px-3 rounded-xl text-xs font-semibold text-left flex items-center justify-between transition-colors ${
                            isSelected
                              ? 'border border-accent bg-accent/15 text-accent-soft'
                              : 'bg-surface text-muted border border-line hover:text-ink'
                          }`}
                        >
                          <span className="truncate">{t.label}</span>
                          {isSelected && <Check size={14} strokeWidth={2.5} className="text-accent shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Status */}
                <div>
                  <label className="text-xs font-medium text-faint block mb-2">
                    Status
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {CONTEST_STATUSES.map((s) => {
                      const isSelected = selectedStatuses.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() =>
                            setSelectedStatuses((prev) =>
                              isSelected
                                ? prev.length > 1
                                  ? prev.filter((id) => id !== s.id)
                                  : prev
                                : [...prev, s.id]
                            )
                          }
                          className={`py-2.5 px-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                            isSelected
                              ? 'border border-accent bg-accent/15 text-accent-soft'
                              : 'bg-surface text-muted border border-line hover:text-ink'
                          }`}
                        >
                          {s.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Pinned Action Footer */}
              <div className="shrink-0 flex gap-2.5 px-5 py-4 border-t border-line bg-surface-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="flex-1 h-11 px-4 rounded-xl bg-surface hover:bg-bg border border-line text-muted hover:text-ink font-semibold text-sm transition-colors"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleApplyFilters}
                  className="flex-1 h-11 px-4 rounded-xl bg-accent-solid hover:bg-accent-hover text-white font-semibold text-sm shadow-md transition-colors"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <HomePageContent />
    </Suspense>
  );
}
