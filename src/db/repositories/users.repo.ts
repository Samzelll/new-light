import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../index';
import {
  contests,
  participants,
  userPreferenceSignals,
  userPrivateDemographics,
  userTrust,
  users,
  votes,
} from '../schema';
import type { SubscriptionTier, UserRole } from '@/constants/permissions';
import {
  CURRENT_CONSENT_VERSION,
  type AgeGroup,
  type GenderOption,
  type UserDemographics,
} from '@/types/analytics';
import {
  computeTrustLevel,
  mapUserRow,
  wrapDbError,
  type DbProfileDto,
} from './helpers';

export type { DbProfileDto };

// -----------------------------------------------------------------------------
// Profiles & Admin User Management
// -----------------------------------------------------------------------------

export async function getUserProfileById(uid: string): Promise<DbProfileDto | null> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, uid))
      .limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('getUserProfileById', error);
  }
}

export async function updateUserProfileDb(
  uid: string,
  updates: {
    username?: string;
    display_name?: string | null;
    bio?: string | null;
    show_participations?: boolean;
    avatar_url?: string | null;
  }
): Promise<DbProfileDto | null> {
  try {
    const patch: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (updates.username !== undefined && updates.username.trim().length > 0) {
      patch.username = updates.username.trim().slice(0, 64);
    }
    if (updates.display_name !== undefined) {
      patch.displayName = updates.display_name?.trim().slice(0, 100) ?? null;
    }
    if (updates.bio !== undefined) {
      patch.bio = updates.bio?.trim().slice(0, 500) ?? null;
    }
    if (updates.show_participations !== undefined) {
      patch.showParticipations = Boolean(updates.show_participations);
    }
    if (updates.avatar_url !== undefined) {
      patch.avatarUrl = updates.avatar_url ? updates.avatar_url.slice(0, 250000) : null;
    }

    const updated = await db
      .update(users)
      .set(patch)
      .where(eq(users.firebaseUid, uid))
      .returning();
    return updated[0] ? mapUserRow(updated[0]) : null;
  } catch (error) {
    wrapDbError('updateUserProfileDb', error);
  }
}

export async function listAllUsersForAdmin(): Promise<DbProfileDto[]> {
  try {
    const rows = await db
      .select()
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(200);
    return rows.map(mapUserRow);
  } catch (error) {
    wrapDbError('listAllUsersForAdmin', error);
  }
}

export async function updateUserRoleAndTierDb(
  targetUid: string,
  updates: { role?: UserRole; subscriptionTier?: SubscriptionTier }
): Promise<DbProfileDto | null> {
  try {
    const patch: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (updates.role) patch.role = updates.role;
    if (updates.subscriptionTier) patch.subscriptionTier = updates.subscriptionTier;

    const updated = await db
      .update(users)
      .set(patch)
      .where(eq(users.firebaseUid, targetUid))
      .returning();
    return updated[0] ? mapUserRow(updated[0]) : null;
  } catch (error) {
    wrapDbError('updateUserRoleAndTierDb', error);
  }
}

// -----------------------------------------------------------------------------
// Owner-Only Private Demographics & Consent Ledger
// -----------------------------------------------------------------------------

export async function getUserDemographicsDb(uid: string): Promise<UserDemographics> {
  try {
    const rows = await db
      .select()
      .from(userPrivateDemographics)
      .where(eq(userPrivateDemographics.userUid, uid))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return {
        user_id: uid,
        age_group: 'prefer_not_to_say',
        gender: 'prefer_not_to_say',
        country_code: '',
        region: '',
        onboarding_completed: false,
        analytics_consent: false,
        consent_version: CURRENT_CONSENT_VERSION,
        consented_at: null,
        consent_revoked_at: null,
        updated_at: new Date().toISOString(),
      };
    }

    return {
      user_id: row.userUid,
      age_group: row.ageGroup,
      gender: row.gender,
      country_code: row.countryCode,
      region: row.region,
      onboarding_completed: row.onboardingCompleted,
      analytics_consent: row.analyticsConsent,
      consent_version: row.consentVersion,
      consented_at: row.consentedAt ? row.consentedAt.toISOString() : null,
      consent_revoked_at: row.consentRevokedAt ? row.consentRevokedAt.toISOString() : null,
      updated_at: row.updatedAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('getUserDemographicsDb', error);
  }
}

