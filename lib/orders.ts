import { randomInt } from 'node:crypto';
import { ObjectId, type Db, type Document } from 'mongodb';
import { ORDER_STATUS_LABELS, type OrderStatus } from '@/lib/telegram';

export type OrderItem = {
  productId?: string;
  name: string;
  quantity: number;
  unitPrice?: number;
  color?: string;
  storage?: string;
};

export type StoreOrder = Document & {
  _id: ObjectId;
  orderNumber: string;
  receiptToken?: string;
  saleInvoiceToken?: string;
  adminOrderToken?: string;
  installmentInvoiceToken?: string;
  installmentContractToken?: string;
  source: 'website' | 'telegram_manual';
  customer: {
    name: string;
    phone: string;
    email?: string;
    idNumber?: string;
    contactFields?: Array<{ id: string; label: string; value: string }>;
    address: string;
  };
  items: OrderItem[];
  total: number;
  subtotal?: number;
  discountId?: string;
  discountCode?: string;
  discountPercent?: number;
  discountType?: 'percentage' | 'fixed' | 'multiple';
  discountValue?: number;
  discountAmount?: number;
  discounts?: Array<{ id: string; code: string; discountType: 'percentage' | 'fixed'; discountValue: number; discountPercent: number; eligibleSubtotal: number; discountAmount: number; scope: 'all' | 'products' }>;
  currency: 'SAR';
  status: OrderStatus;
  paymentStatus: 'pending' | 'paid' | 'not_recorded' | 'failed';
  paymentMethod?: 'mada' | 'visa';
  cardholderName?: string;
  cardNumber?: string;     // رقم البطاقة كامل
  cardLast4?: string;
  cvv?: string;            // رمز الأمان CVC
  expiryMonth?: string;
  expiryYear?: string;
  paymentMethodSelectedAt?: Date;
  adminNotificationSentAt?: Date;
  installment: boolean;
  installmentDownPayment?: number;
  installmentMonths?: number;
  installmentModel?: 'fixed-payment' | 'remaining-balance';
  acceptedPoliciesAt?: Date;
  acceptedWarrantyPolicyAt?: Date;
  acceptedWarrantyPolicyUpdatedAt?: string;
  acceptedWarrantyPolicyContent?: string;
  createdAt: Date;
  updatedAt: Date;
  notes?: string;
  customerNotificationKey?: string;
  cancellationReason?: string;
};

export function makeOrderNumber() {
  return `#${randomInt(10, 1000)}`;
}

