import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { db } from '@/db/index';
import { mediaAssets } from '@/db/schema';
import { AuthError, verifyRequestAuth } from '@/lib/server-auth';
import { checkRateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const ALLOWED_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const MAX_BINARY_BYTES = 220 * 1024; // Hard cap: 220 KB (client targets <= 140 KB WebP)

function parseDataUrl(raw: string): { mimeType: string; base64: string } | null {
  const match = raw.match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

export async function POST(req: Request) {
  try {
    const authCtx = await verifyRequestAuth(req);

    const limit = checkRateLimit(`media_upload:${authCtx.uid}`, 20, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: `Too many uploads. Please wait ${limit.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json()) as {
      dataUrl?: unknown;
      width?: unknown;
      height?: unknown;
    };

    if (typeof body.dataUrl !== 'string' || body.dataUrl.length === 0) {
      return NextResponse.json({ error: 'Image payload is required.' }, { status: 400 });
    }

    if (body.dataUrl.length > 320_000) {
      return NextResponse.json(
        { error: 'Image exceeds the 220 KB server limit. Please compress or crop further.' },
        { status: 413 }
      );
    }

    const parsed = parseDataUrl(body.dataUrl.trim());
    if (!parsed || !ALLOWED_MIME_TYPES.has(parsed.mimeType)) {
      return NextResponse.json(
        { error: 'Only WebP, JPEG, and PNG images are accepted.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(parsed.base64, 'base64');
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_BINARY_BYTES) {
      return NextResponse.json(
        { error: 'Image exceeds maximum allowed size (220 KB).' },
        { status: 413 }
      );
    }

    const width =
      typeof body.width === 'number' && Number.isFinite(body.width)
        ? Math.max(0, Math.min(4096, Math.round(body.width)))
        : 0;
    const height =
      typeof body.height === 'number' && Number.isFinite(body.height)
        ? Math.max(0, Math.min(4096, Math.round(body.height)))
        : 0;

    const id = `m_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;

    await db.insert(mediaAssets).values({
      id,
      ownerUid: authCtx.uid,
      mimeType: parsed.mimeType,
      byteSize: buffer.byteLength,
      width,
      height,
      dataBase64: parsed.base64,
    });

    return NextResponse.json(
      {
        data: {
          id,
          url: `/api/media/${id}`,
          mimeType: parsed.mimeType,
          byteSize: buffer.byteLength,
          width,
          height,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[POST /api/media]', err);
    return NextResponse.json({ error: 'Failed to store uploaded image.' }, { status: 500 });
  }
}
