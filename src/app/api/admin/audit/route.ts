import { NextResponse } from 'next/server';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import { listAdminAuditLogsDb, recordAdminAuditLogDb } from '@/db/repositories';
import { canAccessAdminDashboard, isPlatformAdmin } from '@/constants/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!isPlatformAdmin(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Platform admin access required' },
        { status: 403 }
      );
    }

    const url = new URL(req.url);
    const limitParam = Number(url.searchParams.get('limit') || '100');
    const limit = Number.isFinite(limitParam) ? Math.min(200, Math.max(1, limitParam)) : 100;

    const logs = await listAdminAuditLogsDb(limit);
    return NextResponse.json({ logs });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[GET /api/admin/audit]', err);
    return NextResponse.json({ error: 'Failed to load audit logs' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);
    if (!canAccessAdminDashboard(authCtx.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Studio access required' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      action?: string;
      targetType?: string;
      targetId?: string;
      details?: Record<string, unknown>;
    };

    const action = body.action?.trim();
    const targetType = body.targetType?.trim();
    const targetId = body.targetId?.trim();

    if (!action || !targetType || !targetId) {
      return NextResponse.json(
        { error: 'Missing required audit fields (action, targetType, targetId)' },
        { status: 400 }
      );
    }

    // Actor identity and role are ALWAYS derived from verified Firebase token + PostgreSQL user row
    const entry = await recordAdminAuditLogDb({
      actorUid: authCtx.uid,
      actorRole: authCtx.role,
      action,
      targetType,
      targetId,
      details: body.details && typeof body.details === 'object' ? body.details : {},
    });

    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[POST /api/admin/audit]', err);
    return NextResponse.json({ error: 'Failed to record audit log' }, { status: 500 });
  }
}
