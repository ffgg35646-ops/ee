import { NextResponse } from 'next/server';
import { getCachedStorefrontBanners } from '@/lib/storefront-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const noStore = { 'cache-control': 'no-store, max-age=0' };
  const banners = await getCachedStorefrontBanners();
  if (!banners) return NextResponse.json({ error: 'تعذر تحميل صور السلايدر الحالية.' }, { status: 503, headers: noStore });
  return NextResponse.json({ banners: banners.storeBanners, managed: true }, { headers: noStore });
}
