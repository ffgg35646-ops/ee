import { randomBytes } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { getInstallmentSettings } from '@/lib/installment-settings';
import { ensureDefaultProducts, findStoredProduct, getStoredProductStorage } from '@/lib/catalog';
import { formatOrderForAdmin, makeOrderNumber, type StoreOrder } from '@/lib/orders';
import { ensureTelegramIndexes, sendTelegramMessage, statusInlineKeyboard } from '@/lib/telegram';
import { getTelegramRuntimeSettings } from '@/lib/telegram-settings';
import { findActiveDiscountByCode, findApplicableDiscounts, type DiscountLine } from '@/lib/discounts';
import { normalizeCustomerContactFields } from '@/lib/customer-contact-fields';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type CheckoutBody = {
  submissionId?: string;
  reviewToken?: string;
  fullName?: string;
  phone?: string;
  idNumber?: string;
  contactFields?: Array<{ id?: string; value?: string }>;
  city?: string;
  addressDetails?: string;
  neighborhood?: string;
  street?: string;
  building?: string;
  notes?: string;
  installment?: 'yes' | 'no';
  installmentDownPayment?: number;
  installmentMonths?: number;
  acceptedPolicies?: boolean;
  warrantyPolicyUpdatedAt?: string;
  discountCode?: string;
  customerNotificationKey?: string;
  items?: Array<{ productId?: string; quantity?: number; color?: string; storage?: string }>;
};

