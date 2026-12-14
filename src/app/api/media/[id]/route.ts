import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/db/index';
import { mediaAssets } from '@/db/schema';

export const dynamic = 'force-dynamic';

const SAFE_ID_PATTERN = /^m_[a-z0-9_]{6,50}$/i;

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cleanId = (id || '').trim();
    if (!SAFE_ID_PATTERN.test(cleanId)) {
      return new NextResponse('Not found', { status: 404 });
    }

    const etag = `"${cleanId}"`;
    if (req.headers.get('if-none-match') === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }

    const rows = await db
      .select({
        mimeType: mediaAssets.mimeType,
        dataBase64: mediaAssets.dataBase64,
      })
      .from(mediaAssets)
      .where(eq(mediaAssets.id, cleanId))
      .limit(1);

    const asset = rows[0];
    if (!asset) {
      return new NextResponse('Not found', { status: 404 });
    }

    const buffer = Buffer.from(asset.dataBase64, 'base64');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': asset.mimeType || 'image/webp',
        'Content-Length': String(buffer.byteLength),
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('[GET /api/media/[id]]', err);
    return new NextResponse('Failed to load media', { status: 500 });
  }
}
