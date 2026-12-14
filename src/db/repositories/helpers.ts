import type { SubscriptionTier, UserRole } from '@/constants/permissions';
import type { users } from '../schema';

export function wrapDbError(context: string, error: unknown): never {
  console.error(`[DB:${context}]`, error);
  const wrapped = new Error(
    `Database operation failed (${context}). Please try again later.`
  ) as Error & { cause?: unknown };
  wrapped.cause = error;
  throw wrapped;
}

export interface DbProfileDto {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  role: UserRole;
  subscription_tier: SubscriptionTier;
  show_participations: boolean;
  created_at: string;
  updated_at: string;
}

export function mapUserRow(row: typeof users.$inferSelect): DbProfileDto {
  return {
    id: row.firebaseUid,
    username: row.username,
    display_name: row.displayName,
    avatar_url: row.avatarUrl,
    bio: row.bio,
    role: row.role,
    subscription_tier: row.subscriptionTier,
    show_participations: row.showParticipations,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

export function computeTrustLevel(score: number): 'new' | 'regular' | 'trusted' | 'senior' {
  if (score >= 15) return 'senior';
  if (score >= 8) return 'trusted';
  if (score >= 3) return 'regular';
  return 'new';
}