function text(value: unknown, maxLength = 500) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function validPhone(value: string) {
  const normalized = value
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
  return /^05[0-9]{8}$/.test(normalized) ? normalized : '';
}
function validEmail(value: string) {
  if (!value) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

async function notifyAdminForOrder(db: Awaited<ReturnType<typeof getDb>>, order: StoreOrder): Promise<boolean> {
  let claimed = false;
  const orders = db.collection<StoreOrder & {
    telegramNotificationSent?: boolean;
    adminNotificationClaimedAt?: Date;
    adminNotificationLastError?: string;
  }>('orders');

  try {
    const telegramSettings = await getTelegramRuntimeSettings(db);
    if (!telegramSettings.botToken || telegramSettings.adminIds.length === 0) return false;

    // Claim the notification atomically so duplicate checkout submissions cannot
    // send the same initial order to Telegram more than once.
    const claimedAt = new Date();
    const claim = await orders.updateOne(
      {
        _id: order._id,
        telegramNotificationSent: { $ne: true },
        $or: [
          { adminNotificationClaimedAt: { $exists: false } },
          { adminNotificationClaimedAt: { $lt: new Date(Date.now() - 60_000) } }
        ]
      },
      { $set: { adminNotificationClaimedAt: claimedAt } }
    );
    if (claim.modifiedCount !== 1) return false;
    claimed = true;

    const message = [
      '🆕 طلب جديد — تم تأكيد بيانات التواصل، وبانتظار استكمال الدفع',
      '',
      formatOrderForAdmin(order)
    ].join('\n');

    const results = await Promise.allSettled(
      telegramSettings.adminIds.map((adminId) =>
        sendTelegramMessage(
          adminId,
          message,
          { reply_markup: statusInlineKeyboard(order._id.toHexString(), order.status) },
          telegramSettings.botToken
        )
      )
    );
    const notificationSent = results.some((result) => result.status === 'fulfilled');

    if (!notificationSent) {
      await orders.updateOne(
        { _id: order._id },
        { $unset: { adminNotificationClaimedAt: '' } }
      );
      claimed = false;
      return false;
    }

    const notifiedAt = new Date();
    await orders.updateOne(
      { _id: order._id },
      {
        $set: {
          adminNotificationSentAt: notifiedAt,
          telegramNotificationSent: true,
          telegramNotifiedAt: notifiedAt
        },
        $unset: {
          adminNotificationClaimedAt: '',
          adminNotificationLastError: ''
        }
      }
    );
    claimed = false;
    return true;
  } catch (error) {
    if (claimed) {
      try {
        await orders.updateOne(
          { _id: order._id },
          { $unset: { adminNotificationClaimedAt: '' } }
        );
      } catch {}
    }
    console.error('Initial admin order notification failed:', error instanceof Error ? error.message : 'Unknown error');
    return false;
  }
}

const CUSTOMER_BROWSER_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get('key');
  const email = request.nextUrl.searchParams.get('email')?.trim() || '';
  const noStore = { 'cache-control': 'no-store, max-age=0' };
  if (!key || !CUSTOMER_BROWSER_KEY_PATTERN.test(key)) {
    return NextResponse.json({ ok: false, error: 'مفتاح المتصفح غير صالح.' }, { status: 400, headers: noStore });
  }
  if (!email || !validEmail(email)) {
    return NextResponse.json({ ok: false, error: 'اكتب بريدًا إلكترونيًا صحيحًا للبحث عن طلباتك.' }, { status: 400, headers: noStore });
  }

  try {
    const db = await getDb();
    const savedOrders = await db.collection<StoreOrder>('orders')
      .find({
        source: 'website',
        customerNotificationKey: key,
        $expr: { $eq: [{ $toLower: { $ifNull: ['$customer.email', ''] } }, email.toLowerCase()] }
      })
      .sort({ createdAt: -1 })
      .toArray();

    return NextResponse.json({
      ok: true,
      orders: savedOrders.map((order) => ({
        id: order._id.toHexString(),
        orderNumber: order.orderNumber,
        createdAt: new Date(order.createdAt).toISOString(),
        status: order.status,
        paymentStatus: order.paymentStatus,
        installment: order.installment === true,
        installmentDownPayment: order.installmentDownPayment ?? null,
        installmentMonths: order.installmentMonths ?? null,
        notes: order.notes || '',
        cancellationReason: order.cancellationReason || '',
        customerName: order.customer?.name || '',
        customerPhone: order.customer?.phone || '',
        customerAddress: order.customer?.address || '',
        items: (order.items || []).map((item) => ({
          name: item.name,
          quantity: item.quantity,
          ...(typeof item.unitPrice === 'number' ? { unitPrice: item.unitPrice } : {}),
          ...(item.color ? { color: item.color } : {}),
          ...(item.storage ? { storage: item.storage } : {})
        })),
        total: Number(order.total || 0),
        subtotal: Number(order.subtotal ?? order.total ?? 0),
        discountAmount: Number(order.discountAmount || 0),
        discountCode: order.discountCode || '',
        discountPercent: Number(order.discountPercent || 0),
        currency: order.currency || 'SAR'
      }))
    }, { headers: noStore });
  } catch (error) {
    console.error('Customer order history read failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ ok: false, error: 'تعذر تحميل تاريخ الطلبات حاليًا.' }, { status: 500, headers: noStore });
  }
}
export async function POST(request: NextRequest) {
  let body: CheckoutBody;
  try {
    body = await request.json() as CheckoutBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'بيانات الطلب غير صالحة.' }, { status: 400 });
  }

  const submissionId = text(body.submissionId, 80);
  const reviewToken = text(body.reviewToken, 120);
  if (reviewToken && !/^[a-f0-9-]{36}$/i.test(reviewToken)) {
    return NextResponse.json({ ok: false, error: 'رابط التقييم غير صالح. حدّث الصفحة وحاول مرة أخرى.' }, { status: 400 });
  }
  if (!/^[0-9a-f-]{36}$/i.test(submissionId)) {
    return NextResponse.json({ ok: false, error: 'معرّف الطلب غير صالح. حدّث الصفحة وحاول مرة أخرى.' }, { status: 400 });
  }

  const customerNotificationKey = text(body.customerNotificationKey, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(customerNotificationKey)) {
    return NextResponse.json({ ok: false, error: 'تعذر تفعيل إشعارات المتصفح. حدّث الصفحة وحاول مرة أخرى.' }, { status: 400 });
  }

  const fullName = text(body.fullName, 120);
  const phoneInput = text(body.phone, 32);
  const phone = validPhone(phoneInput);
  const idNumber = text(body.idNumber, 20)
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[^0-9]/g, '');
  const city = text(body.city, 120);
  const addressDetails = text(body.addressDetails || [body.neighborhood, body.street, body.building].filter(Boolean).join('، '), 500);
  const notes = text(body.notes, 1000);
  const installment = body.installment === 'yes';
  const installmentDownPayment = Number(body.installmentDownPayment);
  const installmentMonths = Number(body.installmentMonths);
  const acceptedPolicies = body.acceptedPolicies === true;
  const warrantyPolicyUpdatedAt = text(body.warrantyPolicyUpdatedAt, 40);

  if (phoneInput && !phone) return NextResponse.json({ ok: false, error: 'رقم الجوال السعودي غير صحيح.' }, { status: 400 });
  if (!acceptedPolicies) return NextResponse.json({ ok: false, error: 'الموافقة على سياسة المتجر مطلوبة.' }, { status: 400 });
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
    return NextResponse.json({ ok: false, error: 'قائمة المنتجات غير صالحة.' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const contactSettings = await db.collection<{ _id: string; fields?: unknown }>('store_settings').findOne({ _id: 'customer-contact' });
    const configuredContactFields = normalizeCustomerContactFields(contactSettings?.fields);
    const idNumberField = configuredContactFields.find((field) => field.id === 'idNumber');
    const fullNameField = configuredContactFields.find((field) => field.id === 'fullName');
    const phoneField = configuredContactFields.find((field) => field.id === 'phone');
    const addressField = configuredContactFields.find((field) => field.id === 'address');
    if (fullNameField?.required && fullName.length < 2) return NextResponse.json({ ok: false, error: 'أكمل خانة ' + fullNameField.label + '.' }, { status: 400 });
    if (phoneField?.required && !phone) return NextResponse.json({ ok: false, error: 'أكمل خانة ' + phoneField.label + '.' }, { status: 400 });
    if (addressField?.required && !addressDetails) return NextResponse.json({ ok: false, error: 'أكمل خانة ' + addressField.label + '.' }, { status: 400 });
    const validIdNumber = /^[12][0-9]{9}$/.test(idNumber);
    if (idNumberField && ((idNumberField.required && !validIdNumber) || (idNumber && !validIdNumber))) {
      return NextResponse.json({ ok: false, error: 'من فضلك عدّل رقم الهوية فقط.' }, { status: 400 });
    }
    const submittedContactFields = Array.isArray(body.contactFields) ? body.contactFields : [];
    const savedContactFields = configuredContactFields.map((field) => ({
      id: field.id,
      label: field.label,
      value: field.id === 'fullName'
        ? fullName
        : field.id === 'phone'
          ? phone
          : field.id === 'idNumber'
            ? idNumber
            : field.id === 'address' ? addressDetails : text(submittedContactFields.find((item) => text(item?.id, 64) === field.id)?.value, 500)
    }));
    if (savedContactFields.some((field) => configuredContactFields.find((item) => item.id === field.id)?.required && !field.value)) {
      return NextResponse.json({ ok: false, error: 'أكمل بيانات التواصل المطلوبة.' }, { status: 400 });
    }
    const storedContactFields = savedContactFields.filter((field) => field.value);
    if (installment) {
      const settings = await getInstallmentSettings(db);
      if (!settings.enabled || !settings.downPayments.includes(installmentDownPayment) || !settings.months.includes(installmentMonths)) {
        return NextResponse.json({ ok: false, error: 'اختر الدفعة المقدمة ومدة التقسيط من الخيارات المتاحة حاليًا.' }, { status: 400 });
      }
    }
    await ensureTelegramIndexes(db);
    await ensureDefaultProducts(db);
    const orders = db.collection<StoreOrder>('orders');
    const warrantyPolicy = await db.collection<{ _id: string; content?: string; updatedAt?: Date }>('store_pages')
      .findOne({ _id: 'warranty' });
    const warrantyPolicyContent = typeof warrantyPolicy?.content === 'string' ? warrantyPolicy.content.trim() : '';
    const currentWarrantyPolicyUpdatedAt = warrantyPolicy?.updatedAt instanceof Date
      ? warrantyPolicy.updatedAt.toISOString()
      : '';
    if (!warrantyPolicyContent || !currentWarrantyPolicyUpdatedAt) {
      return NextResponse.json({ ok: false, error: 'الإدارة لم تنشر سياسة الضمان بعد، ولا يمكن إكمال الطلب حاليًا.' }, { status: 409 });
    }
    if (!acceptedPolicies) {
      return NextResponse.json({ ok: false, error: 'يجب الموافقة على سياسة الضمان قبل إكمال الطلب.' }, { status: 400 });
    }
    if (!warrantyPolicyUpdatedAt || warrantyPolicyUpdatedAt !== currentWarrantyPolicyUpdatedAt) {
      return NextResponse.json({ ok: false, error: 'تم تحديث سياسة الضمان. افتحها مرة أخرى ووافق على النسخة الحالية.' }, { status: 409 });
    }

    const previous = await orders.findOne({ checkoutRequestId: submissionId });
    if (previous) {
      await orders.updateOne({ _id: previous._id }, { $set: { customerNotificationKey } });
      const notificationSent = previous.telegramNotificationSent === true
        ? true
        : await notifyAdminForOrder(db, previous);
      return NextResponse.json({
        ok: true,
        orderId: previous._id.toHexString(),
        orderNumber: previous.orderNumber,
        total: Number(previous.total || 0),
        subtotal: Number(previous.subtotal ?? previous.total ?? 0),
        discountAmount: Number(previous.discountAmount || 0),
        discountCode: previous.discountCode || '',
        discountPercent: Number(previous.discountPercent || 0),
        currency: previous.currency || 'SAR',
        notificationSent,
        duplicate: true
      });
    }

    const orderItems: StoreOrder['items'] = [];
    const discountLines: DiscountLine[] = [];
    const discountCode = text(body.discountCode, 64).toUpperCase();
    for (const line of body.items) {
      const productId = text(line?.productId, 100);
      const quantity = Number(line?.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        return NextResponse.json({ ok: false, error: 'أحد المنتجات أو الكميات غير صالح.' }, { status: 400 });
      }

      const selectedColor = text(line?.color, 60);
      const selectedStorage = text(line?.storage, 60);
      const stored = await findStoredProduct(db, productId);
      const storage = stored ? getStoredProductStorage(stored) : null;
      if (selectedColor && !stored?.colors?.includes(selectedColor)) {
        return NextResponse.json({ ok: false, error: 'اللون المختار غير متاح لهذا المنتج. حدّث السلة واختر لونًا متاحًا.' }, { status: 400 });
      }
      if (selectedStorage && !storage?.storageOptions.includes(selectedStorage)) {
        return NextResponse.json({ ok: false, error: 'مساحة التخزين المختارة غير متاحة لهذا المنتج. حدّث السلة واختر مساحة متاحة.' }, { status: 400 });
      }

      const storagePrice = selectedStorage ? storage?.storagePrices[selectedStorage] : undefined;
      const unitPrice = typeof storagePrice === 'number' && Number.isFinite(storagePrice) && storagePrice > 0
        ? storagePrice
        : stored?.price;
      if (!stored || !Number.isFinite(unitPrice) || Number(unitPrice) <= 0) {
        return NextResponse.json({ ok: false, error: 'أحد المنتجات لم يعد متاحًا. حدّث الصفحة وحاول مرة أخرى.' }, { status: 400 });
      }

      discountLines.push({ productId, lineTotal: Number(unitPrice) * quantity });

      const existing = orderItems.find((item) =>
        item.productId === productId &&
        item.name === stored.name &&
        item.unitPrice === unitPrice &&
        (item.color || '') === selectedColor &&
        (item.storage || '') === selectedStorage
      );
      if (existing) existing.quantity += quantity;
      else orderItems.push({
        productId,
        name: stored.name,
        quantity,
        unitPrice: Number(unitPrice),
        ...(selectedColor ? { color: selectedColor } : {}),
        ...(selectedStorage ? { storage: selectedStorage } : {})
      });
    }

    const rawSubtotal = orderItems.reduce((sum, item) => sum + Number(item.unitPrice || 0) * item.quantity, 0);
    const subtotal = Math.round((rawSubtotal + Number.EPSILON) * 100) / 100;
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      return NextResponse.json({ ok: false, error: 'تعذر حساب إجمالي الطلب.' }, { status: 400 });
    }
    const discountQuote = discountCode
      ? (discountCode.includes(',')
        ? await findApplicableDiscounts(db, discountLines)
        : await findActiveDiscountByCode(db, discountCode, discountLines))
      : null;
    if (discountCode && !discountQuote) {
      return NextResponse.json({ ok: false, error: 'الخصم لم يعد متاحًا أو لا ينطبق على منتجات السلة. حدّث الصفحة وحاول مرة أخرى.' }, { status: 409 });
    }
    const discountList = discountQuote
      ? ('discounts' in discountQuote ? discountQuote.discounts : [discountQuote])
      : [];
    const primaryDiscount = discountList[0];
    const discountAmount = discountQuote?.discountAmount || 0;
    const total = discountQuote?.total ?? subtotal;

    const now = new Date();
    const _id = new ObjectId();
    let orderNumber = '';
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const candidate = makeOrderNumber();
      const existingNumber = await orders.findOne({ orderNumber: candidate });
      if (!existingNumber) {
        orderNumber = candidate;
        break;
      }
    }
    if (!orderNumber) {
      throw new Error('تعذر إنشاء رقم طلب قصير وفريد حاليًا.');
    }

    const order: StoreOrder & {
      checkoutRequestId: string;
      acceptedPoliciesAt: Date;
      acceptedWarrantyPolicyAt: Date;
      acceptedWarrantyPolicyUpdatedAt: string;
      acceptedWarrantyPolicyContent: string;
      adminSeenAt: null;
      customerNotificationKey: string;
      reviewToken?: string;
    } = {
      _id,
      orderNumber,
      checkoutRequestId: submissionId,
      ...(reviewToken ? { reviewToken } : {}),
      customerNotificationKey,
      source: 'website',
      customer: {
        name: fullName,
        phone,
        ...(idNumberField ? { idNumber } : {}),
        ...(storedContactFields.length ? { contactFields: storedContactFields } : {}),
        address: [city, addressDetails].filter(Boolean).join('، ')
      },
      items: orderItems,
      subtotal,
      ...(discountQuote && primaryDiscount ? {
        discountId: primaryDiscount.id,
        discountCode: discountList.map((discount) => discount.code).join(', '),
        discountPercent: discountList.length === 1 ? primaryDiscount.discountPercent : 0,
        discountType: discountList.length > 1 ? 'multiple' : primaryDiscount.discountType,
        discountValue: discountList.length === 1 ? primaryDiscount.discountValue : discountAmount,
        discountAmount,
        discounts: discountList.map((discount) => ({
          id: discount.id,
          code: discount.code,
          discountType: discount.discountType,
          discountValue: discount.discountValue,
          discountPercent: discount.discountPercent,
          eligibleSubtotal: discount.eligibleSubtotal,
          discountAmount: discount.discountAmount,
          scope: discount.scope
        }))
      } : {}),
      total,
      currency: 'SAR',
      status: 'new',
      paymentStatus: 'pending',
      installment,
      ...(!installment ? { receiptToken: randomBytes(24).toString('hex') } : {}),
      ...(!installment ? { saleInvoiceToken: randomBytes(24).toString('hex') } : {}),
      adminOrderToken: randomBytes(24).toString('hex'),
      ...(installment ? { installmentInvoiceToken: randomBytes(24).toString('hex') } : {}),
      ...(installment ? { installmentContractToken: randomBytes(24).toString('hex') } : {}),
      ...(installment ? { installmentDownPayment, installmentMonths, installmentModel: 'remaining-balance' as const } : {}),
      createdAt: now,
      updatedAt: now,
      adminSeenAt: null,
      acceptedPoliciesAt: now,
      acceptedWarrantyPolicyAt: now,
      acceptedWarrantyPolicyUpdatedAt: currentWarrantyPolicyUpdatedAt,
      acceptedWarrantyPolicyContent: warrantyPolicyContent,
      telegramNotificationSent: false,
      ...(notes ? { notes } : {})
    };

    await orders.insertOne(order);
    // Notify administrators as soon as contact details and the order are saved.
    // The customer's cart and payment flow are intentionally left untouched.
    const notificationSent = await notifyAdminForOrder(db, order);

    return NextResponse.json({
      ok: true,
      orderId: _id.toHexString(),
      orderNumber: order.orderNumber,
      total: order.total,
      subtotal: order.subtotal,
      discountAmount: order.discountAmount || 0,
      discountCode: order.discountCode || '',
      discountPercent: order.discountPercent || 0,
      discountType: order.discountType || '',
      currency: order.currency,
      notificationSent,
      message: 'تم حفظ الطلب بنجاح.'
    }, { status: 201 });
  } catch (error) {
    console.error('Create order failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({
      ok: false,
      error: 'تعذر حفظ الطلب حاليًا. تحقق من إعدادات قاعدة البيانات والبوت ثم حاول مرة أخرى.'
    }, { status: 500 });
  }
}
