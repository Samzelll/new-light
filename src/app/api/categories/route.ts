import { NextResponse } from 'next/server';
import { listCategoriesDb } from '@/db/repositories';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await listCategoriesDb();
    return NextResponse.json({ data });
  } catch (err) {
    console.error('GET /api/categories error:', err);
    return NextResponse.json({ error: 'Failed to load categories.' }, { status: 500 });
  }
}
