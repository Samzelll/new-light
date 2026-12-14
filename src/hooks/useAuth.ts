"use client";

import { useSelector, useDispatch } from 'react-redux';
import { RootState } from '@/lib/store';
import {
  signInWithGoogle as apiSignInWithGoogle,
  signInWithDevPersona,
  signOut as apiSignOut,
  type DevPersonaKey,
} from '@/services/authService';
import { ensureProfileExists } from '@/services/profileService';
import { resolveImageUrl } from '@/services/storageService';
import { clearAuth, setAuth } from '@/features/auth/authSlice';

export function useAuth() {
  const dispatch = useDispatch();
  const { user, profile, isAuthenticated, isInitialized } = useSelector(
    (state: RootState) => state.auth
  );

  const signInWithGoogle = async () => {
    const { user: authedUser, error, errorCode } = await apiSignInWithGoogle();
    if (!error && authedUser) {
      try {
        const ensured = await ensureProfileExists(
          authedUser.id,
          authedUser.email,
          authedUser.displayName,
          authedUser.photoURL
        );
        dispatch(
          setAuth({
            user: authedUser,
            profile: {
              ...ensured,
              avatar_url: ensured.avatar_url
                ? resolveImageUrl(ensured.avatar_url, 'avatars')
                : null,
            },
          })
        );
      } catch (err) {
        console.error('Failed ensuring profile on Google sign-in:', err);
      }
    }
    return { user: authedUser, error, errorCode };
  };

  const signInAsDev = async (persona: DevPersonaKey = 'developer') => {
    const { user: devUser, profile: devProfile, error } = await signInWithDevPersona(persona);
    if (!error && devUser && devProfile) {
      dispatch(
        setAuth({
          user: devUser,
          profile: {
            ...devProfile,
            avatar_url: devProfile.avatar_url
              ? resolveImageUrl(devProfile.avatar_url, 'avatars')
              : null,
          },
        })
      );
    }
    return { user: devUser, profile: devProfile, error };
  };

  const logout = async () => {
    const { error } = await apiSignOut();
    if (!error) {
      dispatch(clearAuth());
    }
    return { error };
  };

  const syncProfile = (nextProfile: {
    display_name?: string | null;
    bio?: string | null;
    show_participations?: boolean;
    avatar_url?: string | null;
  }) => {
    if (!user || !profile) return;
    dispatch(
      setAuth({
        user,
        profile: {
          ...profile,
          ...nextProfile,
          avatar_url:
            nextProfile.avatar_url !== undefined
              ? nextProfile.avatar_url
                ? resolveImageUrl(nextProfile.avatar_url, 'avatars')
                : null
              : profile.avatar_url,
        },
      })
    );
  };

  return {
    user,
    profile,
    isAuthenticated,
    isInitialized,
    signInWithGoogle,
    signInAsDev,
    syncProfile,
    logout,
  };
}
