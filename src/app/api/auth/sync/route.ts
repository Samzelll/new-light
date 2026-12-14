import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import { getUserDemographicsDb, getUserTrustDb } from '@/db/repositories';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const [trust, demographics] = await Promise.all([
      getUserTrustDb(authCtx.uid),
      getUserDemographicsDb(authCtx.uid),
    ]);

    return NextResponse.json({
      data: {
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
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/auth/sync error:', err);
    return NextResponse.json(
      { error: 'Unable to synchronize user profile.' },
      { status: 500 }
    );
  }
}
