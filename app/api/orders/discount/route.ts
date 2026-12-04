import { ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { findActiveDiscountByCode, type DiscountLine } from '@/lib/discounts';
import type { StoreOrder } from '@/lib/orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { 'cache-control': 'no-store, max-age=0, must-revalidate' };

type ApplyDiscountBody = {
  orderId?: string;
  submissionId?: string;
  reviewToken?: string;
  discountCode?: string;
};

function cleanText(value: unknown, maxLength = 100) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).host !== request.headers.get('host')) {
        return NextResponse.json({ ok: false, error: 'طلب غير صالح.' }, { status: 403, headers: NO_STORE });
      }
    } catch {
      return NextResponse.json({ ok: false, error: 'طلب غير صالح.' }, { status: 403, headers: NO_STORE });
    }
  }

  let body: ApplyDiscountBody;
  try {
    body = await request.json() as ApplyDiscountBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'بيانات كود الخصم غير صالحة.' }, { status: 400, headers: NO_STORE });
  }

  const orderId = cleanText(body.orderId, 32);
  const submissionId = cleanText(body.submissionId, 64);
  const reviewToken = cleanText(body.reviewToken, 64);
  const discountCode = cleanText(body.discountCode, 64).toUpperCase();

  if (!/^[a-f0-9]{24}$/i.test(orderId) || !UUID_PATTERN.test(submissionId) || !UUID_PATTERN.test(reviewToken) || !discountCode) {
    return NextResponse.json({ ok: false, error: 'تعذر التحقق من الطلب أو كود الخصم.' }, { status: 400, headers: NO_STORE });
  }

  try {
    const db = await getDb();
    const filter = {
      _id: new ObjectId(orderId),
      source: 'website' as const,
      checkoutRequestId: submissionId,
      reviewToken
    };
    const orders = db.collection<StoreOrder & { checkoutRequestId?: string; reviewToken?: string }>('orders');
    const order = await orders.findOne(filter);

    if (!order) {
      return NextResponse.json({ ok: false, error: 'لم يتم العثور على الطلب أو تعذر التحقق من ملكيته.' }, { status: 404, headers: NO_STORE });
    }
    if (order.paymentStatus && order.paymentStatus !== 'pending') {
      return NextResponse.json({ ok: false, error: 'لا يمكن تعديل الخصم بعد بدء معالجة الدفع.' }, { status: 409, headers: NO_STORE });
    }
    if (order.paymentMethodSelectedAt) {
      return NextResponse.json({ ok: false, error: 'لا يمكن تعديل الخصم بعد اختيار وسيلة الدفع.' }, { status: 409, headers: NO_STORE });
    }

    const lines: DiscountLine[] = [];
    for (const item of order.items || []) {
      const productId = cleanText(item.productId, 100);
      const quantity = Number(item.quantity);
      const unitPrice = Number(item.unitPrice);
      if (!productId || !Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
        return NextResponse.json({ ok: false, error: 'تعذر التحقق من منتجات الطلب لتطبيق الخصم. أعد إنشاء الطلب من السلة.' }, { status: 409, headers: NO_STORE });
      }
      lines.push({ productId, lineTotal: unitPrice * quantity });
    }

    const quote = await findActiveDiscountByCode(db, discountCode, lines);
    if (!quote) {
      return NextResponse.json({ ok: false, error: 'كود الخصم لم يعد متاحًا أو لا ينطبق على منتجات السلة.' }, { status: 409, headers: NO_STORE });
    }

    await orders.updateOne(filter, {
      $set: {
        subtotal: quote.subtotal,
        total: quote.total,
        discountId: quote.id,
        discountCode: quote.code,
        discountPercent: quote.discountPercent,
        discountType: quote.discountType,
        discountValue: quote.discountValue,
        discountAmount: quote.discountAmount,
        updatedAt: new Date()
      }
    });

    return NextResponse.json({
      ok: true,
      subtotal: quote.subtotal,
      total: quote.total,
      discountId: quote.id,
      discountCode: quote.code,
      discountPercent: quote.discountPercent,
      discountType: quote.discountType,
      discountValue: quote.discountValue,
      discountAmount: quote.discountAmount,
      currency: order.currency || 'SAR'
    }, { headers: NO_STORE });
  } catch (error) {
    console.error('Applying cart2 discount failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ ok: false, error: 'تعذر تطبيق كود الخصم حاليًا.' }, { status: 500, headers: NO_STORE });
  }
}
