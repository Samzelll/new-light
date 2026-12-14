import { getActiveAuthUser, isBootstrapDeveloperEmail } from '@/lib/firebase';
import { apiFetch } from '@/lib/apiClient';
import type { SubscriptionTier, UserRole } from '@/constants/permissions';
import type { UserDemographics } from '@/types/analytics';
import {
  cacheServerDemographics,
  getUserRoleOverride,
  getUserSubscriptionTier,
  setUserRoleOverride,
} from './analyticsService';
import { resolveImageUrl } from './storageService';

export interface Profile {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  role: UserRole;
  subscription_tier?: SubscriptionTier;
  show_participations: boolean;
  created_at: string;
  updated_at?: string;
}

export interface UserTrust {
  user_id: string;
  score: number;
  level: 'new' | 'regular' | 'trusted' | 'senior';
  days_active: number;
  contests_voted: number;
  vote_diversity: number;
  last_updated: string;
}

function hydrateProfile(
  profile: Profile,
  emailForBootstrap?: string | null,
  fromServer = false
): Profile {
  const currentAuth = getActiveAuthUser();
  const resolvedEmail =
    emailForBootstrap ?? (currentAuth?.uid === profile.id ? currentAuth.email : null);

  let effectiveRole: UserRole = fromServer
    ? profile.role
    : getUserRoleOverride(profile.id) || profile.role;

  if (isBootstrapDeveloperEmail(resolvedEmail)) {
    effectiveRole = 'developer';
  }

  return {
    ...profile,
    role: effectiveRole,
    subscription_tier: profile.subscription_tier || getUserSubscriptionTier(profile.id),
    avatar_url: profile.avatar_url
      ? resolveImageUrl(profile.avatar_url, 'avatars')
      : null,
  };
}

export async function getProfile(
  userId: string
): Promise<{ data: Profile | null; error: string | null }> {
  if (!userId) return { data: null, error: 'User ID is required' };

  const res = await apiFetch<Profile | null>(
    `/api/profile?id=${encodeURIComponent(userId)}`
  );
  if (!res.error && res.data) {
    return { data: hydrateProfile(res.data, null, true), error: null };
  }

  return { data: null, error: res.error };
}

export async function getMyProfile(): Promise<{
  data: Profile | null;
  error: string | null;
}> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: 'Not authenticated' };

  const res = await apiFetch<Profile | null>('/api/profile', { requireAuth: true });
  if (!res.error && res.data) {
    return { data: hydrateProfile(res.data, user.email, true), error: null };
  }
  return getProfile(user.uid);
}

export async function updateProfile(
  updates: Partial<
    Pick<Profile, 'username' | 'display_name' | 'bio' | 'show_participations' | 'avatar_url'>
  >
): Promise<{ data: Profile | null; error: string | null }> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: 'Authentication required' };

  const sanitizedUpdates: Record<string, unknown> = {};
  if (updates.username !== undefined && updates.username !== null) {
    sanitizedUpdates.username = updates.username.trim().slice(0, 64);
  }
  if (updates.display_name !== undefined) {
    sanitizedUpdates.display_name = updates.display_name?.trim().slice(0, 100) ?? null;
  }
  if (updates.bio !== undefined) {
    sanitizedUpdates.bio = updates.bio?.trim().slice(0, 500) ?? null;
  }
  if (updates.show_participations !== undefined) {
    sanitizedUpdates.show_participations = Boolean(updates.show_participations);
  }
  if (updates.avatar_url !== undefined) {
    sanitizedUpdates.avatar_url = updates.avatar_url
      ? resolveImageUrl(updates.avatar_url, 'avatars')
      : null;
  }

  const res = await apiFetch<Profile | null>('/api/profile', {
    method: 'PATCH',
    body: sanitizedUpdates,
    requireAuth: true,
  });

  if (res.error) {
    return { data: null, error: res.error };
  }

  return {
    data: res.data ? hydrateProfile(res.data, user.email, true) : null,
    error: null,
  };
}

export async function getMyTrust(): Promise<{
  data: UserTrust | null;
  error: string | null;
}> {
  const user = getActiveAuthUser();
  if (!user) return { data: null, error: null };

  const res = await apiFetch<UserTrust>('/api/profile/trust', { requireAuth: true });
  if (!res.error && res.data) {
    return { data: res.data, error: null };
  }

  return {
    data: {
      user_id: user.uid,
      score: 1.0,
      level: 'new',
      days_active: 1,
      contests_voted: 0,
      vote_diversity: 0,
      last_updated: new Date().toISOString(),
    },
    error: null,
  };
}

