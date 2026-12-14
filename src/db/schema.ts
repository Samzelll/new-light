import { relations } from 'drizzle-orm';
import {
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type { SubscriptionTier, UserRole } from '../constants/permissions';
import type {
  AgeGroup,
  AnalyticsDomain,
  ContestPurpose,
  GenderOption,
} from '../types/analytics';
import type { ContestStatus, ContestType } from '../constants/contestTypes';

// -----------------------------------------------------------------------------
// 1. Users (Public Profile + 7-Role RBAC + Orthogonal Subscription Tier)
//    Uses Firebase Auth UID directly as primary key across all relational tables.
// -----------------------------------------------------------------------------

export const users = pgTable(
  'users',
  {
    firebaseUid: varchar('firebase_uid', { length: 128 }).primaryKey(),
    email: varchar('email', { length: 254 }).notNull().unique(),
    username: varchar('username', { length: 64 }).notNull().unique(),
    displayName: varchar('display_name', { length: 100 }),
    avatarUrl: text('avatar_url'),
    bio: varchar('bio', { length: 500 }),
    role: varchar('role', { length: 32 }).$type<UserRole>().notNull().default('user'),
    subscriptionTier: varchar('subscription_tier', { length: 24 })
      .$type<SubscriptionTier>()
      .notNull()
      .default('free'),
    subscriptionExpiresAt: timestamp('subscription_expires_at', { withTimezone: true }),
    showParticipations: boolean('show_participations').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_users_role').on(table.role),
    index('idx_users_subscription').on(table.subscriptionTier),
  ]
);

// -----------------------------------------------------------------------------
// 2. Private Demographics & Explicit Consent Ledger (Owner-Only, Never Public)
// -----------------------------------------------------------------------------

export const userPrivateDemographics = pgTable(
  'user_private_demographics',
  {
    userUid: varchar('user_uid', { length: 128 })
      .primaryKey()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    ageGroup: varchar('age_group', { length: 32 })
      .$type<AgeGroup>()
      .notNull()
      .default('prefer_not_to_say'),
    gender: varchar('gender', { length: 32 })
      .$type<GenderOption>()
      .notNull()
      .default('prefer_not_to_say'),
    countryCode: varchar('country_code', { length: 12 }).notNull().default(''),
    region: varchar('region', { length: 80 }).notNull().default(''),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    analyticsConsent: boolean('analytics_consent').notNull().default(false),
    consentVersion: varchar('consent_version', { length: 24 }).notNull().default('2026-v1'),
    consentedAt: timestamp('consented_at', { withTimezone: true }),
    consentRevokedAt: timestamp('consent_revoked_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_demo_consent').on(table.analyticsConsent),
    index('idx_demo_cohorts').on(table.ageGroup, table.gender, table.countryCode),
  ]
);

// -----------------------------------------------------------------------------
// 3. Trust Factor & Anti-Fraud Telemetry (Server-Maintained)
// -----------------------------------------------------------------------------

export const userTrust = pgTable('user_trust', {
  userUid: varchar('user_uid', { length: 128 })
    .primaryKey()
    .references(() => users.firebaseUid, { onDelete: 'cascade' }),
  score: numeric('score', { precision: 6, scale: 2 }).notNull().default('1.00'),
  level: varchar('level', { length: 24 })
    .$type<'new' | 'regular' | 'trusted' | 'senior'>()
    .notNull()
    .default('new'),
  daysActive: integer('days_active').notNull().default(1),
  contestsVoted: integer('contests_voted').notNull().default(0),
  voteDiversity: numeric('vote_diversity', { precision: 4, scale: 3 }).notNull().default('0.000'),
  lastUpdated: timestamp('last_updated', { withTimezone: true }).notNull().defaultNow(),
});

export const userDailyLog = pgTable(
  'user_daily_log',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userUid: varchar('user_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    logDate: date('log_date').notNull(),
    votesCast: integer('votes_cast').notNull().default(1),
  },
  (table) => [uniqueIndex('uq_user_daily_log_date').on(table.userUid, table.logDate)]
);

// -----------------------------------------------------------------------------
// 4. Categories & Contests (with Hidden Developer Analytics Classification)
// -----------------------------------------------------------------------------

export const categories = pgTable('categories', {
  id: varchar('id', { length: 64 }).primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  iconUrl: text('icon_url'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const contests = pgTable(
  'contests',
  {
    id: varchar('id', { length: 128 }).primaryKey(),
    title: varchar('title', { length: 160 }).notNull(),
    description: text('description'),
    rules: text('rules'),
    prize: varchar('prize', { length: 160 }),
    type: varchar('type', { length: 24 }).$type<ContestType>().notNull().default('standard'),
    status: varchar('status', { length: 24 })
      .$type<ContestStatus>()
      .notNull()
      .default('registration'),
    visibility: varchar('visibility', { length: 16 })
      .$type<'public' | 'private'>()
      .notNull()
      .default('public'),
    categoryId: varchar('category_id', { length: 64 }).references(() => categories.id, {
      onDelete: 'set null',
    }),
    coverUrl: text('cover_url'),
    galleryPhotos: jsonb('gallery_photos').$type<string[]>().notNull().default([]),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    sponsors: jsonb('sponsors').$type<Record<string, unknown>[]>().notNull().default([]),
    stagesMeta: jsonb('stages_meta').$type<Record<string, unknown>[]>().notNull().default([]),
    quickRules: jsonb('quick_rules').$type<string[]>().notNull().default([]),
    rulesSections: jsonb('rules_sections')
      .$type<Array<{ title: string; body: string }>>()
      .notNull()
      .default([]),
    maxParticipants: integer('max_participants'),
    groupSize: integer('group_size').notNull().default(4),

    // Swiss System (ONLY used when type = 'standard', groups of 4)
    swissEnabled: boolean('swiss_enabled').notNull().default(false),
    swissRoundsTotal: integer('swiss_rounds_total').notNull().default(3),
    currentRound: integer('current_round').notNull().default(0),

    // Hidden Analytics Classification (stripped from non-admin/dev responses)
    purpose: varchar('purpose', { length: 32 })
      .$type<ContestPurpose>()
      .notNull()
      .default('community_battle'),
    analyticsEnabled: boolean('analytics_enabled').notNull().default(false),
    analyticsDomain: varchar('analytics_domain', { length: 32 }).$type<AnalyticsDomain | null>(),
    signalDimension: varchar('signal_dimension', { length: 80 }),
    hiddenDevTags: jsonb('hidden_dev_tags').$type<string[]>().notNull().default([]),
    sideATrait: varchar('side_a_trait', { length: 80 }),
    sideBTrait: varchar('side_b_trait', { length: 80 }),

    registrationStart: timestamp('registration_start', { withTimezone: true }),
    registrationEnd: timestamp('registration_end', { withTimezone: true }),
    votingStart: timestamp('voting_start', { withTimezone: true }),
    votingEnd: timestamp('voting_end', { withTimezone: true }),
    createdBy: varchar('created_by', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid),
    isFeatured: boolean('is_featured').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_contests_public_list').on(table.visibility, table.status, table.createdAt),
    index('idx_contests_analytics').on(
      table.analyticsEnabled,
      table.analyticsDomain,
      table.signalDimension
    ),
  ]
);

// -----------------------------------------------------------------------------
// 5. Participants / Submissions
// -----------------------------------------------------------------------------

export const participants = pgTable(
  'participants',
  {
    id: varchar('id', { length: 128 }).primaryKey(),
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    userUid: varchar('user_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    submissionData: jsonb('submission_data')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    status: varchar('status', { length: 24 })
      .$type<'pending' | 'approved' | 'rejected' | 'eliminated' | 'waitlisted'>()
      .notNull()
      .default('approved'),
    adminNote: varchar('admin_note', { length: 500 }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_participants_contest_status').on(table.contestId, table.status),
    index('idx_participants_user').on(table.userUid),
  ]
);

// -----------------------------------------------------------------------------
// 6. Multi-Round Swiss Groups & Standings (Groups of 4)
// -----------------------------------------------------------------------------

export const contestStages = pgTable(
  'contest_stages',
  {
    id: varchar('id', { length: 128 }).primaryKey(),
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    stageNumber: integer('stage_number').notNull(),
    title: varchar('title', { length: 160 }),
    status: varchar('status', { length: 24 })
      .$type<'pending' | 'active' | 'completed'>()
      .notNull()
      .default('pending'),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('uq_contest_stage_num').on(table.contestId, table.stageNumber)]
);

export const contestGroups = pgTable(
  'contest_groups',
  {
    id: varchar('id', { length: 128 }).primaryKey(),
    stageId: varchar('stage_id', { length: 128 })
      .notNull()
      .references(() => contestStages.id, { onDelete: 'cascade' }),
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    groupNumber: integer('group_number').notNull(),
    status: varchar('status', { length: 24 })
      .$type<'pending' | 'active' | 'completed'>()
      .notNull()
      .default('pending'),
  },
  (table) => [uniqueIndex('uq_stage_group_num').on(table.stageId, table.groupNumber)]
);

export const groupMembers = pgTable(
  'group_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    groupId: varchar('group_id', { length: 128 })
      .notNull()
      .references(() => contestGroups.id, { onDelete: 'cascade' }),
    stageId: varchar('stage_id', { length: 128 })
      .notNull()
      .references(() => contestStages.id, { onDelete: 'cascade' }),
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    participantId: varchar('participant_id', { length: 128 })
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    votePercentage: numeric('vote_percentage', { precision: 5, scale: 2 }),
    rankInGroup: integer('rank_in_group'),
    pointsEarned: numeric('points_earned', { precision: 4, scale: 2 }),
  },
  (table) => [uniqueIndex('uq_group_member_participant').on(table.groupId, table.participantId)]
);

export const swissStandings = pgTable(
  'swiss_standings',
  {
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    participantId: varchar('participant_id', { length: 128 })
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    points: numeric('points', { precision: 6, scale: 2 }).notNull().default('0.00'),
    buchholzScore: numeric('buchholz_score', { precision: 7, scale: 2 }).notNull().default('0.00'),
    avgVoteShare: numeric('avg_vote_share', { precision: 5, scale: 2 }).notNull().default('0.00'),
    roundsPlayed: integer('rounds_played').notNull().default(0),
    opponentsFaced: jsonb('opponents_faced').$type<string[]>().notNull().default([]),
    eliminated: boolean('eliminated').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.contestId, table.participantId] }),
    index('idx_swiss_ranking').on(
      table.contestId,
      table.eliminated,
      table.points,
      table.buchholzScore
    ),
  ]
);

// -----------------------------------------------------------------------------
// 7. Votes & Eternal Votes (Salted IP Hash Only — Never Raw IP)
// -----------------------------------------------------------------------------

export const votes = pgTable(
  'votes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    stageId: varchar('stage_id', { length: 128 }).notNull(),
    groupId: varchar('group_id', { length: 128 }).notNull(),
    voterUid: varchar('voter_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    participantId: varchar('participant_id', { length: 128 })
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    trustWeight: numeric('trust_weight', { precision: 5, scale: 2 }).notNull().default('1.00'),
    ipHash: char('ip_hash', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_voter_group_vote').on(table.voterUid, table.groupId),
    index('idx_votes_contest_group').on(table.contestId, table.groupId),
    index('idx_votes_participant').on(table.participantId),
  ]
);

export const eternalVotes = pgTable(
  'eternal_votes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    voterUid: varchar('voter_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    participantId: varchar('participant_id', { length: 128 })
      .notNull()
      .references(() => participants.id, { onDelete: 'cascade' }),
    trustWeight: numeric('trust_weight', { precision: 5, scale: 2 }).notNull().default('1.00'),
    votedAt: timestamp('voted_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('uq_eternal_voter_contest').on(table.voterUid, table.contestId)]
);

// -----------------------------------------------------------------------------
// 8. User Preference Signals (Consented Votes Only — Purged on Revoke)
// -----------------------------------------------------------------------------

export const userPreferenceSignals = pgTable(
  'user_preference_signals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userUid: varchar('user_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    domain: varchar('domain', { length: 32 }).$type<AnalyticsDomain>().notNull(),
    dimension: varchar('dimension', { length: 80 }).notNull(),
    chosenTrait: varchar('chosen_trait', { length: 80 }).notNull(),
    rejectedTrait: varchar('rejected_trait', { length: 80 }),
    trustWeight: numeric('trust_weight', { precision: 5, scale: 2 }).notNull().default('1.00'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_signal_user_contest').on(table.userUid, table.contestId),
    index('idx_signals_domain_dim').on(table.domain, table.dimension, table.chosenTrait),
  ]
);

// -----------------------------------------------------------------------------
// 9. Saved Contests, Anti-Fraud Flags & Immutable Studio Audit Log
// -----------------------------------------------------------------------------

export const contestSubscriptions = pgTable(
  'contest_subscriptions',
  {
    userUid: varchar('user_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    contestId: varchar('contest_id', { length: 128 })
      .notNull()
      .references(() => contests.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userUid, table.contestId] })]
);

export const fraudFlags = pgTable('fraud_flags', {
  id: uuid('id').defaultRandom().primaryKey(),
  participantId: varchar('participant_id', { length: 128 })
    .notNull()
    .references(() => participants.id, { onDelete: 'cascade' }),
  contestId: varchar('contest_id', { length: 128 })
    .notNull()
    .references(() => contests.id, { onDelete: 'cascade' }),
  severity: varchar('severity', { length: 24 }).notNull().default('medium'),
  flagType: varchar('flag_type', { length: 64 }).notNull(),
  reason: varchar('reason', { length: 500 }).notNull(),
  reviewed: boolean('reviewed').notNull().default(false),
  adminAction: varchar('admin_action', { length: 64 }),
  reviewedBy: varchar('reviewed_by', { length: 128 }).references(() => users.firebaseUid),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const adminAuditLogs = pgTable(
  'admin_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorUid: varchar('actor_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid),
    actorRole: varchar('actor_role', { length: 32 }).$type<UserRole>().notNull(),
    action: varchar('action', { length: 100 }).notNull(),
    targetType: varchar('target_type', { length: 48 }).notNull(),
    targetId: varchar('target_id', { length: 128 }).notNull(),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_audit_created').on(table.createdAt)]
);

// -----------------------------------------------------------------------------
// 9b. Media Assets (Dedicated Cached WebP Storage — Kept Out of List JSON)
// -----------------------------------------------------------------------------

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: varchar('id', { length: 64 }).primaryKey(),
    ownerUid: varchar('owner_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    mimeType: varchar('mime_type', { length: 32 }).notNull().default('image/webp'),
    byteSize: integer('byte_size').notNull(),
    width: integer('width').notNull().default(0),
    height: integer('height').notNull().default(0),
    dataBase64: text('data_base64').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_media_owner_created').on(table.ownerUid, table.createdAt)]
);

// -----------------------------------------------------------------------------
// 9c. System Notifications (Moderation, Waitlist, Podium & Platform Notices)
// -----------------------------------------------------------------------------

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userUid: varchar('user_uid', { length: 128 })
      .notNull()
      .references(() => users.firebaseUid, { onDelete: 'cascade' }),
    type: varchar('type', { length: 40 }).notNull().default('system'),
    title: varchar('title', { length: 160 }).notNull(),
    body: text('body').notNull(),
    contestId: varchar('contest_id', { length: 128 }).references(() => contests.id, {
      onDelete: 'set null',
    }),
    participantId: varchar('participant_id', { length: 128 }).references(() => participants.id, {
      onDelete: 'set null',
    }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    isRead: boolean('is_read').notNull().default(false),
    createdBy: varchar('created_by', { length: 128 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_notifications_user_read_created').on(
      table.userUid,
      table.isRead,
      table.createdAt
    ),
    index('idx_notifications_created').on(table.createdAt),
  ]
);

// -----------------------------------------------------------------------------
// 10. Drizzle Relations
// -----------------------------------------------------------------------------

export const usersRelations = relations(users, ({ one, many }) => ({
  demographics: one(userPrivateDemographics, {
    fields: [users.firebaseUid],
    references: [userPrivateDemographics.userUid],
  }),
  trust: one(userTrust, {
    fields: [users.firebaseUid],
    references: [userTrust.userUid],
  }),
  contests: many(contests),
  participants: many(participants),
  votes: many(votes),
  preferenceSignals: many(userPreferenceSignals),
}));

export const contestsRelations = relations(contests, ({ one, many }) => ({
  category: one(categories, {
    fields: [contests.categoryId],
    references: [categories.id],
  }),
  creator: one(users, {
    fields: [contests.createdBy],
    references: [users.firebaseUid],
  }),
  participants: many(participants),
  votes: many(votes),
  stages: many(contestStages),
}));

export const participantsRelations = relations(participants, ({ one }) => ({
  contest: one(contests, {
    fields: [participants.contestId],
    references: [contests.id],
  }),
  user: one(users, {
    fields: [participants.userUid],
    references: [users.firebaseUid],
  }),
}));
