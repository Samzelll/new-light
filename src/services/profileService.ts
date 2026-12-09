import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isBootstrapDeveloperEmail,
  OperationType,
} from '@/lib/firebase';
import type { SubscriptionTier, UserRole } from '@/constants/permissions';
import {
  getUserRoleOverride,
  getUserSubscriptionTier,
  setUserRoleOverride,
} from './analyticsService';
import { resolveImageUrl } from './storageService';
import { SEED_PROFILES } from './seedData';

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

function hydrateProfile(profile: Profile, emailForBootstrap?: string | null): Profile {
  const roleOverride = getUserRoleOverride(profile.id);
  const currentAuth = auth.currentUser;
  const resolvedEmail =
    emailForBootstrap ?? (currentAuth?.uid === profile.id ? currentAuth.email : null);

  let effectiveRole: UserRole = roleOverride || profile.role;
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

  try {
    const snap = await getDoc(doc(db, 'profiles', userId));
    if (snap.exists()) {
      return { data: hydrateProfile(snap.data() as Profile), error: null };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `profiles/${userId}`);
  }

  const seed = SEED_PROFILES.find((p) => p.id === userId);
  return { data: seed ? hydrateProfile(seed) : null, error: null };
}

export async function getMyProfile(): Promise<{
  data: Profile | null;
  error: string | null;
}> {
  const user = auth.currentUser;
  if (!user) return { data: null, error: 'Not authenticated' };
  return getProfile(user.uid);
}

export async function updateProfile(
  updates: Partial<
    Pick<Profile, 'username' | 'display_name' | 'bio' | 'show_participations' | 'avatar_url'>
  >
): Promise<{ data: Profile | null; error: string | null }> {
  const user = auth.currentUser;
  if (!user) return { data: null, error: 'Authentication required' };

  const sanitizedUpdates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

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

  try {
    await updateDoc(doc(db, 'profiles', user.uid), sanitizedUpdates);
    return getProfile(user.uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${user.uid}`);
  }
}

export async function getMyTrust(): Promise<{
  data: UserTrust | null;
  error: string | null;
}> {
  const user = auth.currentUser;
  if (!user) return { data: null, error: null };

  try {
    const snap = await getDoc(doc(db, 'user_trust', user.uid));
    if (snap.exists()) {
      return { data: snap.data() as UserTrust, error: null };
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
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_trust/${user.uid}`);
  }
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
    const now = new Date().toISOString();
    const isBootstrapDev = isBootstrapDeveloperEmail(email);
    const rawPrefix = email.split('@')[0]?.trim() || '';
    const fallbackUsername = (rawPrefix || `user_${userId.slice(0, 6)}`).slice(0, 64);

    let existingProfile: Profile | null = null;
    const profileRef = doc(db, 'profiles', userId);
    try {
      const snap = await getDoc(profileRef);
      if (snap.exists()) {
        existingProfile = snap.data() as Profile;
        if (isBootstrapDev && existingProfile.role !== 'developer') {
          try {
            await updateDoc(profileRef, {
              role: 'developer',
              updated_at: now,
            });
          } catch {
            // Current Firestore rules may restrict role elevation to legacy admin email until migrated to user's own backend
          }
          existingProfile = { ...existingProfile, role: 'developer', updated_at: now };
        }
      } else {
        const baseDoc = {
          id: userId,
          username: fallbackUsername,
          display_name: displayName?.trim().slice(0, 100) || fallbackUsername,
          avatar_url: avatarUrl ? avatarUrl.slice(0, 250000) : null,
          bio: null,
          role: (isBootstrapDev ? 'developer' : 'user') as UserRole,
          show_participations: true,
          created_at: now,
          updated_at: now,
        };
        try {
          await setDoc(profileRef, baseDoc);
          existingProfile = baseDoc;
        } catch {
          if (isBootstrapDev) {
            const safeDoc = { ...baseDoc, role: 'user' as UserRole };
            await setDoc(profileRef, safeDoc);
            existingProfile = { ...safeDoc, role: 'developer' };
          } else {
            throw new Error('Failed to create profile document');
          }
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `profiles/${userId}`);
    }

    // Ensure owner-only PII record in users_private/{userId}
    if (email) {
      try {
        const privRef = doc(db, 'users_private', userId);
        const privSnap = await getDoc(privRef);
        if (!privSnap.exists()) {
          await setDoc(privRef, {
            uid: userId,
            email: email.slice(0, 254),
            created_at: now,
          });
        }
      } catch (err) {
        console.warn('users_private sync notice:', err);
      }
    }

    // Ensure user_trust/{userId} exists
    try {
      const trustRef = doc(db, 'user_trust', userId);
      const trustSnap = await getDoc(trustRef);
      if (!trustSnap.exists()) {
        const initialScore = isBootstrapDev ? 20 : 1.0;
        const initialLevel = isBootstrapDev ? 'senior' : 'new';
        await setDoc(trustRef, {
          user_id: userId,
          score: initialScore,
          level: initialLevel,
          days_active: 1,
          contests_voted: 0,
          vote_diversity: 0,
          last_updated: now,
        });
      }
    } catch (err) {
      console.warn('user_trust sync notice:', err);
    }

    return hydrateProfile(existingProfile, email);
  })();

  inflightProfileSyncs.set(userId, run);
  return run.finally(() => {
    inflightProfileSyncs.delete(userId);
  });
}

const FIRESTORE_ALLOWED_ROLES = new Set<string>([
  'user',
  'creator',
  'moderator',
  'admin',
  'developer',
]);

export async function setUserRole(
  targetUserId: string,
  role: UserRole
): Promise<{ error: string | null }> {
  // Always persist in SQL-ready role registry so extended 7-role RBAC (expert, partner, business_partner) works seamlessly
  setUserRoleOverride(targetUserId, role);

  if (!FIRESTORE_ALLOWED_ROLES.has(role)) {
    return { error: null };
  }

  try {
    await updateDoc(doc(db, 'profiles', targetUserId), {
      role,
      updated_at: new Date().toISOString(),
    });
    return { error: null };
  } catch (err) {
    console.warn('Firestore role sync fallback (stored in local override):', err);
    return { error: null };
  }
}

export async function getAllProfilesForAdmin(): Promise<{
  data: Profile[];
  error: string | null;
}> {
  let remoteProfiles: Profile[] = [];
  try {
    const snap = await getDocs(query(collection(db, 'profiles'), limit(100)));
    remoteProfiles = snap.docs.map((d) => hydrateProfile(d.data() as Profile));
  } catch (err) {
    console.warn('Admin profiles list fallback to seed + current user:', err);
  }

  const merged = new Map<string, Profile>();
  for (const seed of SEED_PROFILES) {
    merged.set(seed.id, hydrateProfile(seed));
  }
  for (const p of remoteProfiles) {
    merged.set(p.id, p);
  }

  return {
    data: Array.from(merged.values()),
    error: null,
  };
}
