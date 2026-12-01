import { randomBytes } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { getInstallmentSettings } from '@/lib/installment-settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type InstallmentBody = {
  orderId?: string;
  submissionId?: string;
  reviewToken?: string;
  installment?: 'yes' | 'no';
  installmentDownPayment?: number | null;
  installmentMonths?: number | null;
};

export async function POST(request: NextRequest) {
  let body: InstallmentBody;
  try {
    body = await request.json() as InstallmentBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'بيانات التقسيط غير صالحة.' }, { status: 400 });
  }

  const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
  const submissionId = typeof body.submissionId === 'string' ? body.submissionId.trim() : '';
  const reviewToken = typeof body.reviewToken === 'string' ? body.reviewToken.trim() : '';
  const installment = body.installment === 'yes' ? 'yes' : 'no';
  const downPayment = Number(body.installmentDownPayment);
  const months = Number(body.installmentMonths);

  if (!/^[a-f0-9]{24}$/i.test(orderId) || !UUID_PATTERN.test(submissionId) || !UUID_PATTERN.test(reviewToken)) {
    return NextResponse.json({ ok: false, error: 'تعذر التحقق من الطلب.' }, { status: 400 });
  }
  try {
    const db = await getDb();
    if (installment === 'yes') {
      const settings = await getInstallmentSettings(db);
      if (!settings.enabled || !settings.months.includes(months) || !settings.downPayments.includes(downPayment)) {
        return NextResponse.json({ ok: false, error: 'خيار التقسيط المحدد لم يعد متاحًا. حدّث الصفحة واختر من الخيارات الحالية.' }, { status: 400 });
      }
    }
    const orders = db.collection('orders');
    const filter = {
      _id: new ObjectId(orderId),
      source: 'website',
      checkoutRequestId: submissionId,
      reviewToken
    };
    const order = await orders.findOne(filter, { projection: { installmentInvoiceToken: 1, installmentContractToken: 1, paymentStatus: 1, total: 1 } });
    if (!order) {
      return NextResponse.json({ ok: false, error: 'لم يتم العثور على الطلب أو تعذر التحقق من ملكيته.' }, { status: 404 });
    }
    if (order.paymentStatus && order.paymentStatus !== 'pending') {
      return NextResponse.json({ ok: false, error: 'لا يمكن تغيير التقسيط بعد بدء معالجة الدفع.' }, { status: 409 });
    }
    if (installment === 'yes' && (!Number.isFinite(Number(order.total)) || downPayment >= Number(order.total))) {
      return NextResponse.json({ ok: false, error: 'يجب أن تكون الدفعة المقدمة أقل من إجمالي الطلب.' }, { status: 400 });
    }

    const installmentInvoiceToken = installment === 'yes'
      ? (order.installmentInvoiceToken || randomBytes(24).toString('hex'))
      : '';
    const installmentContractToken = installment === 'yes'
      ? (order.installmentContractToken || randomBytes(24).toString('hex'))
      : '';

    await orders.updateOne(filter, {
      $set: {
        installment: installment === 'yes',
        installmentDownPayment: installment === 'yes' ? downPayment : null,
        installmentMonths: installment === 'yes' ? months : null,
        ...(installment === 'yes' ? {
          installmentInvoiceToken,
          installmentContractToken
        } : {}),
        updatedAt: new Date()
      }
    });

    return NextResponse.json({
      ok: true,
      installmentInvoiceToken,
      installmentContractToken
    });
  } catch (error) {
    console.error('Saving order installment selection failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ ok: false, error: 'تعذر حفظ اختيار التقسيط حاليًا.' }, { status: 500 });
  }
}
