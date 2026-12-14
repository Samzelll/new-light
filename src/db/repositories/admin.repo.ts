import { desc, eq } from 'drizzle-orm';
import { db } from '../index';
import {
  adminAuditLogs,
  contests,
  fraudFlags,
  participants,
  userPreferenceSignals,
  userPrivateDemographics,
  userTrust,
  users,
} from '../schema';
import {
  canAccessAnalyticsPortal,
  canViewHiddenAnalyticsTags,
  type UserRole,
} from '@/constants/permissions';
import {
  MIN_ANONYMOUS_COHORT_K,
  type AnalyticsDomain,
  type AnonymizedCohortBreakdown,
  type AnonymizedDimensionReport,
} from '@/types/analytics';
import { wrapDbError } from './helpers';

// -----------------------------------------------------------------------------
// Admin Audit Logs & Fraud Flags
// -----------------------------------------------------------------------------

export async function recordAdminAuditLogDb(params: {
  actorUid: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}) {
  try {
    const inserted = await db
      .insert(adminAuditLogs)
      .values({
        actorUid: params.actorUid,
        actorRole: params.actorRole,
        action: params.action.slice(0, 100),
        targetType: params.targetType.slice(0, 48),
        targetId: params.targetId.slice(0, 128),
        details: params.details || {},
        createdAt: new Date(),
      })
      .returning();

    const row = inserted[0];
    return {
      id: row.id,
      actor_id: row.actorUid,
      actor_role: row.actorRole,
      action: row.action,
      target_type: row.targetType,
      target_id: row.targetId,
      details: row.details,
      created_at: row.createdAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('recordAdminAuditLogDb', error);
  }
}

export async function listAdminAuditLogsDb(limitCount = 100) {
  try {
    const rows = await db
      .select()
      .from(adminAuditLogs)
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(Math.min(200, Math.max(1, limitCount)));

    return rows.map((row) => ({
      id: row.id,
      actor_id: row.actorUid,
      actor_role: row.actorRole,
      action: row.action,
      target_type: row.targetType,
      target_id: row.targetId,
      details: row.details,
      created_at: row.createdAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listAdminAuditLogsDb', error);
  }
}

export async function listUnreviewedFraudFlagsDb() {
  try {
    const rows = await db
      .select({
        flag: fraudFlags,
        participant: participants,
        author: {
          username: users.username,
        },
      })
      .from(fraudFlags)
      .leftJoin(participants, eq(fraudFlags.participantId, participants.id))
      .leftJoin(users, eq(participants.userUid, users.firebaseUid))
      .where(eq(fraudFlags.reviewed, false))
      .orderBy(desc(fraudFlags.createdAt));

    return rows.map(({ flag, participant, author }) => ({
      id: flag.id,
      participant_id: flag.participantId,
      contest_id: flag.contestId,
      severity: flag.severity,
      flag_type: flag.flagType,
      reason: flag.reason,
      reviewed: flag.reviewed,
      admin_action: flag.adminAction,
      created_at: flag.createdAt.toISOString(),
      participants: participant
        ? {
            id: participant.id,
            profiles: { username: author?.username ?? null },
          }
        : undefined,
    }));
  } catch (error) {
    wrapDbError('listUnreviewedFraudFlagsDb', error);
  }
}

export async function resolveFraudFlagDb(
  flagId: string,
  action: 'dismissed' | 'disqualified',
  reviewedByUid: string
) {
  try {
    const updated = await db
      .update(fraudFlags)
      .set({
        reviewed: true,
        adminAction: action,
        reviewedBy: reviewedByUid,
      })
      .where(eq(fraudFlags.id, flagId))
      .returning();
    return updated[0] || null;
  } catch (error) {
    wrapDbError('resolveFraudFlagDb', error);
  }
}

// -----------------------------------------------------------------------------
// k-Anonymous Preference Reports (STRICT k >= 10 Privacy Boundary)
// -----------------------------------------------------------------------------

function formatCohortBreakdown(
  cohortLabel: string,
  traitTotals: Map<string, number>,
  respondentSet: Set<string>
): AnonymizedCohortBreakdown {
  const totalRespondents = respondentSet.size;
  if (totalRespondents < MIN_ANONYMOUS_COHORT_K) {
    return {
      cohortLabel,
      totalRespondents,
      maskedForPrivacy: true,
      traitShares: [],
    };
  }

  let grandWeight = 0;
  for (const w of traitTotals.values()) grandWeight += w;

  const traitShares = Array.from(traitTotals.entries())
    .map(([trait, w]) => ({
      trait,
      percent: grandWeight > 0 ? Math.round((w / grandWeight) * 100) : 0,
    }))
    .sort((a, b) => b.percent - a.percent);

  return {
    cohortLabel,
    totalRespondents,
    maskedForPrivacy: false,
    traitShares,
  };
}

export async function getAnonymizedPreferenceReportsDb(
  viewerRole: UserRole,
  options: { trustedOnly?: boolean } = {}
): Promise<AnonymizedDimensionReport[]> {
  if (!canAccessAnalyticsPortal(viewerRole)) {
    return [];
  }

  try {
    const rows = await db
      .select({
        signal: userPreferenceSignals,
        demo: userPrivateDemographics,
        trust: userTrust,
        contest: contests,
      })
      .from(userPreferenceSignals)
      .innerJoin(
        userPrivateDemographics,
        eq(userPrivateDemographics.userUid, userPreferenceSignals.userUid)
      )
      .leftJoin(userTrust, eq(userTrust.userUid, userPreferenceSignals.userUid))
      .innerJoin(contests, eq(contests.id, userPreferenceSignals.contestId))
      .where(eq(userPrivateDemographics.analyticsConsent, true));

    const showHiddenTags = canViewHiddenAnalyticsTags(viewerRole);

    const byDimension = new Map<
      string,
      {
        domain: AnalyticsDomain;
        dimension: string;
        title: string;
        hiddenDevTags: string[];
        totalUsers: Set<string>;
        trustedUsers: Set<string>;
        ageBuckets: Map<string, { weights: Map<string, number>; users: Set<string> }>;
        genderBuckets: Map<string, { weights: Map<string, number>; users: Set<string> }>;
        regionBuckets: Map<string, { weights: Map<string, number>; users: Set<string> }>;
      }
    >();

    for (const row of rows) {
      const trustLevel = row.trust?.level || 'new';
      const isTrusted = trustLevel === 'trusted' || trustLevel === 'senior';
      if (options.trustedOnly && !isTrusted) continue;

      const key = `${row.signal.domain}:${row.signal.dimension}`;
      let bucket = byDimension.get(key);
      if (!bucket) {
        bucket = {
          domain: row.signal.domain,
          dimension: row.signal.dimension,
          title: row.contest.title,
          hiddenDevTags: showHiddenTags && Array.isArray(row.contest.hiddenDevTags)
            ? row.contest.hiddenDevTags
            : [],
          totalUsers: new Set<string>(),
          trustedUsers: new Set<string>(),
          ageBuckets: new Map(),
          genderBuckets: new Map(),
          regionBuckets: new Map(),
        };
        byDimension.set(key, bucket);
      }

      bucket.totalUsers.add(row.signal.userUid);
      if (isTrusted) bucket.trustedUsers.add(row.signal.userUid);

      const w = Number(row.signal.trustWeight) || 1;
      const trait = row.signal.chosenTrait;

      const pushBucket = (
        map: Map<string, { weights: Map<string, number>; users: Set<string> }>,
        label: string
      ) => {
        let entry = map.get(label);
        if (!entry) {
          entry = { weights: new Map(), users: new Set() };
          map.set(label, entry);
        }
        entry.users.add(row.signal.userUid);
        entry.weights.set(trait, (entry.weights.get(trait) || 0) + w);
      };

      pushBucket(bucket.ageBuckets, row.demo.ageGroup || 'prefer_not_to_say');
      pushBucket(bucket.genderBuckets, row.demo.gender || 'prefer_not_to_say');
      pushBucket(bucket.regionBuckets, row.demo.countryCode || 'UNKNOWN');
    }

    return Array.from(byDimension.values()).map((b) => ({
      domain: b.domain,
      dimension: b.dimension,
      title: b.title,
      hiddenDevTags: b.hiddenDevTags,
      totalConsentedVotes: b.totalUsers.size,
      trustedOnlyPercent:
        b.totalUsers.size > 0
          ? Math.round((b.trustedUsers.size / b.totalUsers.size) * 100)
          : 0,
      byAgeGroup: Array.from(b.ageBuckets.entries()).map(([label, d]) =>
        formatCohortBreakdown(label, d.weights, d.users)
      ),
      byGender: Array.from(b.genderBuckets.entries()).map(([label, d]) =>
        formatCohortBreakdown(label, d.weights, d.users)
      ),
      byRegion: Array.from(b.regionBuckets.entries()).map(([label, d]) =>
        formatCohortBreakdown(label, d.weights, d.users)
      ),
    }));
  } catch (error) {
    wrapDbError('getAnonymizedPreferenceReportsDb', error);
  }
}

export async function listMyPreferenceSignalsDb(uid: string) {
  try {
    const rows = await db
      .select({
        signal: userPreferenceSignals,
        contestTitle: contests.title,
      })
      .from(userPreferenceSignals)
      .innerJoin(contests, eq(contests.id, userPreferenceSignals.contestId))
      .where(eq(userPreferenceSignals.userUid, uid))
      .orderBy(desc(userPreferenceSignals.recordedAt));

    return rows.map(({ signal, contestTitle }) => ({
      id: signal.id,
      user_id: signal.userUid,
      contest_id: signal.contestId,
      contest_title: contestTitle,
      domain: signal.domain,
      dimension: signal.dimension,
      chosen_trait: signal.chosenTrait,
      rejected_trait: signal.rejectedTrait,
      trust_weight: Number(signal.trustWeight),
      recorded_at: signal.recordedAt.toISOString(),
    }));
  } catch (error) {
    wrapDbError('listMyPreferenceSignalsDb', error);
  }
}
