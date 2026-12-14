import crypto from 'crypto';
import { adminAuth } from './firebase-admin';
import { db } from '@/db/index';
import {
  users,
  userPrivateDemographics,
  userTrust,
} from '@/db/schema';
import {
  canViewHiddenAnalyticsTags,
  type SubscriptionTier,
  type UserRole,
} from '@/constants/permissions';
import { eq } from 'drizzle-orm';

const DEFAULT_BOOTSTRAP_DEVS = ['zelenkovjamelia@gmail.com', 'triumlabsgroup@gmail.com'];

function getBootstrapDevEmails(): Set<string> {
  const envList = (process.env.DEVELOPER_BOOTSTRAP_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...DEFAULT_BOOTSTRAP_DEVS, ...envList]);
}

export function isServerBootstrapDeveloper(email?: string | null): boolean {
  if (!email) return false;
  return getBootstrapDevEmails().has(email.trim().toLowerCase());
}

export interface AuthenticatedContext {
  uid: string;
  email: string;
  role: UserRole;
  subscriptionTier: SubscriptionTier;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  showParticipations: boolean;
  createdAt: string;
  updatedAt: string;
}

function buildSafeUsername(email: string, uid: string): string {
  const base = (email.split('@')[0] || `user_${uid.slice(0, 6)}`)
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
    .slice(0, 48);
  return base || `user_${uid.slice(0, 8)}`;
}

/**
 * Atomically upserts an authenticated Firebase user into PostgreSQL (`users`,
 * `user_trust`, `user_private_demographics`) safe under concurrent requests.
 */
export async function syncAuthenticatedUserToDb(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  avatarUrl?: string | null;
}): Promise<AuthenticatedContext> {
  const { uid, email, displayName, avatarUrl } = params;
  const normalizedEmail = email.trim().toLowerCase() || `${uid}@firebase.local`;
  const isDev = isServerBootstrapDeveloper(normalizedEmail);
  const now = new Date();

  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, uid))
      .limit(1);

    let row = existing[0];

    if (row) {
      const nextRole: UserRole = isDev ? 'developer' : row.role;
      const shouldUpdate =
        row.email !== normalizedEmail ||
        row.role !== nextRole ||
        (!row.avatarUrl && Boolean(avatarUrl));

      if (shouldUpdate) {
        const updated = await db
          .update(users)
          .set({
            email: normalizedEmail,
            role: nextRole,
            avatarUrl: row.avatarUrl || avatarUrl || null,
            updatedAt: now,
          })
          .where(eq(users.firebaseUid, uid))
          .returning();
        if (updated[0]) row = updated[0];
      }
    } else {
      const baseUsername = buildSafeUsername(normalizedEmail, uid);
      let candidateUsername = baseUsername;

      // Avoid username collision if another account already holds that handle
      const taken = await db
        .select({ firebaseUid: users.firebaseUid })
        .from(users)
        .where(eq(users.username, candidateUsername))
        .limit(1);
      if (taken.length > 0 && taken[0].firebaseUid !== uid) {
        candidateUsername = `${baseUsername.slice(0, 42)}_${uid.slice(0, 6)}`;
      }

      const inserted = await db
        .insert(users)
        .values({
          firebaseUid: uid,
          email: normalizedEmail,
          username: candidateUsername,
          displayName: displayName?.trim().slice(0, 100) || candidateUsername,
          avatarUrl: avatarUrl ? avatarUrl.slice(0, 2048) : null,
          role: isDev ? 'developer' : 'user',
          subscriptionTier: isDev ? 'pro' : 'free',
          showParticipations: true,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: users.firebaseUid,
          set: {
            email: normalizedEmail,
            updatedAt: now,
            ...(isDev ? { role: 'developer' as UserRole } : {}),
          },
        })
        .returning();

      row = inserted[0];
    }

    // Ensure owner-only private demographics row exists (consent defaults to FALSE)
    await db
      .insert(userPrivateDemographics)
      .values({
        userUid: uid,
        ageGroup: 'prefer_not_to_say',
        gender: 'prefer_not_to_say',
        countryCode: '',
        region: '',
        onboardingCompleted: false,
        analyticsConsent: false,
        consentVersion: '2026-v1',
        updatedAt: now,
      })
      .onConflictDoNothing();

    // Ensure server-maintained trust row exists
    await db
      .insert(userTrust)
      .values({
        userUid: uid,
        score: isDev ? '20.00' : '1.00',
        level: isDev ? 'senior' : 'new',
        daysActive: 1,
        contestsVoted: 0,
        voteDiversity: '0.000',
        lastUpdated: now,
      })
      .onConflictDoNothing();

    return {
      uid: row.firebaseUid,
      email: row.email,
      role: isDev ? 'developer' : row.role,
      subscriptionTier: row.subscriptionTier,
      username: row.username,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      bio: row.bio,
      showParticipations: row.showParticipations,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed syncing authenticated user to PostgreSQL:', error);
    const wrapped = new Error(
      'Unable to sync user account. Please try again.'
    ) as Error & { cause?: unknown };
    wrapped.cause = error;
    throw wrapped;
  }
}

const globalForServerAuth = globalThis as unknown as {
  __opinionNetDevSessionSecret?: string;
  __opinionNetIpHashSalt?: string;
};

