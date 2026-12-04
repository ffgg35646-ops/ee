import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { findStoredProduct, getStoredProductStorage } from '@/lib/catalog';
import { findApplicableDiscounts, type DiscountLine } from '@/lib/discounts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store, max-age=0, must-revalidate' };

function text(value: unknown, maxLength = 120) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== request.headers.get('host')) {
        return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 403, headers: NO_STORE });
      }
    } catch {
      return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 403, headers: NO_STORE });
    }
  }

  try {
    const body = await request.json() as { items?: Array<{ productId?: string; quantity?: number; storage?: string }> };
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
      return NextResponse.json({ available: false }, { headers: NO_STORE });
    }

    const db = await getDb();
    const lines: DiscountLine[] = [];
    for (const item of body.items) {
      const productId = text(item?.productId, 100);
      const quantity = Number(item?.quantity);
      if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        return NextResponse.json({ available: false }, { headers: NO_STORE });
      }

      const stored = await findStoredProduct(db, productId);
      if (!stored) return NextResponse.json({ available: false }, { headers: NO_STORE });
      const selectedStorage = text(item?.storage, 60);
      const storage = getStoredProductStorage(stored);
      if (selectedStorage && !storage?.storageOptions.includes(selectedStorage)) {
        return NextResponse.json({ available: false }, { headers: NO_STORE });
      }
      const storagePrice = selectedStorage ? storage?.storagePrices[selectedStorage] : undefined;
      const unitPrice = typeof storagePrice === 'number' && Number.isFinite(storagePrice) && storagePrice > 0
        ? storagePrice
        : stored.price;
      if (!Number.isFinite(unitPrice) || Number(unitPrice) <= 0) {
        return NextResponse.json({ available: false }, { headers: NO_STORE });
      }
      lines.push({ productId, lineTotal: Number(unitPrice) * quantity });
    }

    const quote = await findApplicableDiscounts(db, lines);
    if (!quote) {
      return NextResponse.json({ available: false }, { headers: NO_STORE });
    }
    const primary = quote.discounts[0];
    return NextResponse.json({ available: true, discount: { ...quote, id: primary.id, code: quote.discounts.map((item) => item.code).join(', '), discountPercent: quote.discounts.length === 1 ? primary.discountPercent : 0, discountType: quote.discounts.length > 1 ? 'multiple' : primary.discountType, discountValue: quote.discounts.length === 1 ? primary.discountValue : quote.discountAmount, scope: quote.discounts.length === 1 ? primary.scope : 'products' } }, { headers: NO_STORE });
  } catch (error) {
    console.error('Discount quote failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ available: false }, { status: 503, headers: NO_STORE });
  }
}
