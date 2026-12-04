import { ObjectId, type Document } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { getTelegramRuntimeSettings } from '@/lib/telegram-settings';
import { sendTelegramMessage } from '@/lib/telegram';
import type { StoreOrder } from '@/lib/orders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store, max-age=0, must-revalidate' };
const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUEST_COOLDOWN_MS = 15 * 60 * 1000;

type PasswordResetRequest = Document & {
  orderId: string;
  orderNumber: string;
  customerNotificationKey: string;
  customerName: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: Date;
  updatedAt: Date;
  telegramNotificationSent?: boolean;
  telegramNotificationSentAt?: Date;
};

function jsonError(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
}

async function notifyPasswordResetAdmins(
  db: Awaited<ReturnType<typeof getDb>>,
  resetRequest: Pick<PasswordResetRequest, 'customerName' | 'orderNumber'>
) {
  const settings = await getTelegramRuntimeSettings(db);
  const adminIds = settings.adminIds.filter((id) => /^\\d{5,20}$/.test(id));

  if (!settings.botToken) {
    throw new Error('Telegram bot token is not configured.');
  }
  if (!adminIds.length) {
    throw new Error('No Telegram admins are linked in store settings.');
  }

  const message = [
    'طلب كلمة سر جديدة',
    '',
    'العميل: ' + (resetRequest.customerName || 'غير مسجل'),
    'رقم الطلب: ' + resetRequest.orderNumber,
    'الحالة: يحتاج إلى كلمة سر جديدة.'
  ].join('\\n');

  await Promise.all(
    adminIds.map((adminId) =>
      sendTelegramMessage(adminId, message, {}, settings.botToken)
    )
  );
}

export async function POST(request: NextRequest) {
  let body: { orderId?: unknown; customerNotificationKey?: unknown };

  try {
    body = await request.json() as typeof body;
  } catch {
    return jsonError('بيانات الطلب غير صالحة.', 400);
  }

  const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
  const customerNotificationKey =
    typeof body.customerNotificationKey === 'string'
      ? body.customerNotificationKey.trim()
      : '';

  if (
    !ObjectId.isValid(orderId) ||
    new ObjectId(orderId).toHexString() !== orderId.toLowerCase()
  ) {
    return jsonError('رقم الطلب غير صالح.', 400);
  }

  if (!KEY_PATTERN.test(customerNotificationKey)) {
    return jsonError('تعذر التحقق من جلسة الطلب.', 400);
  }

  try {
    const db = await getDb();
    const order = await db.collection<StoreOrder>('orders').findOne(
      {
        _id: new ObjectId(orderId),
        source: 'website',
        customerNotificationKey
      },
      {
        projection: {
          _id: 1,
          orderNumber: 1,
          'customer.name': 1
        }
      }
    );

    if (!order) {
      // Keep the response generic so the endpoint does not disclose order existence.
      return jsonError('تعذر التحقق من الطلب. حدّث الصفحة وحاول مرة أخرى.', 404);
    }

    const requests = db.collection<PasswordResetRequest>('password_reset_requests');

    const pendingRequest = await requests.findOne({
      orderId,
      customerNotificationKey,
      status: 'pending'
    });

    if (pendingRequest) {
      if (pendingRequest.telegramNotificationSent !== true) {
        try {
          await notifyPasswordResetAdmins(db, pendingRequest);
          await requests.updateOne(
            { _id: pendingRequest._id },
            { $set: { telegramNotificationSent: true, telegramNotificationSentAt: new Date(), updatedAt: new Date() } }
          );
        } catch (error) {
          console.error(
            'Password reset admin Telegram notification failed:',
            error instanceof Error ? error.message : 'Unknown error'
          );
          return jsonError('تعذر إرسال إشعار الإدارة حاليًا. حاول مرة أخرى.', 503);
        }
      }

      return NextResponse.json(
        {
          ok: true,
          alreadyRequested: true,
          message: 'طلبك قيد المراجعة بالفعل.'
        },
        { headers: NO_STORE }
      );
    }

    const now = new Date();
    const recentRequest = await requests.findOne({
      orderId,
      customerNotificationKey,
      requestedAt: { $gte: new Date(now.getTime() - REQUEST_COOLDOWN_MS) }
    });

    if (recentRequest) {
      return jsonError('تم إرسال طلب مؤخرًا. انتظر قليلًا قبل المحاولة مرة أخرى.', 429);
    }

    const resetRequest: PasswordResetRequest = {
      orderId,
      orderNumber: String(order.orderNumber || orderId),
      customerNotificationKey,
      customerName:
        typeof order.customer?.name === 'string'
          ? order.customer.name.slice(0, 120)
          : '',
      status: 'pending',
      requestedAt: now,
      updatedAt: now,
      telegramNotificationSent: false
    };
    const inserted = await requests.insertOne(resetRequest);

    try {
      await notifyPasswordResetAdmins(db, resetRequest);
      await requests.updateOne(
        { _id: inserted.insertedId },
        { $set: { telegramNotificationSent: true, telegramNotificationSentAt: new Date(), updatedAt: new Date() } }
      );
    } catch (error) {
      console.error(
        'Password reset admin Telegram notification failed:',
        error instanceof Error ? error.message : 'Unknown error'
      );
      return jsonError('تم تسجيل الطلب، لكن تعذر إرسال إشعار الإدارة. حاول مرة أخرى.', 503);
    }

    return NextResponse.json(
      {
        ok: true,
        alreadyRequested: false,
        message: 'تم تسجيل طلبك بنجاح.'
      },
      { status: 201, headers: NO_STORE }
    );
  } catch (error) {
    console.error(
      'Password reset request creation failed:',
      error instanceof Error ? error.message : 'Unknown error'
    );
    return jsonError('تعذر تسجيل الطلب حاليًا. حاول مرة أخرى لاحقًا.', 500);
  }
}
