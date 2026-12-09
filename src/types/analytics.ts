export type AgeGroup =
  | '13-17'
  | '18-24'
  | '25-34'
  | '35-44'
  | '45-54'
  | '55+'
  | 'prefer_not_to_say';

export type GenderOption = 'female' | 'male' | 'non_binary' | 'prefer_not_to_say';

export type ContestPurpose =
  | 'editorial_contest'
  | 'community_battle'
  | 'research_preference'
  | 'sponsored_brand';

export type AnalyticsDomain =
  | 'food_beverage'
  | 'tech_gadgets'
  | 'fashion_style'
  | 'sports_fitness'
  | 'lifestyle'
  | 'culture_media'
  | 'brands'
  | 'custom';

export interface ContestAnalyticsMeta {
  purpose: ContestPurpose;
  analytics_enabled: boolean;
  analytics_domain?: AnalyticsDomain | null;
  signal_dimension?: string | null;
  /** Strictly restricted to developer & admin — never expose to regular users */
  hidden_dev_tags?: string[];
  /** Hidden side-to-trait mapping for 1v1 preference battles (e.g. side A -> "mcdonalds") */
  side_a_trait?: string | null;
  side_b_trait?: string | null;
}

export interface UserDemographics {
  user_id: string;
  age_group: AgeGroup;
  gender: GenderOption;
  country_code: string; // ISO-2 or empty string
  region: string; // Approximate state / province / metro area
  onboarding_completed: boolean;
  analytics_consent: boolean;
  consent_version: string;
  consented_at: string | null;
  consent_revoked_at: string | null;
  updated_at: string;
}

export interface UserPreferenceSignal {
  id: string;
  user_id: string;
  contest_id: string;
  contest_title: string;
  domain: AnalyticsDomain;
  dimension: string;
  chosen_trait: string;
  rejected_trait?: string | null;
  trust_weight: number;
  recorded_at: string;
}

export interface AdminAuditEntry {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  target_type: 'contest' | 'user' | 'participant' | 'swiss_round' | 'fraud_flag' | 'analytics_meta';
  target_id: string;
  details?: Record<string, unknown>;
  created_at: string;
}

export interface AnonymizedCohortBreakdown {
  cohortLabel: string;
  totalRespondents: number;
  maskedForPrivacy: boolean;
  traitShares: Array<{
    trait: string;
    percent: number;
  }>;
}

export interface AnonymizedDimensionReport {
  domain: AnalyticsDomain;
  dimension: string;
  title: string;
  hiddenDevTags: string[];
  totalConsentedVotes: number;
  trustedOnlyPercent: number;
  byAgeGroup: AnonymizedCohortBreakdown[];
  byGender: AnonymizedCohortBreakdown[];
  byRegion: AnonymizedCohortBreakdown[];
}

export const AGE_GROUP_OPTIONS: Array<{ value: AgeGroup; label: string }> = [
  { value: '13-17', label: '13–17' },
  { value: '18-24', label: '18–24' },
  { value: '25-34', label: '25–34' },
  { value: '35-44', label: '35–44' },
  { value: '45-54', label: '45–54' },
  { value: '55+', label: '55+' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export const GENDER_OPTIONS: Array<{ value: GenderOption; label: string }> = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'non_binary', label: 'Non-binary' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export const COUNTRY_OPTIONS: Array<{ code: string; label: string }> = [
  { code: '', label: 'Prefer not to say' },
  { code: 'US', label: 'United States' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'DE', label: 'Germany' },
  { code: 'FR', label: 'France' },
  { code: 'ES', label: 'Spain' },
  { code: 'IT', label: 'Italy' },
  { code: 'PL', label: 'Poland' },
  { code: 'UA', label: 'Ukraine' },
  { code: 'KZ', label: 'Kazakhstan' },
  { code: 'CA', label: 'Canada' },
  { code: 'JP', label: 'Japan' },
  { code: 'KR', label: 'South Korea' },
  { code: 'AU', label: 'Australia' },
  { code: 'BR', label: 'Brazil' },
  { code: 'OTHER', label: 'Other region' },
];

export const ANALYTICS_DOMAIN_OPTIONS: Array<{
  value: AnalyticsDomain;
  label: string;
}> = [
  { value: 'food_beverage', label: 'Food & Beverage' },
  { value: 'tech_gadgets', label: 'Tech & Gadgets' },
  { value: 'fashion_style', label: 'Fashion & Style' },
  { value: 'sports_fitness', label: 'Sports & Fitness' },
  { value: 'lifestyle', label: 'Lifestyle & Travel' },
  { value: 'culture_media', label: 'Culture & Media' },
  { value: 'brands', label: 'Consumer Brands' },
  { value: 'custom', label: 'Custom Research' },
];

export const CONTEST_PURPOSE_OPTIONS: Array<{
  value: ContestPurpose;
  label: string;
  hint: string;
}> = [
  {
    value: 'editorial_contest',
    label: 'Editorial Contest',
    hint: 'Multi-round creative showcase (supports 4-player Swiss system).',
  },
  {
    value: 'community_battle',
    label: 'Community Battle',
    hint: 'Head-to-head visual duel without hidden research tagging.',
  },
  {
    value: 'research_preference',
    label: 'Preference Research Battle',
    hint: 'Records consented user preference signals (e.g. McDonald’s vs KFC).',
  },
  {
    value: 'sponsored_brand',
    label: 'Sponsored Brand Arena',
    hint: 'Partner-sponsored contest with anonymized brand lift insights.',
  },
];

export const ANALYTICS_DOMAIN_LABELS: Record<AnalyticsDomain, string> =
  ANALYTICS_DOMAIN_OPTIONS.reduce((acc, item) => {
    acc[item.value] = item.label;
    return acc;
  }, {} as Record<AnalyticsDomain, string>);

export const CONTEST_PURPOSE_LABELS: Record<ContestPurpose, string> =
  CONTEST_PURPOSE_OPTIONS.reduce((acc, item) => {
    acc[item.value] = item.label;
    return acc;
  }, {} as Record<ContestPurpose, string>);

export const CURRENT_CONSENT_VERSION = '2026-v1';
export const MIN_ANONYMOUS_COHORT_K = 10;