export async function saveUserDemographicsDb(
  uid: string,
  updates: Partial<{
    age_group: AgeGroup;
    gender: GenderOption;
    country_code: string;
    region: string;
    onboarding_completed: boolean;
    analytics_consent: boolean;
  }>
): Promise<UserDemographics> {
  try {
    const prev = await getUserDemographicsDb(uid);
    const now = new Date();
    const nextConsent =
      updates.analytics_consent !== undefined
        ? Boolean(updates.analytics_consent)
        : prev.analytics_consent;

    const consentedAt = nextConsent
      ? prev.consented_at
        ? new Date(prev.consented_at)
        : now
      : prev.consented_at
      ? new Date(prev.consented_at)
      : null;

    const consentRevokedAt = !nextConsent && prev.analytics_consent ? now : null;

    const saved = await db
      .insert(userPrivateDemographics)
      .values({
        userUid: uid,
        ageGroup: updates.age_group ?? prev.age_group,
        gender: updates.gender ?? prev.gender,
        countryCode: (updates.country_code ?? prev.country_code).trim().slice(0, 12),
        region: (updates.region ?? prev.region).trim().slice(0, 80),
        onboardingCompleted:
          updates.onboarding_completed !== undefined
            ? Boolean(updates.onboarding_completed)
            : prev.onboarding_completed,
        analyticsConsent: nextConsent,
        consentVersion: CURRENT_CONSENT_VERSION,
        consentedAt,
        consentRevokedAt,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userPrivateDemographics.userUid,
        set: {
          ageGroup: updates.age_group ?? prev.age_group,
          gender: updates.gender ?? prev.gender,
          countryCode: (updates.country_code ?? prev.country_code).trim().slice(0, 12),
          region: (updates.region ?? prev.region).trim().slice(0, 80),
          onboardingCompleted:
            updates.onboarding_completed !== undefined
              ? Boolean(updates.onboarding_completed)
              : prev.onboarding_completed,
          analyticsConsent: nextConsent,
          consentVersion: CURRENT_CONSENT_VERSION,
          consentedAt,
          consentRevokedAt,
          updatedAt: now,
        },
      })
      .returning();

    if (!nextConsent && prev.analytics_consent) {
      await db
        .delete(userPreferenceSignals)
        .where(eq(userPreferenceSignals.userUid, uid));
    }

    const row = saved[0];
    return {
      user_id: row.userUid,
      age_group: row.ageGroup,
      gender: row.gender,
      country_code: row.countryCode,
      region: row.region,
      onboarding_completed: row.onboardingCompleted,
      analytics_consent: row.analyticsConsent,
      consent_version: row.consentVersion,
      consented_at: row.consentedAt ? row.consentedAt.toISOString() : null,
      consent_revoked_at: row.consentRevokedAt ? row.consentRevokedAt.toISOString() : null,
      updated_at: row.updatedAt.toISOString(),
    };
  } catch (error) {
    wrapDbError('saveUserDemographicsDb', error);
  }
}

export async function revokeAndDeleteDemographicsDb(uid: string): Promise<UserDemographics> {
  try {
    const now = new Date();
    await db.delete(userPreferenceSignals).where(eq(userPreferenceSignals.userUid, uid));
    const saved = await db
      .insert(userPrivateDemographics)
      .values({
        userUid: uid,
        ageGroup: 'prefer_not_to_say',
        gender: 'prefer_not_to_say',
        countryCode: '',
        region: '',
        onboardingCompleted: true,
        analyticsConsent: false,
        consentVersion: CURRENT_CONSENT_VERSION,
        consentedAt: null,
        consentRevokedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userPrivateDemographics.userUid,
        set: {
          ageGroup: 'prefer_not_to_say',
          gender: 'prefer_not_to_say',
          countryCode: '',
          region: '',
          onboardingCompleted: true,
          analyticsConsent: false,
          consentedAt: null,
          consentRevokedAt: now,
          updatedAt: now,
        },
      })
      .returning();

    const row = saved[0];
    return {
      user_id: row.userUid,
      age_group: row.ageGroup,
      gender: row.gender,
      country_code: row.countryCode,
      region: row.region,
      onboarding_completed: row.onboardingCompleted,
      analytics_consent: row.analyticsConsent,
      consent_version: row.consentVersion,
      consented_at: null,
      consent_revoked_at: now.toISOString(),
      updated_at: now.toISOString(),
    };
  } catch (error) {
    wrapDbError('revokeAndDeleteDemographicsDb', error);
  }
}

// -----------------------------------------------------------------------------
// Trust Factor & Adjustments
// -----------------------------------------------------------------------------

export async function getUserTrustDb(uid: string) {
  try {
    const rows = await db
      .select()
      .from(userTrust)
      .where(eq(userTrust.userUid, uid))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return {
        user_id: uid,
        score: 1.0,
        level: 'new' as const,
        days_active: 1,
        contests_voted: 0,
        vote_diversity: 0,
        last_updated: new Date().toISOString(),
      };
    }

    return {
      user_id: row.userUid,
      score: Number(row.score),
      level: row.level,
      days_active: row.daysActive,
      contests_voted: row.contestsVoted,
      vote_diversity: Number(row.voteDiversity),
      last_updated: row.lastUpdated.toISOString(),
    };
  } catch (error) {
    wrapDbError('getUserTrustDb', error);
  }
}

