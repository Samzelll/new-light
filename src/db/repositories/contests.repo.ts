import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../index';
import {
  categories,
  contestSubscriptions,
  contests,
  participants,
  votes,
} from '../schema';
import {
  canViewHiddenAnalyticsTags,
  type UserRole,
} from '@/constants/permissions';
import type {
  AnalyticsDomain,
  ContestAnalyticsMeta,
  ContestPurpose,
} from '@/types/analytics';
import type { ContestStatus, ContestType } from '@/constants/contestTypes';
import { wrapDbError } from './helpers';

export async function listCategoriesDb() {
  try {
    const rows = await db.select().from(categories).orderBy(categories.sortOrder);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      icon_url: r.iconUrl,
      sort_order: r.sortOrder,
    }));
  } catch (error) {
    wrapDbError('listCategoriesDb', error);
  }
}

const gPhase = globalThis as unknown as { __opinionNetLastPhaseSync?: number };
const PHASE_SYNC_INTERVAL_MS = 60_000;

/**
 * Lazy automatic phase transition synced at most once every 60s without an external cron.
 * - registration -> active once registration_end <= NOW()
 * - active -> completed once voting_end <= NOW() (excluding eternal contests)
 */
export async function syncContestPhasesDb(force = false): Promise<void> {
  const nowMs = Date.now();
  if (!force && gPhase.__opinionNetLastPhaseSync && nowMs - gPhase.__opinionNetLastPhaseSync < PHASE_SYNC_INTERVAL_MS) {
    return;
  }
  gPhase.__opinionNetLastPhaseSync = nowMs;
  const now = new Date(nowMs);
  try {
    await Promise.all([
      db
        .update(contests)
        .set({ status: 'active', votingStart: now, updatedAt: now })
        .where(
          and(
            eq(contests.status, 'registration'),
            sql`${contests.registrationEnd} IS NOT NULL AND ${contests.registrationEnd} <= ${now}`
          )
        ),
      db
        .update(contests)
        .set({ status: 'completed', updatedAt: now })
        .where(
          and(
            eq(contests.status, 'active'),
            sql`${contests.type} <> 'eternal' AND ${contests.votingEnd} IS NOT NULL AND ${contests.votingEnd} <= ${now}`
          )
        ),
    ]);
  } catch (err) {
    console.warn('[DB:syncContestPhasesDb] non-fatal sync notice:', err);
  }
}

function mapContestRow(
  row: typeof contests.$inferSelect,
  catMap: Map<string, { name: string; slug: string; icon_url: string | null }>,
  includeHiddenAnalytics: boolean,
  counts?: { participantsCount?: number; votesCount?: number }
) {
  const cat = row.categoryId ? catMap.get(row.categoryId) || null : null;
  const base: Record<string, unknown> = {
    id: row.id,
    title: row.title,
    description: row.description,
    rules: row.rules,
    prize: row.prize ?? null,
    type: row.type,
    status: row.status,
    visibility: row.visibility,
    category_id: row.categoryId,
    cover_url: row.coverUrl,
    gallery_photos: Array.isArray(row.galleryPhotos) ? row.galleryPhotos : [],
    tags: Array.isArray(row.tags) ? row.tags : [],
    sponsors: Array.isArray(row.sponsors) ? row.sponsors : [],
    stages: Array.isArray(row.stagesMeta) ? row.stagesMeta : [],
    quickRules: Array.isArray(row.quickRules) ? row.quickRules : [],
    rulesSections: Array.isArray(row.rulesSections) ? row.rulesSections : [],
    max_participants: row.maxParticipants,
    participants_count: counts?.participantsCount ?? 0,
    votes_count: counts?.votesCount ?? 0,
    group_size: row.groupSize,
    swiss_enabled: row.swissEnabled,
    swiss_rounds_total: row.swissRoundsTotal,
    current_round: row.currentRound,
    purpose: row.purpose,
    analytics_enabled: row.analyticsEnabled,
    analytics_domain: row.analyticsDomain,
    signal_dimension: row.signalDimension,
    registration_start: row.registrationStart ? row.registrationStart.toISOString() : null,
    registration_end: row.registrationEnd ? row.registrationEnd.toISOString() : null,
    voting_start: row.votingStart ? row.votingStart.toISOString() : null,
    voting_end: row.votingEnd ? row.votingEnd.toISOString() : null,
    created_by: row.createdBy,
    is_featured: row.isFeatured,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    categories: cat,
  };

  if (includeHiddenAnalytics) {
    base.hidden_dev_tags = Array.isArray(row.hiddenDevTags) ? row.hiddenDevTags : [];
    base.side_a_trait = row.sideATrait;
    base.side_b_trait = row.sideBTrait;
  }

  return base;
}

