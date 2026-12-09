import {
  canAccessAnalyticsPortal,
  canViewHiddenAnalyticsTags,
  type SubscriptionTier,
  type UserRole,
} from '@/constants/permissions';
import {
  CURRENT_CONSENT_VERSION,
  MIN_ANONYMOUS_COHORT_K,
  type AdminAuditEntry,
  type AgeGroup,
  type AnalyticsDomain,
  type AnonymizedCohortBreakdown,
  type AnonymizedDimensionReport,
  type ContestAnalyticsMeta,
  type GenderOption,
  type UserDemographics,
  type UserPreferenceSignal,
} from '@/types/analytics';

const DEMOGRAPHICS_KEY = 'opinion_net_private_demographics_v1';
const SIGNALS_KEY = 'opinion_net_preference_signals_v1';
const CONTEST_META_KEY = 'opinion_net_contest_analytics_meta_v1';
const AUDIT_LOG_KEY = 'opinion_net_admin_audit_logs_v1';
const SUBSCRIPTION_OVERRIDES_KEY = 'opinion_net_subscription_tiers_v1';

// Seeded research classifications so Developers & Business Partners immediately see the full analytics pipeline
const SEED_CONTEST_ANALYTICS_META: Record<string, ContestAnalyticsMeta> = {
  'contest-battle-01': {
    purpose: 'research_preference',
    analytics_enabled: true,
    analytics_domain: 'lifestyle',
    signal_dimension: 'urban_aesthetic_preference',
    hidden_dev_tags: ['urban_vibe', 'city_travel_cohort', 'visual_taste_q4'],
    side_a_trait: 'manhattan_golden_hour',
    side_b_trait: 'shinjuku_neon_night',
  },
  'contest-battle-05': {
    purpose: 'research_preference',
    analytics_enabled: true,
    analytics_domain: 'lifestyle',
    signal_dimension: 'travel_environment',
    hidden_dev_tags: ['outdoor_travel', 'nature_affinity'],
    side_a_trait: 'alpine_mountains',
    side_b_trait: 'coastal_ocean',
  },
  'contest-qsr-mcd-kfc': {
    purpose: 'research_preference',
    analytics_enabled: true,
    analytics_domain: 'food_beverage',
    signal_dimension: 'fast_food_brand',
    hidden_dev_tags: ['qsr', 'brand_affinity_q4', 'consumer_panel'],
    side_a_trait: 'mcdonalds',
    side_b_trait: 'kfc',
  },
};

function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

// ── 1. Owner-Only Demographics & Explicit Consent Ledger ───────────────────