export async function adjustUserTrustDb(uid: string, delta: number) {
  try {
    const existing = await db
      .select()
      .from(userTrust)
      .where(eq(userTrust.userUid, uid))
      .limit(1);

    const prevScore = existing[0] ? Number(existing[0].score) : 1.0;
    const nextScore = Math.max(0.1, Math.min(25, Math.round((prevScore + delta) * 100) / 100));
    const nextLevel = computeTrustLevel(nextScore);
    const now = new Date();

    await db
      .insert(userTrust)
      .values({
        userUid: uid,
        score: nextScore.toFixed(2),
        level: nextLevel,
        daysActive: existing[0]?.daysActive ?? 1,
        contestsVoted: existing[0]?.contestsVoted ?? 0,
        voteDiversity: existing[0]?.voteDiversity ?? '0.000',
        lastUpdated: now,
      })
      .onConflictDoUpdate({
        target: userTrust.userUid,
        set: {
          score: nextScore.toFixed(2),
          level: nextLevel,
          lastUpdated: now,
        },
      });

    return { previousScore: prevScore, newScore: nextScore, level: nextLevel };
  } catch (error) {
    wrapDbError('adjustUserTrustDb', error);
  }
}

export async function ensureUsersExistForSeed(uids: string[]) {
  if (uids.length === 0) return [];
  return db.select().from(users).where(inArray(users.firebaseUid, uids));
}

// -----------------------------------------------------------------------------
// Public Creator Profile (Instagram-style Public View, Privacy-Safe)
// -----------------------------------------------------------------------------

export async function getUserByUsernameDb(username: string): Promise<DbProfileDto | null> {
  try {
    const clean = username.trim().replace(/^@/, '').toLowerCase();
    if (!clean) return null;
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = ${clean}`)
      .limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('getUserByUsernameDb', error);
  }
}

export async function getPublicProfileByUsernameDb(username: string) {
  try {
    const clean = username.trim().replace(/^@/, '').toLowerCase();
    if (!clean) return null;

    const userRows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = ${clean}`)
      .limit(1);

    const userRow = userRows[0];
    if (!userRow) return null;

    const [trustRows, partRows, voteCountRows] = await Promise.all([
      db
        .select()
        .from(userTrust)
        .where(eq(userTrust.userUid, userRow.firebaseUid))
        .limit(1),
      db
        .select({
          participant: participants,
          contest: {
            id: contests.id,
            title: contests.title,
            status: contests.status,
            type: contests.type,
            visibility: contests.visibility,
            coverUrl: contests.coverUrl,
          },
        })
        .from(participants)
        .innerJoin(contests, eq(participants.contestId, contests.id))
        .where(
          and(
            eq(participants.userUid, userRow.firebaseUid),
            eq(participants.status, 'approved'),
            eq(contests.visibility, 'public')
          )
        )
        .orderBy(desc(participants.submittedAt)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(votes)
        .where(eq(votes.voterUid, userRow.firebaseUid)),
    ]);

    const trust = trustRows[0];
    const winsCount = partRows.filter((r) =>
      Boolean(r.participant.adminNote?.toLowerCase().includes('winner'))
    ).length;

    const publicEntries = userRow.showParticipations
      ? partRows.map(({ participant, contest }) => {
          const data = (participant.submissionData || {}) as {
            name?: string;
            photos?: string[];
            description?: string;
          };
          const isWinner = Boolean(participant.adminNote?.toLowerCase().includes('winner'));
          return {
            id: participant.id,
            contest_id: contest.id,
            contest_title: contest.title,
            contest_status: contest.status,
            contest_type: contest.type,
            entry_title: data.name || contest.title,
            photo_url: data.photos?.[0] || contest.coverUrl || null,
            photos_count: Array.isArray(data.photos) ? data.photos.length : 0,
            is_winner: isWinner,
            badge_note: isWinner ? participant.adminNote : null,
            submitted_at: participant.submittedAt.toISOString(),
          };
        })
      : [];

    return {
      profile: {
        id: userRow.firebaseUid,
        username: userRow.username,
        display_name: userRow.displayName,
        avatar_url: userRow.avatarUrl,
        bio: userRow.bio,
        role: userRow.role,
        show_participations: userRow.showParticipations,
        created_at: userRow.createdAt.toISOString(),
      },
      trust: {
        score: trust ? Number(trust.score) : 1.0,
        level: trust?.level ?? ('new' as const),
      },
      stats: {
        entries_count: partRows.length,
        wins_count: winsCount,
        votes_count: Math.max(Number(voteCountRows[0]?.count) || 0, trust?.contestsVoted ?? 0),
      },
      entries: publicEntries,
    };
  } catch (error) {
    wrapDbError('getPublicProfileByUsernameDb', error);
  }
}
