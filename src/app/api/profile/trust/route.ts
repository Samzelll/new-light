import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import { getUserTrustDb } from '@/db/repositories';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const trust = await getUserTrustDb(authCtx.uid);
    return NextResponse.json({ data: trust });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('GET /api/profile/trust error:', err);
    return NextResponse.json({ error: 'Failed to load trust factor.' }, { status: 500 });
  }
}
