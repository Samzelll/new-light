import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db/index';
import { users } from '@/db/schema';
import { getUserDemographicsDb, getUserTrustDb } from '@/db/repositories';
import {
  createDevSessionToken,
  isDevAuthAllowed,
  syncAuthenticatedUserToDb,
} from '@/lib/server-auth';
import type { UserRole } from '@/constants/permissions';

export const dynamic = 'force-dynamic';

type DevPersonaKey = 'developer' | 'creator' | 'user';

interface DevPersonaDef {
  key: DevPersonaKey;
  label: string;
  subtitle: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
}

const DEV_PERSONAS: Record<DevPersonaKey, DevPersonaDef> = {
  developer: {
    key: 'developer',
    label: 'Developer (Admin)',
    subtitle: 'zelenkovjamelia@gmail.com',
    uid: 'usr-dev-zelenkov',
    email: 'zelenkovjamelia@gmail.com',
    displayName: 'Jamelia (Developer)',
    role: 'developer',
  },
  creator: {
    key: 'creator',
    label: 'Contest Creator',
    subtitle: 'creator.dev@opinionnet.local',
    uid: 'usr-dev-creator',
    email: 'creator.dev@opinionnet.local',
    displayName: 'Elena Studio',
    role: 'creator',
  },
  user: {
    key: 'user',
    label: 'Community Voter',
    subtitle: 'voter.dev@opinionnet.local',
    uid: 'usr-dev-voter',
    email: 'voter.dev@opinionnet.local',
    displayName: 'Alex Voter',
    role: 'user',
  },
};

export async function GET(req: Request) {
  const enabled = isDevAuthAllowed(req);
  if (!enabled) {
    return NextResponse.json({ data: { enabled: false, personas: [] } });
  }

  return NextResponse.json({
    data: {
      enabled: true,
      personas: Object.values(DEV_PERSONAS).map((p) => ({
        key: p.key,
        label: p.label,
        subtitle: p.subtitle,
        role: p.role,
      })),
    },
  });
}

export async function POST(req: Request) {
  if (!isDevAuthAllowed(req)) {
    return NextResponse.json(
      { error: 'Dev sign-in is disabled in this environment.' },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { persona?: string };
    const personaKey = (body.persona || 'developer') as DevPersonaKey;
    const persona = DEV_PERSONAS[personaKey];
    if (!persona) {
      return NextResponse.json({ error: 'Unknown dev persona.' }, { status: 400 });
    }

    let authCtx = await syncAuthenticatedUserToDb({
      uid: persona.uid,
      email: persona.email,
      displayName: persona.displayName,
    });

    // Ensure non-bootstrap dev test personas (e.g. creator) receive their expected role
    if (persona.role !== 'user' && authCtx.role !== persona.role) {
      await db
        .update(users)
        .set({ role: persona.role, updatedAt: new Date() })
        .where(eq(users.firebaseUid, persona.uid));
      authCtx = { ...authCtx, role: persona.role };
    }

    const { token, expiresAt } = createDevSessionToken({
      uid: authCtx.uid,
      email: authCtx.email,
      displayName: authCtx.displayName,
    });

    const [trust, demographics] = await Promise.all([
      getUserTrustDb(authCtx.uid),
      getUserDemographicsDb(authCtx.uid),
    ]);

    return NextResponse.json({
      data: {
        token,
        expiresAt,
        user: {
          id: authCtx.uid,
          email: authCtx.email,
          displayName: authCtx.displayName,
          photoURL: authCtx.avatarUrl,
        },
        profile: {
          id: authCtx.uid,
          username: authCtx.username,
          display_name: authCtx.displayName,
          avatar_url: authCtx.avatarUrl,
          bio: authCtx.bio,
          role: authCtx.role,
          subscription_tier: authCtx.subscriptionTier,
          show_participations: authCtx.showParticipations,
          created_at: authCtx.createdAt,
          updated_at: authCtx.updatedAt,
        },
        trust,
        demographics,
      },
    });
  } catch (err) {
    console.error('POST /api/auth/dev-session error:', err);
    return NextResponse.json(
      { error: 'Unable to create dev test session.' },
      { status: 500 }
    );
  }
}
