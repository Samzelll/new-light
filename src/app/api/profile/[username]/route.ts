import { NextResponse } from 'next/server';
import { getPublicProfileByUsernameDb } from '@/db/repositories';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: { username: string } }
) {
  try {
    const rawUsername = decodeURIComponent(context.params.username || '').trim();
    if (!rawUsername) {
      return NextResponse.json({ error: 'Username is required' }, { status: 400 });
    }

    const result = await getPublicProfileByUsernameDb(rawUsername);
    if (!result) {
      return NextResponse.json({ error: 'Creator profile not found' }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (err) {
    console.error('[GET /api/profile/[username]]', err);
    return NextResponse.json({ error: 'Failed to load creator profile' }, { status: 500 });
  }
}
