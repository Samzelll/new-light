import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import { getUserProfileById, updateUserProfileDb } from '@/db/repositories';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const targetId = url.searchParams.get('id');

    if (targetId) {
      const profile = await getUserProfileById(targetId.trim().slice(0, 128));
      return NextResponse.json({ data: profile });
    }

    const authCtx = await verifyRequestAuth(req);
    const profile = await getUserProfileById(authCtx.uid);
    return NextResponse.json({ data: profile });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('GET /api/profile error:', err);
    return NextResponse.json({ error: 'Failed to load profile.' }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const body = (await req.json()) as Record<string, unknown>;

    const updated = await updateUserProfileDb(authCtx.uid, {
      username: typeof body.username === 'string' ? body.username : undefined,
      display_name:
        body.display_name === null || typeof body.display_name === 'string'
          ? (body.display_name as string | null)
          : undefined,
      bio:
        body.bio === null || typeof body.bio === 'string'
          ? (body.bio as string | null)
          : undefined,
      show_participations:
        typeof body.show_participations === 'boolean'
          ? body.show_participations
          : undefined,
      avatar_url:
        body.avatar_url === null || typeof body.avatar_url === 'string'
          ? (body.avatar_url as string | null)
          : undefined,
    });

    return NextResponse.json({ data: updated });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('PATCH /api/profile error:', err);
    return NextResponse.json({ error: 'Failed to update profile.' }, { status: 500 });
  }
}
