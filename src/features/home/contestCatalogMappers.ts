import type { Contest } from '@/services/contestService';
import type { Group } from '@/services/types';
import type { BattleItem } from '@/types/battle';
import type { PinItem } from '@/features/pin-grid';
import { filterAndRankContests } from '@/lib/contestSearch';

export type SortMode = 'popular' | 'for_you' | 'ending_soon' | 'newest';

export const ALL_TAGS = ['Sports', 'Photography', 'Art', 'Design', 'Creative'];

export const CONTEST_TYPES = [
  { id: 'battle', label: 'Battles' },
  { id: 'race', label: 'Races' },
  { id: 'standard', label: 'Standard' },
  { id: 'eternal', label: 'Hall of Fame' },
];

export const CONTEST_STATUSES = [
  { id: 'registration', label: 'Registration' },
  { id: 'active', label: 'Voting' },
  { id: 'completed', label: 'Finished' },
];

export interface CatalogFilterCriteria {
  appliedSearch: string;
  onlySubscribed: boolean;
  selectedTypes: string[];
  selectedStatuses: string[];
  selectedTags: string[];
  sortBy: SortMode;
  subscriptions: string[];
}

export function filterAndSortContests(
  contests: Contest[],
  criteria: CatalogFilterCriteria
): Contest[] {
  let list = [...contests];
  const {
    appliedSearch,
    onlySubscribed,
    selectedTypes,
    selectedStatuses,
    selectedTags,
    sortBy,
    subscriptions,
  } = criteria;

  const q = appliedSearch.trim();
  if (q) {
    list = filterAndRankContests(list, q);
  }

  if (onlySubscribed && subscriptions.length > 0) {
    list = list.filter((c) => subscriptions.includes(c.id));
  }

  if (selectedTypes.length < 4) {
    list = list.filter((c) => selectedTypes.includes(c.type));
  }

  if (selectedStatuses.length < 3) {
    list = list.filter((c) => {
      const s = (c.status as string) === 'voting' ? 'active' : c.status;
      return selectedStatuses.includes(s);
    });
  }

  if (selectedTags.length > 0) {
    list = list.filter((c) => {
      const tagSet = (c.tags || []).map((t) => t.toLowerCase());
      const categoryName = (c.categories?.name || '').toLowerCase();
      const text = `${c.title} ${c.description || ''} ${categoryName}`.toLowerCase();
      return selectedTags.some((tag) => {
        const t = tag.toLowerCase();
        return tagSet.some((ct) => ct.includes(t)) || categoryName.includes(t) || text.includes(t);
      });
    });
  }

  if (sortBy === 'newest') {
    return list.sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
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
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }

  if (sortBy === 'ending_soon') {
    return list.sort((a, b) => {
      const isAVoting = (a.status as string) === 'active' || (a.status as string) === 'voting';
      const isBVoting = (b.status as string) === 'active' || (b.status as string) === 'voting';
      if (isAVoting && !isBVoting) return -1;
      if (!isAVoting && isBVoting) return 1;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }

  if (q && sortBy === 'popular') {
    return list;
  }

  return list.sort((a, b) => {
    if (a.is_featured && !b.is_featured) return -1;
    if (!a.is_featured && b.is_featured) return 1;
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });
}

function formatCountdown(iso?: string | null): string | null {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return null;
  const hours = Math.floor(diffMs / 3600000);
  if (hours < 24) return `${Math.max(1, hours)}h left`;
  return `${Math.ceil(hours / 24)}d left`;
}

export function mapContestsToPins(contests: Contest[], subscriptions: string[]): PinItem[] {
  const heightVariants = [760, 620, 800, 680, 720, 580];
  return contests.map((contest, index) => {
    const isSubscribed = subscriptions.includes(contest.id);
    const isVoting = (contest.status as string) === 'voting' || contest.status === 'active';
    const isNew =
      contest.created_at &&
      Date.now() - new Date(contest.created_at).getTime() < 1000 * 60 * 60 * 48;

    const estimatedHeight =
      (contest as any).cover_height || heightVariants[index % heightVariants.length];
    const estimatedWidth = (contest as any).cover_width || 600;

    const entriesCount = typeof contest.participants_count === 'number' ? contest.participants_count : 0;
    const votesCount = typeof contest.votes_count === 'number' ? contest.votes_count : 0;
    const metaParts: string[] = [];

    if (contest.status === 'registration') {
      if (contest.max_participants && contest.max_participants > 0) {
        metaParts.push(`${entriesCount}/${contest.max_participants} spots`);
      } else if (entriesCount > 0) {
        metaParts.push(`${entriesCount} entries`);
      } else {
        metaParts.push('Applications open');
      }
      const left = formatCountdown(contest.registration_end);
      if (left) metaParts.push(left);
    } else if (isVoting) {
      if (votesCount > 0) {
        metaParts.push(`${votesCount.toLocaleString()} ${votesCount === 1 ? 'vote' : 'votes'}`);
      } else if (entriesCount > 0) {
        metaParts.push(`${entriesCount} ${entriesCount === 1 ? 'entry' : 'entries'}`);
      } else {
        metaParts.push('Voting open');
      }
      const left = formatCountdown(contest.voting_end);
      if (left) metaParts.push(left);
    } else if (contest.status === 'completed') {
      metaParts.push('Results');
      if (votesCount > 0) {
        metaParts.push(`${votesCount.toLocaleString()} votes`);
      } else if (entriesCount > 0) {
        metaParts.push(`${entriesCount} entries`);
      }
    }

    return {
      id: contest.id,
      photo: contest.cover_url || '',
      title: contest.title,
      subtitle: contest.categories?.name || 'Photography',
      metaLine: metaParts.length > 0 ? metaParts.join(' · ') : undefined,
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
      isSubscribed,
      tag: isNew ? 'NEW' : undefined,
      href: `/contest/${contest.id}`,
      raw: contest,
    };
  });
}

export function filterFeedGroups(
  feedGroups: Group[],
  contestsMap: Record<string, Contest>,
  params: {
    selectedContestId: string | null;
    appliedSearch: string;
    onlySubscribed: boolean;
    selectedTags: string[];
    sortBy: SortMode;
    subscriptions: string[];
  }
): Group[] {
  const {
    selectedContestId,
    appliedSearch,
    onlySubscribed,
    selectedTags,
    sortBy,
    subscriptions,
  } = params;

  return feedGroups
    .filter((group) => {
      if (selectedContestId && group.contestId !== selectedContestId) {
        return false;
      }

      const parentContest = contestsMap[group.contestId];
      const searchTarget = `${group.contestTitle || ''} ${parentContest?.title || ''} ${
        parentContest?.description || ''
      } ${group.members?.map((m) => m.title).join(' ') || ''}`.toLowerCase();

      if (appliedSearch.trim() && !searchTarget.includes(appliedSearch.trim().toLowerCase())) {
        return false;
      }

      if (onlySubscribed && !subscriptions.includes(group.contestId)) {
        return false;
      }

      if (selectedTags.length > 0) {
        const contestTags = (parentContest?.tags || []).map((t) => t.toLowerCase());
        const categoryName = (parentContest?.categories?.name || '').toLowerCase();
        const matchesTag = selectedTags.some((tag) => {
          const t = tag.toLowerCase();
          return (
            contestTags.some((ct) => ct.includes(t)) ||
            categoryName.includes(t) ||
            searchTarget.includes(t)
          );
        });
        if (!matchesTag) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'popular') {
        const aPopular = contestsMap[a.contestId]?.is_featured ? 1 : 0;
        const bPopular = contestsMap[b.contestId]?.is_featured ? 1 : 0;
        return bPopular - aPopular;
      }
      return 0;
    });
}

export function filterBattles(
  battles: BattleItem[],
  contestsMap: Record<string, Contest>,
  params: {
    appliedSearch: string;
    onlySubscribed: boolean;
    selectedTags: string[];
    sortBy: SortMode;
    subscriptions: string[];
  }
): BattleItem[] {
  const { appliedSearch, onlySubscribed, selectedTags, sortBy, subscriptions } = params;

  return battles
    .filter((battle) => {
      const parentContest = battle.contestId ? contestsMap[battle.contestId] : null;
      const searchTarget = `${battle.title} ${battle.category} ${battle.red.name} ${
        battle.green.name
      } ${battle.red.author} ${battle.green.author} ${parentContest?.description || ''} ${
        battle.tags?.join(' ') || ''
      }`.toLowerCase();

      if (appliedSearch.trim() && !searchTarget.includes(appliedSearch.trim().toLowerCase())) {
        return false;
      }

      if (onlySubscribed && battle.contestId && !subscriptions.includes(battle.contestId)) {
        return false;
      }

      if (selectedTags.length > 0) {
        const battleTags = [...(battle.tags || []), ...(parentContest?.tags || [])].map((t) =>
          t.toLowerCase()
        );
        const matchesTag = selectedTags.some((tag) => {
          const t = tag.toLowerCase();
          return battleTags.some((bt) => bt.includes(t)) || searchTarget.includes(t);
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
}