export async function listContestsDb(params: {
  includePausedOrBlocked?: boolean;
  viewerRole?: UserRole | null;
  viewerUid?: string | null;
}) {
  try {
    await syncContestPhasesDb();

    const [catRows, contestRows, partCountRows, voteCountRows] = await Promise.all([
      db.select().from(categories),
      db.select().from(contests).orderBy(desc(contests.createdAt)),
      db
        .select({
          contestId: participants.contestId,
          count: sql<number>`count(*)::int`,
        })
        .from(participants)
        .where(eq(participants.status, 'approved'))
        .groupBy(participants.contestId),
      db
        .select({
          contestId: votes.contestId,
          count: sql<number>`count(*)::int`,
        })
        .from(votes)
        .groupBy(votes.contestId),
    ]);

    const catMap = new Map(
      catRows.map((c) => [c.id, { name: c.name, slug: c.slug, icon_url: c.iconUrl }])
    );
    const partCountMap = new Map(partCountRows.map((r) => [r.contestId, Number(r.count) || 0]));
    const voteCountMap = new Map(voteCountRows.map((r) => [r.contestId, Number(r.count) || 0]));

    const includeHidden = canViewHiddenAnalyticsTags(params.viewerRole);
    const isAdminOrDev = includeHidden;

    const visibleRows = contestRows.filter((c) => {
      if (isAdminOrDev && params.includePausedOrBlocked) return true;
      if (c.visibility === 'private') {
        return Boolean(params.viewerUid && c.createdBy === params.viewerUid);
      }
      if (!params.includePausedOrBlocked && (c.status === 'paused' || c.status === 'blocked' || c.status === 'draft')) {
        return false;
      }
      return true;
    });

    return visibleRows.map((row) =>
      mapContestRow(row, catMap, includeHidden, {
        participantsCount: partCountMap.get(row.id) ?? 0,
        votesCount: voteCountMap.get(row.id) ?? 0,
      })
    );
  } catch (error) {
    wrapDbError('listContestsDb', error);
  }
}

