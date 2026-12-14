import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import {
  addUserSubscriptionDb,
  listUserSubscriptionsDb,
  removeUserSubscriptionDb,
} from '@/db/repositories';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const ids = await listUserSubscriptionsDb(authCtx.uid);
    return NextResponse.json({ data: ids });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('GET /api/subscriptions error:', err);
    return NextResponse.json(
      { error: 'Failed to load saved contests.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const body = (await req.json()) as Record<string, unknown>;
    const contestId =
      typeof body.contestId === 'string' ? body.contestId.trim().slice(0, 128) : '';

    if (!contestId) {
      return NextResponse.json({ error: 'contestId is required.' }, { status: 400 });
    }

    await addUserSubscriptionDb(authCtx.uid, contestId);
    return NextResponse.json({ data: { saved: true } }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/subscriptions error:', err);
    return NextResponse.json({ error: 'Failed to save contest.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    const url = new URL(req.url);
    const contestId = url.searchParams.get('contestId')?.trim().slice(0, 128) || '';

    if (!contestId) {
      return NextResponse.json({ error: 'contestId is required.' }, { status: 400 });
    }

    await removeUserSubscriptionDb(authCtx.uid, contestId);
    return NextResponse.json({ data: { saved: false } });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('DELETE /api/subscriptions error:', err);
    return NextResponse.json({ error: 'Failed to remove saved contest.' }, { status: 500 });
  }
}
