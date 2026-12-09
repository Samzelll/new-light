-- =============================================================================
-- Opinion Net — Production PostgreSQL Schema (Google Cloud SQL / PostgreSQL 15+)
-- Version: 001
-- Architecture: Firebase Google Auth (UID) + Cloud SQL PostgreSQL
-- Privacy: Separate PII/Demographics table, explicit opt-in consent ledger,
--          k-anonymity SQL view (k >= 10), salted IP hashing only.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Enums
-- -----------------------------------------------------------------------------

CREATE TYPE user_role_enum AS ENUM (
  'user',
  'expert',
  'partner',
  'business_partner',
  'moderator',
  'admin',
  'developer'
);

CREATE TYPE subscription_tier_enum AS ENUM (
  'free',
  'plus',
  'pro'
);

CREATE TYPE trust_level_enum AS ENUM (
  'new',
  'regular',
  'trusted',
  'senior'
);

CREATE TYPE age_group_enum AS ENUM (
  '18-24',
  '25-34',
  '35-44',
  '45-54',
  '55+',
  'prefer_not_to_say'
);

CREATE TYPE gender_enum AS ENUM (
  'female',
  'male',
  'non_binary',
  'prefer_not_to_say'
);

CREATE TYPE contest_type_enum AS ENUM (
  'battle',
  'race',
  'standard',
  'eternal'
);

CREATE TYPE contest_status_enum AS ENUM (
  'draft',
  'registration',
  'active',
  'paused',
  'completed',
  'blocked'
);

CREATE TYPE contest_visibility_enum AS ENUM (
  'public',
  'private'
);

CREATE TYPE contest_purpose_enum AS ENUM (
  'community',
  'brand_campaign',
  'research_preference'
);

CREATE TYPE analytics_domain_enum AS ENUM (
  'food_beverage',
  'tech',
  'fashion',
  'lifestyle',
  'automotive',
  'entertainment',
  'sports'
);

CREATE TYPE participant_status_enum AS ENUM (
  'pending',
  'approved',
  'rejected',
  'eliminated'
);

-- -----------------------------------------------------------------------------
-- 2. Users (Public Profile + RBAC + Orthogonal Subscription Tier)
-- -----------------------------------------------------------------------------

