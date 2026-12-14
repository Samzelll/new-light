"use client";

import React, { Suspense, useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, X, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import dynamic from 'next/dynamic';
import { useAuth } from '@/hooks/useAuth';
import { useColumns } from '@/hooks/useColumns';
import { useChrome } from '@/components/navigation/ChromeContext';
import { AppHeader, type MainTab } from '@/components/layout/AppHeader';
import type { BattleItem } from '@/types/battle';
import { getContests, getMySubscriptions, Contest } from '@/services/contestService';
import { getAllBattleItems } from '@/services/battleDataService';
import { getLiveFeedGroups } from '@/services/feedApiService';
import type { Group } from '@/services/types';
import { PinGrid } from '@/features/pin-grid';
import {
  ContestGridSkeleton,
  BattleArenaSkeleton,
  FeedGroupSkeleton,
} from '@/components/common/Skeletons';
import { ContestSearchInput } from '@/components/search/ContestSearchInput';
import { FilterDrawer } from '@/features/home/FilterDrawer';
import { useVotingActions } from '@/features/home/useVotingActions';
import {
  filterAndSortContests,
  filterBattles,
  filterFeedGroups,
  mapContestsToPins,
  type SortMode,
} from '@/features/home/contestCatalogMappers';

const ContestFeedView = dynamic(
  () => import('@/components/feed/ContestFeedView').then((m) => m.ContestFeedView),
  { ssr: false, loading: () => <FeedGroupSkeleton /> }
);

const BattleFeedView = dynamic(
  () => import('@/components/contest/BattleFeedView').then((m) => m.BattleFeedView),
  { ssr: false, loading: () => <BattleArenaSkeleton /> }
);

function HomePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated } = useAuth();
  const { filtersOpen, closeFilters, setActiveFilterCount } = useChrome();

  const tabParam = searchParams.get('tab');
  const contestParam = searchParams.get('contest');
  const subscribedParam = searchParams.get('subscribed');
  const qParam = searchParams.get('q');
  const mainTab: MainTab =
    tabParam === 'feed' || tabParam === 'battles' ? tabParam : 'contests';

  const [contests, setContests] = useState<Contest[]>([]);
  const [subscriptions, setSubscriptions] = useState<string[]>([]);
  const [loadingContests, setLoadingContests] = useState(true);

  const [feedGroups, setFeedGroups] = useState<Group[]>([]);
  const [groupVotes, setGroupVotes] = useState<Record<string, string>>({});
  const [loadingFeed, setLoadingFeed] = useState(false);

  const [dbBattles, setDbBattles] = useState<BattleItem[]>([]);
  const [loadingBattles, setLoadingBattles] = useState(false);
  const [battleVotes, setBattleVotes] = useState<Record<string, 'red' | 'green'>>({});
  const [activeBattleId, setActiveBattleId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  const battlesLoadedRef = useRef(false);
  const feedLoadedRef = useRef(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [searchBarVisible, setSearchBarVisible] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('popular');
  const [onlySubscribed, setOnlySubscribed] = useState(false);
  const [selectedContestId, setSelectedContestId] = useState<string | null>(contestParam);
  const [selectedTypes, setSelectedTypes] = useState<string[]>([
    'battle',
    'race',
    'standard',
    'eternal',
  ]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([
    'registration',
    'active',
    'completed',
  ]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const [visibleContestsCount, setVisibleContestsCount] = useState(10);
  const pendingScrollRestoreRef = useRef<number>(0);
  const hydratedViewStateRef = useRef(false);
  const skipNextPaginationResetRef = useRef(true);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const columnsCount = useColumns();

  useEffect(() => {
    if (qParam && qParam.trim()) {
      const cleaned = qParam.trim();
      setSearchQuery(cleaned);
      setAppliedSearch(cleaned);
      setSearchBarVisible(true);
    }
  }, [qParam]);

  useEffect(() => {
    if (contestParam) {
      setSelectedContestId(contestParam);
      setActiveGroupId(null);
    }
  }, [contestParam]);

  // Restore saved Contests scroll position & filter state on Back navigation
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
        sortBy?: SortMode;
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

  useEffect(() => {
    if (skipNextPaginationResetRef.current) {
      skipNextPaginationResetRef.current = false;
      return;
    }
    setVisibleContestsCount(10);
  }, [
    appliedSearch,
    onlySubscribed,
    selectedContestId,
    selectedTypes,
    selectedStatuses,
    selectedTags,
    sortBy,
  ]);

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

  const handleTabChange = useCallback(
    (tab: MainTab) => {
      if (tab === 'feed' && selectedContestId) {
        router.replace(`/?tab=feed&contest=${encodeURIComponent(selectedContestId)}`, {
          scroll: false,
        });
        return;
      }
      router.replace(tab === 'contests' ? '/' : `/?tab=${tab}`, { scroll: false });
    },
    [router, selectedContestId]
  );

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

  useEffect(() => {
    if (subscribedParam === '1' || isAuthenticated) {
      getMySubscriptions()
        .then(({ data: subs }) => {
          if (subs) setSubscriptions(subs);
        })
        .catch(() => {});
    }
  }, [subscribedParam, isAuthenticated]);

  const loadBattlesData = useCallback(async (isInitial = false) => {
    if (isInitial) setLoadingBattles(true);
    try {
      const items = await getAllBattleItems();
      const safeItems = Array.isArray(items) ? items : [];
      setDbBattles(safeItems);
      battlesLoadedRef.current = true;
      const serverVotes: Record<string, 'red' | 'green'> = {};
      safeItems.forEach((b) => {
        if (b.myCorner === 'red' || b.myCorner === 'green') {
          serverVotes[b.id] = b.myCorner;
        }
      });
      if (Object.keys(serverVotes).length > 0) {
        setBattleVotes((prev) => ({ ...serverVotes, ...prev }));
      }
    } catch (err) {
      console.error('Error loading battles:', err);
    } finally {
      if (isInitial) setLoadingBattles(false);
    }
  }, []);

  const loadFeedData = useCallback(async () => {
    setLoadingFeed(true);
    try {
      const groups = await getLiveFeedGroups();
      setFeedGroups(groups);
      feedLoadedRef.current = true;
      const initialVotes: Record<string, string> = {};
      groups.forEach((g) => {
        if (g.myPickId) initialVotes[g.id] = g.myPickId;
      });
      setGroupVotes(initialVotes);
    } catch (err) {
      console.error('Error loading feed groups:', err);
    } finally {
      setLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    loadContestsData();
  }, [loadContestsData]);

  const prewarmedContestRouteRef = useRef(false);
  useEffect(() => {
    if (prewarmedContestRouteRef.current || contests.length === 0) return;
    prewarmedContestRouteRef.current = true;
    const topIds = contests.slice(0, 3).map((c) => c.id).filter(Boolean);
    if (topIds.length === 0) return;
    const timer = window.setTimeout(() => {
      topIds.forEach((cid) => router.prefetch(`/contest/${cid}?from=contests`));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [contests, router]);

  useEffect(() => {
    if (mainTab === 'battles' && !battlesLoadedRef.current) loadBattlesData(true);
  }, [mainTab, loadBattlesData]);

  useEffect(() => {
    if (mainTab === 'feed' && !feedLoadedRef.current) loadFeedData();
  }, [mainTab, loadFeedData]);

  useEffect(() => {
    const handleDbUpdate = () => {
      loadContestsData();
      battlesLoadedRef.current = false;
      feedLoadedRef.current = false;
      if (mainTab === 'battles') loadBattlesData(false);
      if (mainTab === 'feed') loadFeedData();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('contests:updated', handleDbUpdate);
      return () => window.removeEventListener('contests:updated', handleDbUpdate);
    }
  }, [mainTab, loadContestsData, loadBattlesData, loadFeedData]);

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
  }, [
    appliedSearch,
    onlySubscribed,
    selectedContestId,
    sortBy,
    selectedTypes,
    selectedStatuses,
    selectedTags,
  ]);

  useEffect(() => {
    setActiveFilterCount(activeFilterCount);
  }, [activeFilterCount, setActiveFilterCount]);

  const clearSelectedContest = useCallback(() => {
    setSelectedContestId(null);
    setActiveGroupId(null);
    if (contestParam) {
      router.replace(mainTab === 'contests' ? '/' : `/?tab=${mainTab}`, { scroll: false });
    }
  }, [contestParam, mainTab, router]);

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

  const handleCloseSearchBar = useCallback(() => {
    setSearchQuery('');
    setAppliedSearch('');
    setSearchBarVisible(false);
    if (qParam) router.replace('/', { scroll: false });
  }, [qParam, router]);

  const handleSelectSuggestedContest = useCallback(
    (contestId: string) => {
      closeFilters();
      router.push(`/contest/${contestId}`);
    },
    [closeFilters, router]
  );

  const handleResetFilters = useCallback(() => {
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
  }, [contestParam, mainTab, qParam, router]);

  const handleApplyFilters = useCallback(() => {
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
        router.replace(`/?tab=feed&contest=${encodeURIComponent(selectedContestId)}`, {
          scroll: false,
        });
      } else if (contestParam) {
        router.replace('/?tab=feed', { scroll: false });
      }
    }
    closeFilters();
  }, [appliedSearch, closeFilters, contestParam, mainTab, qParam, router, searchQuery, selectedContestId]);

  const displayedContests = useMemo(
    () =>
      filterAndSortContests(contests, {
        appliedSearch,
        onlySubscribed,
        selectedTypes,
        selectedStatuses,
        selectedTags,
        sortBy,
        subscriptions,
      }),
    [
      contests,
      appliedSearch,
      onlySubscribed,
      selectedTypes,
      selectedStatuses,
      selectedTags,
      sortBy,
      subscriptions,
    ]
  );

  const paginatedContests = useMemo(
    () => displayedContests.slice(0, visibleContestsCount),
    [displayedContests, visibleContestsCount]
  );
  const hasMoreContests = visibleContestsCount < displayedContests.length;

  const handleLoadMoreContests = useCallback(() => {
    setVisibleContestsCount((prev) => Math.min(prev + 8, displayedContests.length));
  }, [displayedContests.length]);

  const contestPins = useMemo(
    () => mapContestsToPins(paginatedContests, subscriptions),
    [paginatedContests, subscriptions]
  );

  const contestsMap = useMemo(() => {
    const map: Record<string, Contest> = {};
    contests.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [contests]);

  const { voteToast, handleVoteInGroup, handleBattleVote } = useVotingActions({
    isAuthenticated,
    userId: user?.id,
    mainTab,
    feedGroups,
    allBattles: dbBattles,
    groupVotes,
    setGroupVotes,
    battleVotes,
    setBattleVotes,
    setActiveGroupId,
    setActiveBattleId,
    loadFeedData,
    loadBattlesData,
  });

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

  const displayedFeedGroups = useMemo(
    () =>
      filterFeedGroups(feedGroups, contestsMap, {
        selectedContestId,
        appliedSearch,
        onlySubscribed,
        selectedTags,
        sortBy,
        subscriptions,
      }),
    [
      feedGroups,
      contestsMap,
      selectedContestId,
      appliedSearch,
      onlySubscribed,
      selectedTags,
      sortBy,
      subscriptions,
    ]
  );

  const displayedBattles = useMemo(
    () =>
      filterBattles(dbBattles, contestsMap, {
        appliedSearch,
        onlySubscribed,
        selectedTags,
        sortBy,
        subscriptions,
      }),
    [dbBattles, contestsMap, appliedSearch, onlySubscribed, selectedTags, sortBy, subscriptions]
  );

  return (
    <div className="w-full min-h-dvh bg-bg text-ink flex flex-col selection:bg-accent/30">
      <AppHeader mainTab={mainTab} onTabChange={handleTabChange} />

      {voteToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 rounded-xl border border-accent/40 bg-surface-2 px-4 py-2.5 text-xs font-medium text-ink shadow-2xl"
        >
          <Check size={14} className="text-accent shrink-0" />
          <span>{voteToast}</span>
        </div>
      )}

      <div
        className={`w-full flex flex-col bg-bg relative transition-all duration-300 ${
          mainTab === 'contests'
            ? 'max-w-[1600px] mx-auto min-h-0 pb-10 md:pb-20 page-edge-pad'
            : 'w-full max-w-none mx-auto h-app pb-0 overflow-hidden'
        }`}
      >
        {mainTab === 'contests' && (
          <motion.main
            key="tab-contests"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="flex-1 pt-[var(--edge-pad)]"
          >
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
                <h3 className="font-display text-lg font-bold text-ink mb-1">No contests found</h3>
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
              <ContestFeedView
                groups={displayedFeedGroups}
                contestsMap={contestsMap}
                groupVotes={groupVotes}
                onVote={handleVoteInGroup}
                onResetFilters={handleResetFilters}
                activeGroupId={activeGroupId}
                onActiveGroupChange={setActiveGroupId}
                modalOpen={filtersOpen}
              />
            )}
          </motion.main>
        )}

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
              <BattleFeedView
                battles={displayedBattles}
                contestsMap={contestsMap}
                battleVotes={battleVotes}
                onVote={handleBattleVote}
                onResetFilters={handleResetFilters}
                modalOpen={filtersOpen}
                activeBattleId={activeBattleId}
                onActiveBattleChange={setActiveBattleId}
              />
            )}
          </motion.main>
        )}

        <FilterDrawer
          isOpen={filtersOpen}
          onClose={closeFilters}
          searchInputRef={searchInputRef}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onRunSearch={handleRunSearch}
          onSelectSuggestedContest={handleSelectSuggestedContest}
          contests={contests}
          filterableContests={filterableContests}
          subscriptions={subscriptions}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          onlySubscribed={onlySubscribed}
          onToggleSubscribed={() => setOnlySubscribed((prev) => !prev)}
          selectedContestId={selectedContestId}
          onSelectContestId={(id) => {
            setSelectedContestId(id);
            setActiveGroupId(null);
          }}
          onClearSelectedContest={clearSelectedContest}
          selectedTags={selectedTags}
          onToggleTag={(tag) =>
            setSelectedTags((prev) =>
              prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
            )
          }
          selectedTypes={selectedTypes}
          onToggleType={(id) =>
            setSelectedTypes((prev) =>
              prev.includes(id)
                ? prev.length > 1
                  ? prev.filter((t) => t !== id)
                  : prev
                : [...prev, id]
            )
          }
          selectedStatuses={selectedStatuses}
          onToggleStatus={(id) =>
            setSelectedStatuses((prev) =>
              prev.includes(id)
                ? prev.length > 1
                  ? prev.filter((s) => s !== id)
                  : prev
                : [...prev, id]
            )
          }
          onReset={handleResetFilters}
          onApply={handleApplyFilters}
        />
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
