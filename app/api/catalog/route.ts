import { NextResponse } from 'next/server';
import { getCachedStorefrontCatalog } from '@/lib/storefront-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const NO_STORE_HEADERS = { 'cache-control': 'no-store, max-age=0, must-revalidate' };

export async function GET() {
  if (!process.env.MONGODB_URI) {
    return NextResponse.json({ error: 'Catalogue database connection failed', categories: [], products: [],
      redCategoryBarIds: null, sources: { categories: 'unavailable', products: 'unavailable' } },
      { status: 503, headers: NO_STORE_HEADERS });
  }
  const snapshot = await getCachedStorefrontCatalog();
  if (!snapshot) {
    return NextResponse.json({ error: 'Catalogue database connection failed', categories: [], products: [],
      redCategoryBarIds: null, sources: { categories: 'unavailable', products: 'unavailable' } },
      { status: 503, headers: NO_STORE_HEADERS });
  }
  return NextResponse.json({
    categories: snapshot.categories.map(({ id, name, description }) => ({ id, name, description })),
    products: snapshot.products,
    redCategoryBarIds: snapshot.redCategoryBarIds,
    sources: { categories: snapshot.categorySource, products: 'database' }
  }, { headers: NO_STORE_HEADERS });
}