CREATE TABLE users (
  firebase_uid         VARCHAR(128) PRIMARY KEY,
  email                VARCHAR(254) UNIQUE NOT NULL,
  username             VARCHAR(64)  UNIQUE NOT NULL,
  display_name         VARCHAR(100),
  avatar_url           TEXT,
  bio                  VARCHAR(500),
  role                 user_role_enum NOT NULL DEFAULT 'user',
  subscription_tier    subscription_tier_enum NOT NULL DEFAULT 'free',
  subscription_expires_at TIMESTAMPTZ,
  show_participations  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_subscription ON users(subscription_tier);

-- -----------------------------------------------------------------------------
-- 3. Private Demographics & Explicit Consent Ledger (Owner-Only, Never Public)
-- -----------------------------------------------------------------------------

CREATE TABLE user_private_demographics (
  user_uid             VARCHAR(128) PRIMARY KEY REFERENCES users(firebase_uid) ON DELETE CASCADE,
  age_group            age_group_enum NOT NULL DEFAULT 'prefer_not_to_say',
  gender               gender_enum NOT NULL DEFAULT 'prefer_not_to_say',
  country_code         VARCHAR(12),
  region               VARCHAR(80),
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  analytics_consent    BOOLEAN NOT NULL DEFAULT FALSE,
  consent_version      VARCHAR(24) NOT NULL DEFAULT 'v1.0',
  consented_at         TIMESTAMPTZ,
  consent_revoked_at   TIMESTAMPTZ,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_demo_consent ON user_private_demographics(analytics_consent) WHERE analytics_consent = TRUE;
CREATE INDEX idx_demo_cohorts ON user_private_demographics(age_group, gender, country_code);

-- -----------------------------------------------------------------------------
-- 4. Trust Factor & Anti-Fraud Telemetry (Server-Maintained, Score Hidden)
-- -----------------------------------------------------------------------------

CREATE TABLE user_trust (
  user_uid             VARCHAR(128) PRIMARY KEY REFERENCES users(firebase_uid) ON DELETE CASCADE,
  score                NUMERIC(6,2) NOT NULL DEFAULT 1.00 CHECK (score >= 0 AND score <= 20),
  level                trust_level_enum NOT NULL DEFAULT 'new',
  days_active          INTEGER NOT NULL DEFAULT 1,
  contests_voted       INTEGER NOT NULL DEFAULT 0,
  vote_diversity       NUMERIC(4,3) NOT NULL DEFAULT 0.000,
  last_updated         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_daily_log (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uid             VARCHAR(128) NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  log_date             DATE NOT NULL,
  votes_cast           INTEGER NOT NULL DEFAULT 1,
  UNIQUE (user_uid, log_date)
);

-- -----------------------------------------------------------------------------
-- 5. Categories & Contests (with Hidden Developer Analytics Classification)
-- -----------------------------------------------------------------------------

CREATE TABLE categories (
  id                   VARCHAR(64) PRIMARY KEY,
  name                 VARCHAR(100) NOT NULL,
  slug                 VARCHAR(64)  UNIQUE NOT NULL,
  icon_url             TEXT,
  sort_order           INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE contests (
  id                   VARCHAR(128) PRIMARY KEY,
  title                VARCHAR(160) NOT NULL,
  description          TEXT,
  rules                TEXT,
  type                 contest_type_enum NOT NULL,
  status               contest_status_enum NOT NULL DEFAULT 'registration',
  visibility           contest_visibility_enum NOT NULL DEFAULT 'public',
  category_id          VARCHAR(64) REFERENCES categories(id) ON DELETE SET NULL,
  cover_url            TEXT,
  max_participants     INTEGER,
  group_size           INTEGER NOT NULL DEFAULT 4 CHECK (group_size BETWEEN 2 AND 50),

  -- Swiss Tournament Config (ONLY used when type = 'standard')
  swiss_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
  swiss_rounds_total   INTEGER NOT NULL DEFAULT 3 CHECK (swiss_rounds_total BETWEEN 1 AND 12),
  current_round        INTEGER NOT NULL DEFAULT 0,

  -- Hidden Analytics Classification (NEVER serialize hidden_dev_tags to non-admin/dev DTOs)
  purpose              contest_purpose_enum NOT NULL DEFAULT 'community',
  analytics_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
  analytics_domain     analytics_domain_enum,
  signal_dimension     VARCHAR(80),
  hidden_dev_tags      JSONB NOT NULL DEFAULT '[]'::jsonb,
  side_a_trait         VARCHAR(80),
  side_b_trait         VARCHAR(80),

  registration_start   TIMESTAMPTZ,
  registration_end     TIMESTAMPTZ,
  voting_start         TIMESTAMPTZ,
  voting_end           TIMESTAMPTZ,
  created_by           VARCHAR(128) NOT NULL REFERENCES users(firebase_uid),
  is_featured          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_contests_public_list ON contests(visibility, status, created_at DESC);
CREATE INDEX idx_contests_analytics ON contests(analytics_enabled, analytics_domain, signal_dimension) WHERE analytics_enabled = TRUE;
CREATE INDEX idx_contests_hidden_tags_gin ON contests USING GIN (hidden_dev_tags);

-- -----------------------------------------------------------------------------
-- 6. Participants / Submissions
-- -----------------------------------------------------------------------------

CREATE TABLE participants (
  id                   VARCHAR(128) PRIMARY KEY,
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  user_uid             VARCHAR(128) NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  submission_data      JSONB NOT NULL DEFAULT '{}'::jsonb,
  status               participant_status_enum NOT NULL DEFAULT 'pending',
  admin_note           VARCHAR(500),
  submitted_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_participants_contest_status ON participants(contest_id, status);

-- -----------------------------------------------------------------------------
-- 7. Multi-Round Swiss Groups & Standings (Groups of 4)
-- -----------------------------------------------------------------------------

CREATE TABLE contest_stages (
  id                   VARCHAR(128) PRIMARY KEY,
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  stage_number         INTEGER NOT NULL,
  title                VARCHAR(160),
  status               VARCHAR(24) NOT NULL DEFAULT 'pending',
  starts_at            TIMESTAMPTZ,
  ends_at              TIMESTAMPTZ,
  UNIQUE (contest_id, stage_number)
);

CREATE TABLE contest_groups (
  id                   VARCHAR(128) PRIMARY KEY,
  stage_id             VARCHAR(128) NOT NULL REFERENCES contest_stages(id) ON DELETE CASCADE,
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  group_number         INTEGER NOT NULL,
  status               VARCHAR(24) NOT NULL DEFAULT 'pending',
  UNIQUE (stage_id, group_number)
);

CREATE TABLE group_members (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id             VARCHAR(128) NOT NULL REFERENCES contest_groups(id) ON DELETE CASCADE,
  stage_id             VARCHAR(128) NOT NULL REFERENCES contest_stages(id) ON DELETE CASCADE,
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  participant_id       VARCHAR(128) NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  vote_percentage      NUMERIC(5,2),
  rank_in_group        INTEGER,
  points_earned        NUMERIC(4,2),
  UNIQUE (group_id, participant_id)
);

CREATE TABLE swiss_standings (
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  participant_id       VARCHAR(128) NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  points               NUMERIC(6,2) NOT NULL DEFAULT 0.00,
  buchholz_score       NUMERIC(7,2) NOT NULL DEFAULT 0.00,
  avg_vote_share       NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  rounds_played        INTEGER NOT NULL DEFAULT 0,
  opponents_faced      JSONB NOT NULL DEFAULT '[]'::jsonb,
  eliminated           BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (contest_id, participant_id)
);

CREATE INDEX idx_swiss_ranking ON swiss_standings(contest_id, eliminated, points DESC, buchholz_score DESC, avg_vote_share DESC);

-- -----------------------------------------------------------------------------
-- 8. Votes & Eternal Votes (Salted IP Hash Only — Never Raw IP)
-- -----------------------------------------------------------------------------

CREATE TABLE votes (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  stage_id             VARCHAR(128) NOT NULL,
  group_id             VARCHAR(128) NOT NULL,
  voter_uid            VARCHAR(128) NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  participant_id       VARCHAR(128) NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  trust_weight         NUMERIC(5,2) NOT NULL DEFAULT 1.00,
  ip_hash              CHAR(64),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (voter_uid, group_id)
);

CREATE INDEX idx_votes_contest_group ON votes(contest_id, group_id);
CREATE INDEX idx_votes_participant ON votes(participant_id);
CREATE INDEX idx_votes_ip_window ON votes(contest_id, ip_hash, created_at);

CREATE TABLE eternal_votes (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  voter_uid            VARCHAR(128) NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  participant_id       VARCHAR(128) NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  trust_weight         NUMERIC(5,2) NOT NULL DEFAULT 1.00,
  voted_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (voter_uid, contest_id)
);

-- -----------------------------------------------------------------------------
-- 9. User Preference Signals (Consented Votes Only — Cascade Deleted on Revoke)
-- -----------------------------------------------------------------------------

CREATE TABLE user_preference_signals (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uid             VARCHAR(128) NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  domain               analytics_domain_enum NOT NULL,
  dimension            VARCHAR(80) NOT NULL,
  chosen_trait         VARCHAR(80) NOT NULL,
  rejected_trait       VARCHAR(80),
  trust_weight         NUMERIC(5,2) NOT NULL DEFAULT 1.00,
  recorded_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_uid, contest_id)
);

CREATE INDEX idx_signals_domain_dim ON user_preference_signals(domain, dimension, chosen_trait);

-- -----------------------------------------------------------------------------
-- 10. Subscriptions, Anti-Fraud Flags & Immutable Studio Audit Log
-- -----------------------------------------------------------------------------

CREATE TABLE contest_subscriptions (
  user_uid             VARCHAR(128) NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_uid, contest_id)
);

CREATE TABLE fraud_flags (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id       VARCHAR(128) NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  contest_id           VARCHAR(128) NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  severity             VARCHAR(24) NOT NULL DEFAULT 'medium',
  flag_type            VARCHAR(64) NOT NULL,
  reason               VARCHAR(500) NOT NULL,
  reviewed             BOOLEAN NOT NULL DEFAULT FALSE,
  admin_action         VARCHAR(64),
  reviewed_by          VARCHAR(128) REFERENCES users(firebase_uid),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_audit_logs (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_uid            VARCHAR(128) NOT NULL REFERENCES users(firebase_uid),
  actor_role           user_role_enum NOT NULL,
  action               VARCHAR(100) NOT NULL,
  target_type          VARCHAR(48) NOT NULL,
  target_id            VARCHAR(128) NOT NULL,
  details              JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_created ON admin_audit_logs(created_at DESC);

-- -----------------------------------------------------------------------------
-- 11. k-Anonymous Analytics SQL View (STRICT k >= 10 Enforcement)
--     Business Partners ONLY query this view (never raw user_preference_signals)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_anonymized_preference_cohorts AS
SELECT
  s.domain,
  s.dimension,
  d.age_group,
  d.gender,
  COALESCE(NULLIF(d.country_code, ''), 'UNKNOWN') AS country_code,
  s.chosen_trait,
  COUNT(DISTINCT s.user_uid) AS respondent_count,
  ROUND(SUM(s.trust_weight), 2) AS weighted_score
FROM user_preference_signals s
INNER JOIN user_private_demographics d
  ON d.user_uid = s.user_uid
WHERE d.analytics_consent = TRUE
GROUP BY
  s.domain,
  s.dimension,
  d.age_group,
  d.gender,
  COALESCE(NULLIF(d.country_code, ''), 'UNKNOWN'),
  s.chosen_trait
HAVING COUNT(DISTINCT s.user_uid) >= 10;

COMMIT;
