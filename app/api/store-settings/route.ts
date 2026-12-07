import { NextResponse } from 'next/server';
import { getCachedStorefrontSettings } from '@/lib/storefront-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const headers = { 'cache-control': 'no-store, max-age=0' };
  if (!process.env.MONGODB_URI) return NextResponse.json({ error: 'Store settings are temporarily unavailable' }, { status: 503, headers });
  const settings = await getCachedStorefrontSettings();
  if (!settings) return NextResponse.json({ error: 'Store settings are temporarily unavailable' }, { status: 503, headers });
  return NextResponse.json(settings, { headers });
}