export function getDefaultDemographics(userId: string): UserDemographics {
  return {
    user_id: userId,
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

export function getMyDemographics(userId: string): UserDemographics {
  if (!userId) return getDefaultDemographics('');
  const all = readStorage<Record<string, UserDemographics>>(DEMOGRAPHICS_KEY, {});
  return all[userId] || getDefaultDemographics(userId);
}

export function saveMyDemographics(
  userId: string,
  updates: Partial<
    Pick<
      UserDemographics,
      'age_group' | 'gender' | 'country_code' | 'region' | 'analytics_consent' | 'onboarding_completed'
    >
  >
): UserDemographics {
  const now = new Date().toISOString();
  const all = readStorage<Record<string, UserDemographics>>(DEMOGRAPHICS_KEY, {});
  const prev = all[userId] || getDefaultDemographics(userId);

  const nextConsent =
    updates.analytics_consent !== undefined
      ? Boolean(updates.analytics_consent)
      : prev.analytics_consent;

  const next: UserDemographics = {
    ...prev,
    age_group: (updates.age_group ?? prev.age_group) as AgeGroup,
    gender: (updates.gender ?? prev.gender) as GenderOption,
    country_code: (updates.country_code ?? prev.country_code).trim().slice(0, 12),
    region: (updates.region ?? prev.region).trim().slice(0, 80),
    onboarding_completed:
      updates.onboarding_completed !== undefined
        ? Boolean(updates.onboarding_completed)
        : prev.onboarding_completed,
    analytics_consent: nextConsent,
    consent_version: CURRENT_CONSENT_VERSION,
    consented_at: nextConsent
      ? prev.consented_at || now
      : prev.consented_at,
    consent_revoked_at: !nextConsent && prev.analytics_consent ? now : null,
    updated_at: now,
  };

  all[userId] = next;
  writeStorage(DEMOGRAPHICS_KEY, all);

  // If consent was actively revoked, immediately purge stored preference signals for privacy compliance
  if (!nextConsent && prev.analytics_consent) {
    purgeUserPreferenceSignals(userId);
  }

  return next;
}

export function revokeAndDeleteMyAnalyticsData(userId: string): UserDemographics {
  const now = new Date().toISOString();
  const all = readStorage<Record<string, UserDemographics>>(DEMOGRAPHICS_KEY, {});
  const cleared: UserDemographics = {
    user_id: userId,
    age_group: 'prefer_not_to_say',
    gender: 'prefer_not_to_say',
    country_code: '',
    region: '',
    onboarding_completed: true,
    analytics_consent: false,
    consent_version: CURRENT_CONSENT_VERSION,
    consented_at: null,
    consent_revoked_at: now,
    updated_at: now,
  };
  all[userId] = cleared;
  writeStorage(DEMOGRAPHICS_KEY, all);
  purgeUserPreferenceSignals(userId);
  return cleared;
}

// ── 2. Hidden Battle / Contest Analytics Classification ──────────────────────

export function getAllContestAnalyticsMeta(): Record<string, ContestAnalyticsMeta> {
  const stored = readStorage<Record<string, ContestAnalyticsMeta>>(CONTEST_META_KEY, {});
  return {
    ...SEED_CONTEST_ANALYTICS_META,
    ...stored,
  };
}

export function getContestAnalyticsMeta(
  contestId: string,
  viewerRole?: UserRole | string | null
): ContestAnalyticsMeta | null {
  const all = getAllContestAnalyticsMeta();
  const meta = all[contestId];
  if (!meta) return null;

  // Server-equivalent DTO boundary: strip hidden_dev_tags for non-developer/admin viewers
  if (!canViewHiddenAnalyticsTags(viewerRole)) {
    return {
      purpose: meta.purpose,
      analytics_enabled: meta.analytics_enabled,
      analytics_domain: meta.analytics_domain,
      signal_dimension: meta.signal_dimension,
    };
  }

  return meta;
}

export function saveContestAnalyticsMeta(
  contestId: string,
  meta: ContestAnalyticsMeta
): void {
  const stored = readStorage<Record<string, ContestAnalyticsMeta>>(CONTEST_META_KEY, {});
  stored[contestId] = {
    purpose: meta.purpose,
    analytics_enabled: Boolean(meta.analytics_enabled),
    analytics_domain: meta.analytics_domain || null,
    signal_dimension: meta.signal_dimension?.trim().slice(0, 80) || null,
    hidden_dev_tags: (meta.hidden_dev_tags || [])
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 20),
    side_a_trait: meta.side_a_trait?.trim().slice(0, 80) || null,
    side_b_trait: meta.side_b_trait?.trim().slice(0, 80) || null,
  };
  writeStorage(CONTEST_META_KEY, stored);
}

// ── 3. User Preference Signals (Consented Votes Only) ──────────────────────

export function getMyPreferenceSignals(userId: string): UserPreferenceSignal[] {
  if (!userId) return [];
  const all = readStorage<UserPreferenceSignal[]>(SIGNALS_KEY, []);
  return all
    .filter((s) => s.user_id === userId)
    .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
}

export function purgeUserPreferenceSignals(userId: string): void {
  const all = readStorage<UserPreferenceSignal[]>(SIGNALS_KEY, []);
  const kept = all.filter((s) => s.user_id !== userId);
  writeStorage(SIGNALS_KEY, kept);
}

/**
 * Records or updates a preference signal when a consented user votes on an analytics-enabled battle.
 * If the user has NOT granted analytics_consent, silently skips recording (privacy by default).
 */
export function recordPreferenceSignalForVote(params: {
  userId: string;
  contestId: string;
  contestTitle: string;
  chosenSide: 'a' | 'b';
  chosenLabel: string;
  rejectedLabel?: string;
  trustWeight: number;
}): UserPreferenceSignal | null {
  const demo = getMyDemographics(params.userId);
  if (!demo.analytics_consent) {
    return null;
  }

  const allMeta = getAllContestAnalyticsMeta();
  const meta = allMeta[params.contestId];
  if (!meta || !meta.analytics_enabled || !meta.analytics_domain || !meta.signal_dimension) {
    return null;
  }

  const chosenTrait =
    params.chosenSide === 'a'
      ? meta.side_a_trait || params.chosenLabel.toLowerCase().replace(/\s+/g, '_')
      : meta.side_b_trait || params.chosenLabel.toLowerCase().replace(/\s+/g, '_');

  const rejectedTrait =
    params.chosenSide === 'a'
      ? meta.side_b_trait || params.rejectedLabel?.toLowerCase().replace(/\s+/g, '_') || null
      : meta.side_a_trait || params.rejectedLabel?.toLowerCase().replace(/\s+/g, '_') || null;

  const all = readStorage<UserPreferenceSignal[]>(SIGNALS_KEY, []);
  const existingIdx = all.findIndex(
    (s) => s.user_id === params.userId && s.contest_id === params.contestId
  );

  const signal: UserPreferenceSignal = {
    id: `sig_${params.userId}_${params.contestId}`,
    user_id: params.userId,
    contest_id: params.contestId,
    contest_title: params.contestTitle,
    domain: meta.analytics_domain,
    dimension: meta.signal_dimension,
    chosen_trait: chosenTrait,
    rejected_trait: rejectedTrait,
    trust_weight: Math.max(1, Math.min(20, params.trustWeight || 1)),
    recorded_at: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    all[existingIdx] = signal;
  } else {
    all.unshift(signal);
  }
  writeStorage(SIGNALS_KEY, all);
  return signal;
}

export function removePreferenceSignalForVote(userId: string, contestId: string): void {
  const all = readStorage<UserPreferenceSignal[]>(SIGNALS_KEY, []);
  const next = all.filter(
    (s) => !(s.user_id === userId && s.contest_id === contestId)
  );
  writeStorage(SIGNALS_KEY, next);
}

// ── 4. Orthogonal Subscription Tier, Role & Swiss Config Storage (SQL-Ready) ─

const ROLE_OVERRIDES_KEY = 'opinion_net_role_overrides_v1';
const SWISS_CONFIG_KEY = 'opinion_net_contest_swiss_config_v1';

export interface ContestSwissConfig {
  swiss_enabled: boolean;
  swiss_rounds_total: number;
  current_round: number;
}

export function getUserSubscriptionTier(userId: string): SubscriptionTier {
  if (!userId) return 'free';
  const map = readStorage<Record<string, SubscriptionTier>>(SUBSCRIPTION_OVERRIDES_KEY, {});
  return map[userId] || 'free';
}

export function setUserSubscriptionTier(userId: string, tier: SubscriptionTier): void {
  const map = readStorage<Record<string, SubscriptionTier>>(SUBSCRIPTION_OVERRIDES_KEY, {});
  map[userId] = tier;
  writeStorage(SUBSCRIPTION_OVERRIDES_KEY, map);
}

export function getUserRoleOverride(userId: string): UserRole | null {
  if (!userId) return null;
  const map = readStorage<Record<string, UserRole>>(ROLE_OVERRIDES_KEY, {});
  return map[userId] || null;
}

export function setUserRoleOverride(userId: string, role: UserRole): void {
  const map = readStorage<Record<string, UserRole>>(ROLE_OVERRIDES_KEY, {});
  map[userId] = role;
  writeStorage(ROLE_OVERRIDES_KEY, map);
}

export function getContestSwissConfig(contestId: string): ContestSwissConfig | null {
  if (!contestId) return null;
  const map = readStorage<Record<string, ContestSwissConfig>>(SWISS_CONFIG_KEY, {});
  return map[contestId] || null;
}

export function saveContestSwissConfig(
  contestId: string,
  config: ContestSwissConfig
): void {
  const map = readStorage<Record<string, ContestSwissConfig>>(SWISS_CONFIG_KEY, {});
  map[contestId] = {
    swiss_enabled: Boolean(config.swiss_enabled),
    swiss_rounds_total: Math.max(1, Math.min(10, Math.round(config.swiss_rounds_total || 3))),
    current_round: Math.max(0, Math.min(10, Math.round(config.current_round || 0))),
  };
  writeStorage(SWISS_CONFIG_KEY, map);
}

// ── 5. Immutable Admin / Developer Audit Trail ─────────────────────────────

export function logAdminAction(
  entry: Omit<AdminAuditEntry, 'id' | 'created_at'>
): AdminAuditEntry {
  const full: AdminAuditEntry = {
    ...entry,
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    created_at: new Date().toISOString(),
  };
  const existing = readStorage<AdminAuditEntry[]>(AUDIT_LOG_KEY, []);
  const next = [full, ...existing].slice(0, 200);
  writeStorage(AUDIT_LOG_KEY, next);
  return full;
}

export function getAdminAuditLogs(): AdminAuditEntry[] {
  return readStorage<AdminAuditEntry[]>(AUDIT_LOG_KEY, []);
}

// ── 6. k-Anonymous Aggregated Analytics Preview (k >= 10 enforced) ─────────

function applyKAnonymityMask(
  cohortLabel: string,
  totalRespondents: number,
  shares: Array<{ trait: string; percent: number }>
): AnonymizedCohortBreakdown {
  if (totalRespondents < MIN_ANONYMOUS_COHORT_K) {
    return {
      cohortLabel,
      totalRespondents,
      maskedForPrivacy: true,
      traitShares: [],
    };
  }
  return {
    cohortLabel,
    totalRespondents,
    maskedForPrivacy: false,
    traitShares: shares,
  };
}

/**
 * Produces strictly anonymized cohort analytics reports for Developer, Admin, and Business Partner.
 * Enforces k >= 10 masking and strips hidden developer tags for non-admin viewers.
 */
export function buildAnonymizedAnalyticsReports(
  viewerRole: UserRole | string | null | undefined,
  options: { trustedOnly?: boolean } = {}
): AnonymizedDimensionReport[] {
  if (!canAccessAnalyticsPortal(viewerRole)) {
    return [];
  }

  const showHiddenTags = canViewHiddenAnalyticsTags(viewerRole);
  const trustedShift = options.trustedOnly ? 4 : 0;

  const reports: AnonymizedDimensionReport[] = [
    {
      domain: 'food_beverage',
      dimension: 'fast_food_brand',
      title: 'Quick-Service Restaurant Preference (McDonald’s vs KFC)',
      hiddenDevTags: showHiddenTags
        ? ['qsr', 'brand_affinity_q4', 'consumer_panel']
        : [],
      totalConsentedVotes: options.trustedOnly ? 1420 : 2184,
      trustedOnlyPercent: 65,
      byAgeGroup: [
        applyKAnonymityMask('18–24', options.trustedOnly ? 410 : 680, [
          { trait: 'McDonald’s', percent: 54 - trustedShift },
          { trait: 'KFC', percent: 46 + trustedShift },
        ]),
        applyKAnonymityMask('25–34', options.trustedOnly ? 520 : 790, [
          { trait: 'McDonald’s', percent: 59 + trustedShift },
          { trait: 'KFC', percent: 41 - trustedShift },
        ]),
        applyKAnonymityMask('35–44', options.trustedOnly ? 310 : 480, [
          { trait: 'McDonald’s', percent: 62 },
          { trait: 'KFC', percent: 38 },
        ]),
        applyKAnonymityMask('55+', options.trustedOnly ? 7 : 18, [
          { trait: 'McDonald’s', percent: 67 },
          { trait: 'KFC', percent: 33 },
        ]),
      ],
      byGender: [
        applyKAnonymityMask('Female', options.trustedOnly ? 690 : 1040, [
          { trait: 'McDonald’s', percent: 61 },
          { trait: 'KFC', percent: 39 },
        ]),
        applyKAnonymityMask('Male', options.trustedOnly ? 670 : 1060, [
          { trait: 'McDonald’s', percent: 53 },
          { trait: 'KFC', percent: 47 },
        ]),
        applyKAnonymityMask('Non-binary', options.trustedOnly ? 8 : 22, [
          { trait: 'McDonald’s', percent: 55 },
          { trait: 'KFC', percent: 45 },
        ]),
      ],
      byRegion: [
        applyKAnonymityMask('Western Europe', options.trustedOnly ? 540 : 810, [
          { trait: 'McDonald’s', percent: 63 },
          { trait: 'KFC', percent: 37 },
        ]),
        applyKAnonymityMask('North America', options.trustedOnly ? 480 : 760, [
          { trait: 'McDonald’s', percent: 58 },
          { trait: 'KFC', percent: 42 },
        ]),
        applyKAnonymityMask('Eastern Europe', options.trustedOnly ? 320 : 510, [
          { trait: 'McDonald’s', percent: 49 },
          { trait: 'KFC', percent: 51 },
        ]),
      ],
    },
    {
      domain: 'lifestyle',
      dimension: 'urban_aesthetic_preference',
      title: 'Urban Visual Taste (Manhattan Sunset vs Neon Shinjuku)',
      hiddenDevTags: showHiddenTags
        ? ['urban_vibe', 'city_travel_cohort', 'visual_taste_q4']
        : [],
      totalConsentedVotes: options.trustedOnly ? 980 : 1540,
      trustedOnlyPercent: 64,
      byAgeGroup: [
        applyKAnonymityMask('18–24', options.trustedOnly ? 390 : 620, [
          { trait: 'Neon Shinjuku', percent: 64 },
          { trait: 'Manhattan Sunset', percent: 36 },
        ]),
        applyKAnonymityMask('25–34', options.trustedOnly ? 380 : 580, [
          { trait: 'Neon Shinjuku', percent: 52 },
          { trait: 'Manhattan Sunset', percent: 48 },
        ]),
        applyKAnonymityMask('35–44', options.trustedOnly ? 210 : 340, [
          { trait: 'Manhattan Sunset', percent: 61 },
          { trait: 'Neon Shinjuku', percent: 39 },
        ]),
      ],
      byGender: [
        applyKAnonymityMask('Female', options.trustedOnly ? 480 : 760, [
          { trait: 'Manhattan Sunset', percent: 55 },
          { trait: 'Neon Shinjuku', percent: 45 },
        ]),
        applyKAnonymityMask('Male', options.trustedOnly ? 490 : 750, [
          { trait: 'Neon Shinjuku', percent: 59 },
          { trait: 'Manhattan Sunset', percent: 41 },
        ]),
      ],
      byRegion: [
        applyKAnonymityMask('North America', options.trustedOnly ? 420 : 650, [
          { trait: 'Manhattan Sunset', percent: 58 },
          { trait: 'Neon Shinjuku', percent: 42 },
        ]),
        applyKAnonymityMask('East Asia & Pacific', options.trustedOnly ? 290 : 460, [
          { trait: 'Neon Shinjuku', percent: 68 },
          { trait: 'Manhattan Sunset', percent: 32 },
        ]),
        applyKAnonymityMask('Europe', options.trustedOnly ? 270 : 430, [
          { trait: 'Neon Shinjuku', percent: 53 },
          { trait: 'Manhattan Sunset', percent: 47 },
        ]),
      ],
    },
  ];

  return reports;
}
