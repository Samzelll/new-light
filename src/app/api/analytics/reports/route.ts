import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import { getAnonymizedPreferenceReportsDb } from '@/db/repositories';
import { canAccessAnalyticsPortal } from '@/constants/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!canAccessAnalyticsPortal(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Analytics portal role required' },
        { status: 403 }
      );
    }

    const url = new URL(req.url);
    const trustedOnly = url.searchParams.get('trustedOnly') === 'true';

    // Returns strictly k >= 10 anonymized cohort aggregates; hiddenDevTags stripped for non-admin/dev
    const reports = await getAnonymizedPreferenceReportsDb(authCtx.role, { trustedOnly });
    return NextResponse.json({ reports });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[GET /api/analytics/reports]', err);
    return NextResponse.json(
      { error: 'Failed to generate anonymized analytics reports' },
      { status: 500 }
    );
  }
}