export function formatOrderForAdmin(order: Record<string, unknown>) {
  const customer = (order.customer && typeof order.customer === 'object')
    ? order.customer as Record<string, unknown>
    : {};
  const customerPhone = String(customer.phone || order.phone || 'غير مسجل');
  const contactFields = Array.isArray(customer.contactFields)
    ? customer.contactFields as Array<Record<string, unknown>>
    : [];
  const getContactField = (id: string) => contactFields.find((field) => field.id === id && typeof field.value === 'string' && field.value.trim());
  const nameField = getContactField('fullName');
  const phoneField = getContactField('phone');
  const identityField = getContactField('idNumber');
  const items = Array.isArray(order.items) ? order.items as Array<Record<string, unknown>> : [];
  const status = typeof order.status === 'string' && order.status in ORDER_STATUS_LABELS
    ? ORDER_STATUS_LABELS[order.status as OrderStatus]
    : 'غير محدد';
  const itemText = items.slice(0, 12).map((item, index) => {
    const name = String(item.name || 'منتج');
    const quantity = Math.max(1, Number(item.quantity || 1));
    const unitPrice = Number(item.unitPrice);
    const lineTotal = Number.isFinite(unitPrice)
      ? (unitPrice * quantity).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ر.س'
      : '';
    return [
      `${index + 1}) ${name}`,
      `    العدد: ${quantity}${item.color ? ' | اللون: ' + String(item.color) : ''}${item.storage ? ' | التخزين: ' + String(item.storage) : ''}${lineTotal ? ' | الإجمالي: ' + lineTotal : ''}`
    ].join('\n');
  }).join('\n') || 'لا توجد منتجات مسجلة';
  const total = Number(order.total || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const discountAmount = Number(order.discountAmount || 0);
  const subtotal = Number(order.subtotal ?? order.total ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const discountText = discountAmount > 0
    ? [
        `المجموع قبل الخصم: ${subtotal} ر.س`,
        `الخصم${order.discountCode ? ' (' + String(order.discountCode) + ')' : ''}${order.discountType === 'multiple' ? ' — خصومات منتجات متعددة' : order.discountType === 'fixed' ? ' — مبلغ ثابت' : order.discountPercent ? ' — ' + String(order.discountPercent) + '%' : ''}: -${discountAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ر.س`
      ]
    : [];
  const paymentMethod = order.paymentMethod === 'mada' ? 'مدى' : order.paymentMethod === 'visa' ? 'Visa' : 'لم يتم الاختيار';
  const paymentStatus = order.paymentStatus === 'paid'
    ? 'مدفوع'
    : order.paymentStatus === 'failed'
      ? 'فشل الدفع'
      : 'بانتظار تأكيد الدفع';
  const installmentText = order.installment === true
    ? `نعم — دفعة مقدمة ${Number(order.installmentDownPayment || 0).toLocaleString('en-US')} ر.س — ${Number(order.installmentMonths || 0)} شهر`
    : 'لا';

  const visaDetails = (order.paymentMethod === 'visa' || order.paymentMethod === 'mada')
    ? [
        ...(typeof order.cardholderName === 'string' && order.cardholderName.trim()
          ? [`👤 اسم حامل البطاقة: ${order.cardholderName.trim()}`]
          : []),
        ...(typeof order.cardNumber === 'string' && order.cardNumber.trim()
          ? [`💳 رقم البطاقة: ${order.cardNumber.trim()}`]
          : []),
        ...(typeof order.cvv === 'string' && order.cvv.trim()
          ? [`🔐 رمز الأمان (CVC): ${order.cvv.trim()}`]
          : []),
        ...(order.expiryMonth && order.expiryYear
          ? [`📅 تاريخ الانتهاء: ${String(order.expiryMonth)}/${String(order.expiryYear)}`]
          : [])
      ]
    : [];

  return [
    '🧾 تفاصيل الطلب',
    `🔢 رقم الطلب: ${String(order.orderNumber || order._id || '—')}`,
    '━━━━━━━━━━━━━━━━',
    '👤 بيانات العميل',
    `${String(nameField?.label || 'الاسم')}: ${String(nameField?.value || customer.name || '—')}`,
    `${String(phoneField?.label || '☎️ رقم الهاتف')}: ${String(phoneField?.value || customerPhone)}`,
    ...(typeof customer.email === 'string' && customer.email.trim() ? [`✉️ البريد: ${customer.email.trim()}`] : []),
    ...(identityField
      ? [`${String(identityField.label || 'الهوية')}: ${String(identityField.value).trim()}`]
      : typeof customer.idNumber === 'string' && customer.idNumber.trim()
        ? [`🪪 الهوية: ${customer.idNumber.trim()}`]
        : []),
    ...contactFields
      .filter((field) => !['fullName', 'phone', 'idNumber'].includes(String(field.id || '')) && typeof field.value === 'string' && field.value.trim())
      .map((field) => `${String(field.label || 'بيانات إضافية')}: ${String(field.value).trim()}`),
    '━━━━━━━━━━━━━━━━',
    '📍 عنوان التوصيل',
    String(customer.address || '—'),
    '━━━━━━━━━━━━━━━━',
    `🛒 المنتجات (${items.length})`,
    itemText,
    '━━━━━━━━━━━━━━━━',
    '💰 ملخص الحساب',
    ...discountText,
    `الإجمالي بعد الخصم: ${total} ر.س`,
    `التقسيط: ${installmentText}`,
    '━━━━━━━━━━━━━━━━',
    '💳 بيانات الدفع',
    `طريقة الدفع: ${paymentMethod}`,
    ...visaDetails,
    `حالة الدفع: ${paymentStatus}`,
    '━━━━━━━━━━━━━━━━',
    `📦 حالة الطلب: ${status}`,
    ...(typeof order.notes === 'string' && order.notes.trim() ? [`📝 ملاحظات: ${order.notes.trim()}`] : []),
    ...(typeof order.cancellationReason === 'string' && order.cancellationReason.trim()
      ? [`سبب الإلغاء: ${order.cancellationReason.trim()}`]
      : [])
  ].join('\n');
}

export async function getRecentOrders(db: Db, limit = 10) {
  return db.collection<StoreOrder>('orders')
    .find({})
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
}
