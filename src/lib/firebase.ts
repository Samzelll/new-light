import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import {
  getAuth,
  GoogleAuthProvider,
  type Auth,
} from 'firebase/auth';
import bundledFirebaseConfig from '../../firebase-applet-config.json';

export const ADMIN_BOOTSTRAP_EMAIL = 'zelenkovjamelia@gmail.com';
export const DEVELOPER_BOOTSTRAP_EMAILS = [
  'zelenkovjamelia@gmail.com',
  'triumlabsgroup@gmail.com',
];

export function isBootstrapDeveloperEmail(email?: string | null): boolean {
  if (!email) return false;
  return DEVELOPER_BOOTSTRAP_EMAILS.includes(email.trim().toLowerCase());
}

// Allow production deployments via GitHub to override Firebase Auth via NEXT_PUBLIC_FIREBASE_*
// while defaulting seamlessly to the static firebase-applet-config.json in this dev environment.
const firebaseConfig =
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
    ? {
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
        authDomain:
          process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
          `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.firebaseapp.com`,
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
        messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
        firestoreDatabaseId: bundledFirebaseConfig.firestoreDatabaseId,
      }
    : bundledFirebaseConfig;

const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
const auth: Auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface ActiveAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  isDevSession?: boolean;
}

interface DevAuthSessionState {
  token: string;
  user: ActiveAuthUser;
}

// Held strictly in JS memory (never written to localStorage or sessionStorage)
let inMemoryDevSession: DevAuthSessionState | null = null;
const devSessionListeners = new Set<(session: DevAuthSessionState | null) => void>();

export function setDevAuthSession(session: DevAuthSessionState | null): void {
  inMemoryDevSession = session;
  devSessionListeners.forEach((fn) => {
    try {
      fn(session);
    } catch {}
  });
}

export function getDevAuthSession(): DevAuthSessionState | null {
  return inMemoryDevSession;
}

export function subscribeDevAuthChange(
  listener: (session: DevAuthSessionState | null) => void
): () => void {
  devSessionListeners.add(listener);
  return () => {
    devSessionListeners.delete(listener);
  };
}

/**
 * Returns the active authenticated user from Firebase Auth, or from the
 * in-memory Dev Session when testing in development environments.
 */
export function getActiveAuthUser(): ActiveAuthUser | null {
  const fbUser = auth.currentUser;
  if (fbUser) {
    return {
      uid: fbUser.uid,
      email: fbUser.email,
      displayName: fbUser.displayName,
      photoURL: fbUser.photoURL,
      isDevSession: false,
    };
  }
  return inMemoryDevSession?.user ?? null;
}

/**
 * Retrieves the current user's Bearer token in memory (never stored in localStorage)
 * for authenticating requests to Opinion Net PostgreSQL API routes.
 */
export async function getAuthIdToken(forceRefresh = false): Promise<string | null> {
  const currentUser = auth.currentUser;
  if (currentUser) {
    try {
      return await currentUser.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }
  return inMemoryDevSession?.token ?? null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  // Primary persistence is Cloud SQL PostgreSQL via /api/* routes.
}

export { app, db, auth, googleProvider, firebaseConfig };
