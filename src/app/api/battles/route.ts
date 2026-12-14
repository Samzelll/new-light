import { NextResponse } from 'next/server';
import { verifyOptionalAuth } from '@/lib/server-auth';
import { listAggregatedBattlesDb } from '@/db/repositories';

export const dynamic = 'force-dynamic';

/**
 * GET /api/battles
 * Single SQL-aggregated endpoint for all public 1v1 battles with precomputed percentages
 * and optional viewer vote state (eliminates the N+1 request storm).
 */
export async function GET(req: Request) {
  try {
    const viewer = await verifyOptionalAuth(req);
    const items = await listAggregatedBattlesDb(viewer?.uid ?? null);

    return NextResponse.json(
      { data: items },
      {
        headers: {
          'Cache-Control': viewer
            ? 'private, max-age=10'
            : 'public, s-maxage=15, stale-while-revalidate=60',
        },
      }
    );
  } catch (err) {
    console.error('[GET /api/battles]', err);
    return NextResponse.json(
      { error: 'Unable to load battles from database.' },
      { status: 500 }
    );
  }
}
