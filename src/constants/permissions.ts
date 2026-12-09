// ============================================================
// PERMISSIONS — 7-Role RBAC + Orthogonal Subscription Tiers
// ============================================================

export type UserRole =
  | 'user'
  | 'expert'
  | 'partner'
  | 'business_partner'
  | 'moderator'
  | 'admin'
  | 'developer'
  | 'creator'; // legacy alias treated equivalently to 'partner'

export type SubscriptionTier = 'free' | 'plus' | 'pro';
export type SubscriptionStatus = 'active' | 'past_due' | 'canceled';

export const ALL_ASSIGNABLE_ROLES: Exclude<UserRole, 'creator'>[] = [
  'user',
  'expert',
  'partner',
  'business_partner',
  'moderator',
  'admin',
  'developer',
];

export const ALL_ROLES = ALL_ASSIGNABLE_ROLES;

export const ALL_SUBSCRIPTION_TIERS: SubscriptionTier[] = ['free', 'plus', 'pro'];

export const ROLE_META: Record<
  UserRole,
  { label: string; shortLabel: string; description: string; rank: number }
> = {
  developer: {
    label: 'Developer (Superadmin)',
    shortLabel: 'Developer',
    description:
      'Unrestricted platform control across all stages, hidden research tags, Swiss engine, roles, and audit logs.',
    rank: 100,
  },
  admin: {
    label: 'Administrator',
    shortLabel: 'Admin',
    description:
      'Full contest operations, moderation, Swiss rounds, analytics access, and role assignment up to Moderator.',
    rank: 80,
  },
  moderator: {
    label: 'Moderator',
    shortLabel: 'Moderator',
    description: 'Approves participant entries and reviews anti-fraud flags.',
    rank: 60,
  },
  business_partner: {
    label: 'Business Partner',
    shortLabel: 'Business Partner',
    description:
      'Access to anonymized demographic & preference analytics dashboards (k-anonymous cohorts only).',
    rank: 50,
  },
  partner: {
    label: 'Partner',
    shortLabel: 'Partner',
    description:
      'Brand or organizer able to create and manage branded contests and view own contest performance.',
    rank: 40,
  },
  creator: {
    label: 'Partner (Legacy Creator)',
    shortLabel: 'Partner',
    description: 'Legacy creator role mapped to Partner contest permissions.',
    rank: 40,
  },
  expert: {
    label: 'Verified Expert',
    shortLabel: 'Expert',
    description:
      'Verified domain specialist with expert analytics signals and category insights.',
    rank: 30,
  },
  user: {
    label: 'Member',
    shortLabel: 'Member',
    description: 'Standard voter and contest entrant building Trust Factor.',
    rank: 10,
  },
};

export const SUBSCRIPTION_META: Record<
  SubscriptionTier,
  { label: string; summary: string }
> = {
  free: {
    label: 'Free',
    summary: 'Standard voting, contest entries, and Trust Factor progression.',
  },
  plus: {
    label: 'Plus',
    summary: 'Extended personal insights, priority entry slots, and saved collections.',
  },
  pro: {
    label: 'Pro',
    summary: 'Full personal taste analytics, early arena access, and enhanced creator portfolio.',
  },
};

// Role capability groups
export const DEVELOPER_ROLES: UserRole[] = ['developer'];
export const ADMIN_ROLES: UserRole[] = ['admin', 'developer'];
export const CONTEST_CREATOR_ROLES: UserRole[] = [
  'developer',
  'admin',
  'moderator',
  'partner',
  'creator',
];
export const CONTEST_MODERATOR_ROLES: UserRole[] = ['developer', 'admin', 'moderator'];
export const ANALYTICS_PORTAL_ROLES: UserRole[] = [
  'developer',
  'admin',
  'business_partner',
  'partner',
  'expert',
];
export const DASHBOARD_ACCESS_ROLES: UserRole[] = [
  'developer',
  'admin',
  'moderator',
  'business_partner',
  'partner',
  'creator',
];

// ── Permission checks (always use helpers, never raw role comparisons) ──

export function isDeveloper(role: UserRole | string | undefined | null): boolean {
  return role === 'developer';
}

export function isAdmin(role: UserRole | string | undefined | null): boolean {
  if (!role) return false;
  return ADMIN_ROLES.includes(role as UserRole);
}

export function isPlatformAdmin(role: UserRole | string | undefined | null): boolean {
  if (!role) return false;
  return ADMIN_ROLES.includes(role as UserRole);
}

export function isPartner(role: UserRole | string | undefined | null): boolean {
  return role === 'partner' || role === 'creator';
}

export function isBusinessPartner(role: UserRole | string | undefined | null): boolean {
  return role === 'business_partner';
}

export function isExpert(role: UserRole | string | undefined | null): boolean {
  return role === 'expert';
}

export function isCreator(role: UserRole | string | undefined | null): boolean {
  return isPartner(role);
}

export function canCreateContest(role: UserRole | string | undefined | null): boolean {
  if (!role) return false;
  return CONTEST_CREATOR_ROLES.includes(role as UserRole);
}

export function canModerateContests(role: UserRole | string | undefined | null): boolean {
  if (!role) return false;
  return CONTEST_MODERATOR_ROLES.includes(role as UserRole);
}

export function canAccessAdminDashboard(role: UserRole | string | undefined | null): boolean {
  if (!role) return false;
  return DASHBOARD_ACCESS_ROLES.includes(role as UserRole);
}

export function canViewHiddenAnalyticsTags(
  role: UserRole | string | undefined | null
): boolean {
  return isPlatformAdmin(role);
}

export function canAccessAnalyticsPortal(
  role: UserRole | string | undefined | null
): boolean {
  if (!role) return false;
  return ANALYTICS_PORTAL_ROLES.includes(role as UserRole);
}

export function canRunSwissRounds(role: UserRole | string | undefined | null): boolean {
  return isPlatformAdmin(role);
}

export function canAssignRole(
  actorRole: UserRole | string | undefined | null,
  targetRole: UserRole
): boolean {
  if (!actorRole) return false;
  if (actorRole === 'developer') return true;
  if (actorRole === 'admin') {
    return targetRole !== 'developer' && targetRole !== 'admin';
  }
  return false;
}

/**
 * Developers & Platform Admins have unrestricted control over all contests at ANY stage.
 * Partners can manage only their own contests while not locked/blocked.
 */
export function canManageContest(
  role: UserRole | string | undefined | null,
  contestCreatedBy?: string | null,
  currentUserId?: string | null
): boolean {
  if (!role) return false;
  if (isPlatformAdmin(role)) return true;
  if (isPartner(role)) {
    if (!contestCreatedBy || !currentUserId) return true;
    return contestCreatedBy === currentUserId;
  }
  return false;
}

export function canPerformPlatformActions(role: UserRole | string | undefined | null): boolean {
  return isPlatformAdmin(role);
}

export function canVote(role: UserRole | string | undefined | null): boolean {
  return Boolean(role);
}

export function canSubmitApplication(role: UserRole | string | undefined | null): boolean {
  return Boolean(role);
}

export function getRoleDisplayLabel(role: UserRole | string | undefined | null): string {
  if (!role) return 'Member';
  return ROLE_META[role as UserRole]?.shortLabel || 'Member';
}
