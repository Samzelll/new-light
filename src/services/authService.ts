import {
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  auth,
  googleProvider,
  getActiveAuthUser,
  setDevAuthSession,
} from '@/lib/firebase';
import type { Profile as AuthProfile } from '@/features/contests/types';

export interface AuthUser {
  id: string;
  email: string;
  displayName?: string | null;
  photoURL?: string | null;
}

export type DevPersonaKey = 'developer' | 'creator' | 'user';

export interface DevPersonaOption {
  key: DevPersonaKey;
  label: string;
  subtitle: string;
  role: string;
}

function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user) return null;
  return {
    id: user.uid,
    email: user.email ?? '',
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

export async function signInWithGoogle(): Promise<{
  user: AuthUser | null;
  error: string | null;
  errorCode?: string;
}> {
  try {
    // Clear any in-memory dev test session when signing in with real Google Auth
    setDevAuthSession(null);
    const cred = await signInWithPopup(auth, googleProvider);
    return {
      user: mapFirebaseUser(cred.user),
      error: null,
    };
  } catch (err: unknown) {
    const firebaseErr = err as { code?: string; message?: string };
    const code = firebaseErr?.code;

    if (code === 'auth/popup-blocked') {
      return {
        user: null,
        errorCode: code,
        error:
          'Google sign-in popup was blocked by your browser or embedded preview. Allow popups, open this app in a standalone tab, or use Quick Dev Sign-In below.',
      };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return {
        user: null,
        errorCode: code,
        error:
          'Sign-in popup closed before completing. If you are inside an embedded preview, try opening in a new tab or using Quick Dev Sign-In.',
      };
    }
    if (code === 'auth/unauthorized-domain') {
      return {
        user: null,
        errorCode: code,
        error:
          'This preview domain is not yet authorized in Firebase Authentication. Add the domain in Firebase Console or use Quick Dev Sign-In for development.',
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        user: null,
        errorCode: code,
        error: 'Google Sign-In is not enabled for this Firebase project.',
      };
    }

    return {
      user: null,
      errorCode: code,
      error: firebaseErr?.message || 'Google Sign-In failed.',
    };
  }
}

export async function getDevAuthConfig(): Promise<{
  enabled: boolean;
  personas: DevPersonaOption[];
}> {
  try {
    const res = await fetch('/api/auth/dev-session', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return { enabled: false, personas: [] };
    const json = await res.json();
    const data = json?.data;
    return {
      enabled: Boolean(data?.enabled),
      personas: Array.isArray(data?.personas) ? data.personas : [],
    };
  } catch {
    return { enabled: false, personas: [] };
  }
}

export async function signInWithDevPersona(persona: DevPersonaKey): Promise<{
  user: AuthUser | null;
  profile: AuthProfile | null;
  error: string | null;
}> {
  try {
    const res = await fetch('/api/auth/dev-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ persona }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.data?.token) {
      return {
        user: null,
        profile: null,
        error: json?.error || `Dev sign-in failed (${res.status})`,
      };
    }

    const { token, user, profile } = json.data as {
      token: string;
      user: AuthUser;
      profile: AuthProfile;
    };

    setDevAuthSession({
      token,
      user: {
        uid: user.id,
        email: user.email,
        displayName: user.displayName ?? null,
        photoURL: user.photoURL ?? null,
        isDevSession: true,
      },
    });

    return { user, profile, error: null };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to start dev session.';
    return { user: null, profile: null, error: message };
  }
}

export async function signOut(): Promise<{ error: string | null }> {
  try {
    setDevAuthSession(null);
    if (auth.currentUser) {
      await firebaseSignOut(auth);
    }
    return { error: null };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to sign out.';
    return { error: message };
  }
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const active = getActiveAuthUser();
  if (!active) return null;
  return {
    id: active.uid,
    email: active.email ?? '',
    displayName: active.displayName,
    photoURL: active.photoURL,
  };
}

export function onAuthStateChange(
  callback: (user: AuthUser | null) => void
): () => void {
  return onAuthStateChanged(auth, (firebaseUser) => {
    if (firebaseUser) {
      callback(mapFirebaseUser(firebaseUser));
      return;
    }
    const active = getActiveAuthUser();
    callback(
      active
        ? {
            id: active.uid,
            email: active.email ?? '',
            displayName: active.displayName,
            photoURL: active.photoURL,
          }
        : null
    );
  });
}