const inflightProfileSyncs = new Map<string, Promise<Profile>>();

export function ensureProfileExists(
  userId: string,
  email: string,
  displayName?: string | null,
  avatarUrl?: string | null
): Promise<Profile> {
  const existingPromise = inflightProfileSyncs.get(userId);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<Profile> => {
    const syncRes = await apiFetch<{
      profile: Profile;
      trust: UserTrust;
      demographics: UserDemographics;
    }>('/api/auth/sync', {
      method: 'POST',
      requireAuth: true,
    });

    if (!syncRes.error && syncRes.data?.profile) {
      if (syncRes.data.demographics) {
        cacheServerDemographics(syncRes.data.demographics);
      }
      return hydrateProfile(syncRes.data.profile, email, true);
    }

    // Resilient fallback if network is temporarily unreachable during initial hydration
    const now = new Date().toISOString();
    const isBootstrapDev = isBootstrapDeveloperEmail(email);
    const rawPrefix = email.split('@')[0]?.trim() || '';
    const fallbackUsername = (rawPrefix || `user_${userId.slice(0, 6)}`).slice(0, 64);

    return hydrateProfile(
      {
        id: userId,
        username: fallbackUsername,
        display_name: displayName?.trim().slice(0, 100) || fallbackUsername,
        avatar_url: avatarUrl ? avatarUrl.slice(0, 250000) : null,
        bio: null,
        role: isBootstrapDev ? 'developer' : 'user',
        subscription_tier: isBootstrapDev ? 'pro' : 'free',
        show_participations: true,
        created_at: now,
        updated_at: now,
      },
      email,
      false
    );
  })();

  inflightProfileSyncs.set(userId, run);
  return run.finally(() => {
    inflightProfileSyncs.delete(userId);
  });
}

export async function setUserRole(
  targetUserId: string,
  role: UserRole
): Promise<{ error: string | null }> {
  const res = await apiFetch<{ profile: Profile }>('/api/admin/users', {
    method: 'PATCH',
    body: { targetUid: targetUserId, role },
    requireAuth: true,
  });

  if (res.error) {
    return { error: res.error };
  }

  setUserRoleOverride(targetUserId, role);
  return { error: null };
}

export async function getAllProfilesForAdmin(): Promise<{
  data: Profile[];
  error: string | null;
}> {
  const res = await apiFetch<{ profiles: Profile[] }>('/api/admin/users', {
    requireAuth: true,
  });

  const remoteProfiles =
    !res.error && Array.isArray(res.data?.profiles)
      ? res.data.profiles.map((p) => hydrateProfile(p, null, true))
      : [];

  return {
    data: remoteProfiles,
    error: res.error,
  };
}

export interface PublicProfileEntry {
  id: string;
  contest_id: string;
  contest_title: string;
  contest_status: string;
  contest_type: string;
  entry_title: string;
  photo_url: string | null;
  photos_count: number;
  is_winner: boolean;
  badge_note: string | null;
  submitted_at: string;
}

export interface PublicProfileResponse {
  profile: {
    id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    bio: string | null;
    role: UserRole;
    show_participations: boolean;
    created_at: string;
  };
  trust: {
    score: number;
    level: 'new' | 'regular' | 'trusted' | 'senior';
  };
  stats: {
    entries_count: number;
    wins_count: number;
    votes_count: number;
  };
  entries: PublicProfileEntry[];
}

export async function getPublicProfileByUsername(username: string): Promise<{
  data: PublicProfileResponse | null;
  error: string | null;
}> {
  const clean = username.trim().replace(/^@/, '');
  if (!clean) return { data: null, error: 'Username is required' };

  const res = await apiFetch<PublicProfileResponse>(
    `/api/profile/${encodeURIComponent(clean)}`
  );
  if (res.error || !res.data) {
    return { data: null, error: res.error || 'Creator profile not found' };
  }

  return {
    data: {
      ...res.data,
      profile: {
        ...res.data.profile,
        avatar_url: res.data.profile.avatar_url
          ? resolveImageUrl(res.data.profile.avatar_url, 'avatars')
          : null,
      },
    },
    error: null,
  };
}