export async function getContestByIdDb(
  id: string,
  viewerRole?: UserRole | null
) {
  try {
    await syncContestPhasesDb();

    const rows = await db
      .select()
      .from(contests)
      .where(eq(contests.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) return null;

    const [cats, partCountRows, voteCountRows] = await Promise.all([
      row.categoryId
        ? db.select().from(categories).where(eq(categories.id, row.categoryId)).limit(1)
        : Promise.resolve([]),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(participants)
        .where(and(eq(participants.contestId, id), eq(participants.status, 'approved'))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(votes)
        .where(eq(votes.contestId, id)),
    ]);

    const catMap = new Map<string, { name: string; slug: string; icon_url: string | null }>();
    if (cats[0]) {
      catMap.set(cats[0].id, {
        name: cats[0].name,
        slug: cats[0].slug,
        icon_url: cats[0].iconUrl,
      });
    }

    return mapContestRow(row, catMap, canViewHiddenAnalyticsTags(viewerRole), {
      participantsCount: Number(partCountRows[0]?.count) || 0,
      votesCount: Number(voteCountRows[0]?.count) || 0,
    });
  } catch (error) {
    wrapDbError('getContestByIdDb', error);
  }
}

export async function createContestDb(params: {
  id?: string;
  title: string;
  description?: string | null;
  rules?: string | null;
  prize?: string | null;
  tags?: string[];
  type: ContestType;
  status?: ContestStatus;
  category_id?: string | null;
  cover_url?: string | null;
  max_participants?: number | null;
  group_size?: number;
  swiss_enabled?: boolean;
  swiss_rounds_total?: number;
  registration_start?: string | null;
  registration_end?: string | null;
  voting_start?: string | null;
  voting_end?: string | null;
  is_featured?: boolean;
  createdBy: string;
  analyticsMeta?: Partial<ContestAnalyticsMeta>;
  allowHiddenAnalytics: boolean;
}) {
  try {
    const now = new Date();
    const isBattle = params.type === 'battle';
    const contestId =
      params.id || `contest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const meta = params.allowHiddenAnalytics ? params.analyticsMeta : undefined;
    const cleanTags = Array.isArray(params.tags)
      ? params.tags
          .map((t) => String(t).trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 8)
      : [];

    const inserted = await db
      .insert(contests)
      .values({
        id: contestId,
        title: params.title.trim().slice(0, 160),
        description: params.description?.trim() || null,
        rules: params.rules?.trim() || null,
        prize: params.prize?.trim().slice(0, 160) || null,
        tags: cleanTags,
        type: params.type,
        status: params.status || (isBattle ? 'active' : 'registration'),
        visibility: 'public',
        categoryId: params.category_id || null,
        coverUrl: params.cover_url?.trim() || null,
        maxParticipants: isBattle ? 2 : params.max_participants ?? null,
        groupSize: isBattle ? 2 : Math.max(2, Math.min(50, params.group_size ?? 4)),
        swissEnabled: params.type === 'standard' ? Boolean(params.swiss_enabled ?? true) : false,
        swissRoundsTotal:
          params.type === 'standard'
            ? Math.max(1, Math.min(12, params.swiss_rounds_total ?? 3))
            : 1,
        currentRound: 0,
        purpose: (meta?.purpose || (isBattle ? 'community_battle' : 'editorial_contest')) as ContestPurpose,
        analyticsEnabled: Boolean(meta?.analytics_enabled),
        analyticsDomain: meta?.analytics_enabled ? meta.analytics_domain || null : null,
        signalDimension: meta?.analytics_enabled
          ? meta.signal_dimension?.trim().slice(0, 80) || null
          : null,
        hiddenDevTags: Array.isArray(meta?.hidden_dev_tags)
          ? meta.hidden_dev_tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 20)
          : [],
        sideATrait: meta?.side_a_trait?.trim().slice(0, 80) || null,
        sideBTrait: meta?.side_b_trait?.trim().slice(0, 80) || null,
        registrationStart: params.registration_start ? new Date(params.registration_start) : isBattle ? null : now,
        registrationEnd: params.registration_end ? new Date(params.registration_end) : null,
        votingStart: params.voting_start ? new Date(params.voting_start) : isBattle ? now : null,
        votingEnd: params.voting_end ? new Date(params.voting_end) : null,
        createdBy: params.createdBy,
        isFeatured: params.is_featured ?? true,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return mapContestRow(inserted[0], new Map(), params.allowHiddenAnalytics);
  } catch (error) {
    wrapDbError('createContestDb', error);
  }
}

export async function duplicateContestDb(
  sourceId: string,
  actorUid: string,
  allowHiddenAnalytics: boolean
) {
  try {
    const rows = await db.select().from(contests).where(eq(contests.id, sourceId)).limit(1);
    const src = rows[0];
    if (!src) return null;

    const now = new Date();
    const newId = `contest_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const copyTitle = `${src.title} (Copy)`.slice(0, 160);

    const inserted = await db
      .insert(contests)
      .values({
        id: newId,
        title: copyTitle,
        description: src.description,
        rules: src.rules,
        prize: src.prize,
        type: src.type,
        status: 'draft',
        visibility: 'private',
        categoryId: src.categoryId,
        coverUrl: src.coverUrl,
        galleryPhotos: src.galleryPhotos,
        tags: src.tags,
        sponsors: src.sponsors,
        stagesMeta: src.stagesMeta,
        quickRules: src.quickRules,
        rulesSections: src.rulesSections,
        maxParticipants: src.maxParticipants,
        groupSize: src.groupSize,
        swissEnabled: src.swissEnabled,
        swissRoundsTotal: src.swissRoundsTotal,
        currentRound: 0,
        purpose: src.purpose,
        analyticsEnabled: src.analyticsEnabled,
        analyticsDomain: src.analyticsDomain,
        signalDimension: src.signalDimension,
        hiddenDevTags: src.hiddenDevTags,
        sideATrait: src.sideATrait,
        sideBTrait: src.sideBTrait,
        registrationStart: now,
        registrationEnd: null,
        votingStart: null,
        votingEnd: null,
        createdBy: actorUid,
        isFeatured: false,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return mapContestRow(inserted[0], new Map(), allowHiddenAnalytics);
  } catch (error) {
    wrapDbError('duplicateContestDb', error);
  }
}

export async function updateContestDb(
  id: string,
  updates: Record<string, unknown>,
  allowHiddenAnalytics: boolean
) {
  try {
    const patch: Partial<typeof contests.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (typeof updates.title === 'string' && updates.title.trim()) {
      patch.title = updates.title.trim().slice(0, 160);
    }
    if (updates.description !== undefined) {
      patch.description = typeof updates.description === 'string' ? updates.description : null;
    }
    if (updates.rules !== undefined) {
      patch.rules = typeof updates.rules === 'string' ? updates.rules : null;
    }
    if (updates.prize !== undefined) {
      patch.prize = typeof updates.prize === 'string' ? updates.prize.trim().slice(0, 160) || null : null;
    }
    if (Array.isArray(updates.tags)) {
      patch.tags = updates.tags
        .map((t) => String(t).trim().slice(0, 32))
        .filter(Boolean)
        .slice(0, 8);
    }
    if (typeof updates.type === 'string' && ['battle', 'race', 'standard', 'eternal'].includes(updates.type)) {
      patch.type = updates.type as ContestType;
    }
    if (typeof updates.status === 'string') {
      patch.status = updates.status as ContestStatus;
    }
    if (updates.visibility === 'public' || updates.visibility === 'private') {
      patch.visibility = updates.visibility;
    }
    if (updates.category_id !== undefined) {
      patch.categoryId = typeof updates.category_id === 'string' ? updates.category_id : null;
    }
    if (updates.cover_url !== undefined) {
      patch.coverUrl = typeof updates.cover_url === 'string' ? updates.cover_url : null;
    }
    if (updates.max_participants === null || typeof updates.max_participants === 'number') {
      patch.maxParticipants = updates.max_participants;
    }
    if (typeof updates.group_size === 'number') {
      patch.groupSize = Math.max(2, Math.min(50, updates.group_size));
    }
    if (typeof updates.swiss_enabled === 'boolean') {
      patch.swissEnabled = updates.swiss_enabled;
    }
    if (typeof updates.swiss_rounds_total === 'number') {
      patch.swissRoundsTotal = Math.max(1, Math.min(12, updates.swiss_rounds_total));
    }
    if (typeof updates.current_round === 'number') {
      patch.currentRound = Math.max(0, Math.min(12, updates.current_round));
    }
    if (updates.registration_start === null || typeof updates.registration_start === 'string') {
      patch.registrationStart = updates.registration_start ? new Date(updates.registration_start) : null;
    }
    if (updates.registration_end === null || typeof updates.registration_end === 'string') {
      patch.registrationEnd = updates.registration_end ? new Date(updates.registration_end) : null;
    }
    if (updates.voting_start === null || typeof updates.voting_start === 'string') {
      patch.votingStart = updates.voting_start ? new Date(updates.voting_start) : null;
    }
    if (updates.voting_end === null || typeof updates.voting_end === 'string') {
      patch.votingEnd = updates.voting_end ? new Date(updates.voting_end) : null;
    }
    if (typeof updates.is_featured === 'boolean') {
      patch.isFeatured = updates.is_featured;
    }

    if (allowHiddenAnalytics) {
      if (typeof updates.purpose === 'string') {
        patch.purpose = updates.purpose as ContestPurpose;
      }
      if (typeof updates.analytics_enabled === 'boolean') {
        patch.analyticsEnabled = updates.analytics_enabled;
      }
      if (updates.analytics_domain !== undefined) {
        patch.analyticsDomain = (updates.analytics_domain as AnalyticsDomain | null) ?? null;
      }
      if (updates.signal_dimension !== undefined) {
        patch.signalDimension =
          typeof updates.signal_dimension === 'string'
            ? updates.signal_dimension.trim().slice(0, 80) || null
            : null;
      }
      if (Array.isArray(updates.hidden_dev_tags)) {
        patch.hiddenDevTags = updates.hidden_dev_tags
          .map((t) => String(t).trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 20);
      }
      if (updates.side_a_trait !== undefined) {
        patch.sideATrait =
          typeof updates.side_a_trait === 'string'
            ? updates.side_a_trait.trim().slice(0, 80) || null
            : null;
      }
      if (updates.side_b_trait !== undefined) {
        patch.sideBTrait =
          typeof updates.side_b_trait === 'string'
            ? updates.side_b_trait.trim().slice(0, 80) || null
            : null;
      }
    }

    const updated = await db
      .update(contests)
      .set(patch)
      .where(eq(contests.id, id))
      .returning();

    if (!updated[0]) return null;
    return mapContestRow(updated[0], new Map(), allowHiddenAnalytics);
  } catch (error) {
    wrapDbError('updateContestDb', error);
  }
}

export async function deleteContestDb(id: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(contests)
      .where(eq(contests.id, id))
      .returning({ id: contests.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteContestDb', error);
  }
}

// -----------------------------------------------------------------------------
// Subscriptions (Saved Contests)
// -----------------------------------------------------------------------------

export async function listUserSubscriptionsDb(uid: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ contestId: contestSubscriptions.contestId })
      .from(contestSubscriptions)
      .where(eq(contestSubscriptions.userUid, uid));
    return rows.map((r) => r.contestId);
  } catch (error) {
    wrapDbError('listUserSubscriptionsDb', error);
  }
}

export async function addUserSubscriptionDb(uid: string, contestId: string): Promise<void> {
  try {
    await db
      .insert(contestSubscriptions)
      .values({ userUid: uid, contestId, createdAt: new Date() })
      .onConflictDoNothing();
  } catch (error) {
    wrapDbError('addUserSubscriptionDb', error);
  }
}

export async function removeUserSubscriptionDb(uid: string, contestId: string): Promise<void> {
  try {
    await db
      .delete(contestSubscriptions)
      .where(
        and(
          eq(contestSubscriptions.userUid, uid),
          eq(contestSubscriptions.contestId, contestId)
        )
      );
  } catch (error) {
    wrapDbError('removeUserSubscriptionDb', error);
  }
}