function getDevSessionSecret(): string {
  if (process.env.DEV_SESSION_SECRET) {
    return process.env.DEV_SESSION_SECRET;
  }
  if (!globalForServerAuth.__opinionNetDevSessionSecret) {
    globalForServerAuth.__opinionNetDevSessionSecret = crypto
      .randomBytes(32)
      .toString('hex');
  }
  return globalForServerAuth.__opinionNetDevSessionSecret;
}

/**
 * Dev one-click sign-in is strictly restricted to non-production builds or
 * explicit dev hosts with ENABLE_DEV_AUTH=true. Never enabled in production.
 */
export function isDevAuthAllowed(req?: Request): boolean {
  const explicit = process.env.ENABLE_DEV_AUTH;
  if (explicit === 'false') return false;

  const isNonProd = process.env.NODE_ENV !== 'production';
  if (!isNonProd && explicit !== 'true') {
    return false;
  }

  if (!req) return true;

  const host = (
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (!host) return isNonProd;

  return (
    host.startsWith('localhost') ||
    host.startsWith('127.0.0.1') ||
    host.startsWith('0.0.0.0') ||
    host.endsWith('.run.app') ||
    explicit === 'true'
  );
}

interface DevTokenPayload {
  uid: string;
  email: string;
  displayName: string | null;
  exp: number;
}

export function createDevSessionToken(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  ttlMs?: number;
}): { token: string; expiresAt: string } {
  const ttl = params.ttlMs ?? 4 * 60 * 60 * 1000; // 4 hours
  const exp = Date.now() + ttl;
  const payload: DevTokenPayload = {
    uid: params.uid,
    email: params.email.trim().toLowerCase(),
    displayName: params.displayName ?? null,
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getDevSessionSecret())
    .update(payloadB64)
    .digest('base64url');

  return {
    token: `dev.${payloadB64}.${sigB64}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

function verifyDevSessionToken(token: string): DevTokenPayload | null {
  if (!token.startsWith('dev.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getDevSessionSecret())
    .update(payloadB64)
    .digest();
  const actualSig = Buffer.from(sigB64, 'base64url');
  if (actualSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(actualSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as DevTokenPayload;
    if (
      typeof parsed.uid !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

/**
 * Verifies the Bearer token (Firebase ID token, or HMAC-signed Dev Session token
 * strictly in Dev mode) and returns the synced PostgreSQL user record.
 */
export async function verifyRequestAuth(req: Request): Promise<AuthenticatedContext> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AuthError('Unauthorized: Missing authentication token', 401);
  }

  if (token.startsWith('dev.')) {
    if (!isDevAuthAllowed(req)) {
      throw new AuthError('Unauthorized: Dev sessions are disabled in this environment', 401);
    }
    const devPayload = verifyDevSessionToken(token);
    if (!devPayload) {
      throw new AuthError('Unauthorized: Invalid or expired dev session token', 401);
    }
    return await syncAuthenticatedUserToDb({
      uid: devPayload.uid,
      email: devPayload.email,
      displayName: devPayload.displayName,
    });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return await syncAuthenticatedUserToDb({
      uid: decoded.uid,
      email: decoded.email || '',
      displayName: typeof decoded.name === 'string' ? decoded.name : null,
      avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
    });
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.error('Firebase token verification error:', err);
    throw new AuthError('Unauthorized: Invalid or expired token', 401);
  }
}

/**
 * Optional auth verifier for public endpoints that customize DTO visibility
 * (e.g., revealing hidden_dev_tags only to authenticated admin/developer).
 */
export async function verifyOptionalAuth(
  req: Request
): Promise<AuthenticatedContext | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  if (token.startsWith('dev.')) {
    if (!isDevAuthAllowed(req)) return null;
    const devPayload = verifyDevSessionToken(token);
    if (!devPayload) return null;
    try {
      return await syncAuthenticatedUserToDb({
        uid: devPayload.uid,
        email: devPayload.email,
        displayName: devPayload.displayName,
      });
    } catch {
      return null;
    }
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return await syncAuthenticatedUserToDb({
      uid: decoded.uid,
      email: decoded.email || '',
      displayName: typeof decoded.name === 'string' ? decoded.name : null,
      avatarUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
    });
  } catch {
    return null;
  }
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

function getIpHashSalt(): string {
  if (process.env.IP_HASH_SALT) {
    return process.env.IP_HASH_SALT;
  }
  if (!globalForServerAuth.__opinionNetIpHashSalt) {
    globalForServerAuth.__opinionNetIpHashSalt = crypto.randomBytes(32).toString('hex');
  }
  return globalForServerAuth.__opinionNetIpHashSalt;
}

/**
 * Hashes client IP with a server-side secret salt (never stores raw IP addresses).
 */
export function hashClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const rawIp = forwarded.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  return crypto.createHmac('sha256', getIpHashSalt()).update(rawIp).digest('hex');
}

export function sanitizeContestForViewer<T extends Record<string, unknown>>(
  contest: T,
  viewerRole?: UserRole | string | null
): T {
  if (canViewHiddenAnalyticsTags(viewerRole)) {
    return contest;
  }
  const cloned = { ...contest };
  delete cloned.hidden_dev_tags;
  delete cloned.side_a_trait;
  delete cloned.side_b_trait;
  return cloned;
}
