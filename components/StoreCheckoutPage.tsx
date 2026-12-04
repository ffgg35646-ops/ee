'use client';

import Link from 'next/link';
import styles from '@/app/checkout/checkout.module.css';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import SaudiAddressPicker from './SaudiAddressPicker';
import { parseCartItemKey, useCart } from '@/components/CartProvider';
import { formatPrice, getProductPrice } from '@/lib/products';
import { getCustomerNotificationKey } from '@/lib/customer-notifications-client';
import { DEFAULT_CUSTOMER_CONTACT_FIELDS, normalizeCustomerContactFields, type CustomerContactField } from '@/lib/customer-contact-fields';

type WarrantyPolicy = {
  title: string;
  content: string;
  updatedAt: string | null;
  configured: boolean;
};

type DiscountQuote = {
  id: string;
  code: string;
  discountPercent: number;
  discountType?: 'percentage' | 'fixed' | 'multiple';
  discountValue?: number;
  scope: 'all' | 'products';
  subtotal: number;
  eligibleSubtotal: number;
  discountAmount: number;
  total: number;
};

type DiscountItemInput = { productId: string; quantity: number; storage?: string };

async function requestDiscountQuote(items: DiscountItemInput[]): Promise<DiscountQuote | null> {
  const response = await fetch('/api/discounts/quote', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ items })
  });
  const data = await response.json() as { available?: boolean; discount?: DiscountQuote };
  if (!response.ok) throw new Error('تعذر التحقق من كود الخصم.');
  return data.available && data.discount ? data.discount : null;
}

type CheckoutForm = {
  fullName: string;
  phone: string;
  idNumber: string;
  customFields: Record<string, string>;
  city: string;
  addressDetails: string;
  installment: 'yes' | 'no';
  installmentDownPayment: string;
  installmentMonths: string;
  acceptedPolicies: boolean;
};

const EMPTY_FORM: CheckoutForm = {
  fullName: '',
  phone: '',
  idNumber: '',
  customFields: {},
  city: '',
  addressDetails: '',
  installment: 'no',
  installmentDownPayment: '',
  installmentMonths: '',
  acceptedPolicies: false
};

function normalizeSaudiPhoneDigits(value: string) {
  return value
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
}

function formatSaudiAddress(address?: Record<string, string>, fallback = '') {
  if (!address) return fallback;
  const parts = [
    address.country,
    address.state,
    address.city || address.town || address.village || address.municipality,
    address.suburb || address.neighbourhood || address.city_district || address.district,
    address.road || address.pedestrian || address.residential,
    address.house_number ? `مبنى ${address.house_number}` : '',
    address.postcode ? `الرمز البريدي ${address.postcode}` : ''
  ].filter((part): part is string => Boolean(part?.trim()));
  return [...new Set(parts)].join('، ') || fallback;
}

function sanitizeSaudiPhoneInput(value: string) {
  return normalizeSaudiPhoneDigits(value).replace(/[^0-9]/g, '').slice(0, 10);
}

async function requestWarrantyPolicy(): Promise<WarrantyPolicy> {
  const response = await fetch('/api/store-content', { cache: 'no-store' });
  if (!response.ok) throw new Error('تعذر تحميل سياسة الضمان.');
  const data = await response.json() as {
    pages?: Array<{ key: string; title: string; content: string; updatedAt: string | null; configured?: boolean }>;
  };
  const saved = data.pages?.find((item) => item.key === 'warranty');
  if (!saved) throw new Error('صفحة سياسة الضمان غير متاحة.');
  return {
    title: saved.title || 'سياسة الضمان',
    content: saved.content || '',
    updatedAt: saved.updatedAt || null,
    configured: saved.configured === true
  };
}

export default function StoreCheckoutPage() {
  const router = useRouter();
  const { cart, hydrated, catalogProducts: products, removeFromCart, clearCart } = useCart();
  const [form, setForm] = useState<CheckoutForm>(EMPTY_FORM);
  const [customerContactFields, setCustomerContactFields] = useState<CustomerContactField[]>(DEFAULT_CUSTOMER_CONTACT_FIELDS);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [warrantyPolicy, setWarrantyPolicy] = useState<WarrantyPolicy>({
    title: 'سياسة الضمان',
    content: 'جاري تحميل سياسة الضمان...',
    updatedAt: null,
    configured: false
  });
  const [policyLoading, setPolicyLoading] = useState(true);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyLoadError, setPolicyLoadError] = useState('');
  const [addressOptionsOpen, setAddressOptionsOpen] = useState(false);
  const [addressMapOpen, setAddressMapOpen] = useState(false);
  const [addressLookupLoading, setAddressLookupLoading] = useState(false);
  const [addressLookupError, setAddressLookupError] = useState('');
  const [availableDiscount, setAvailableDiscount] = useState<DiscountQuote | null>(null);
  const [appliedDiscount, setAppliedDiscount] = useState<DiscountQuote | null>(null);
  const [discountApplying, setDiscountApplying] = useState(false);
  const [discountMessage, setDiscountMessage] = useState('');
  const [discountError, setDiscountError] = useState('');
  const [clearCartDialogOpen, setClearCartDialogOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    requestWarrantyPolicy()
      .then((policy) => {
        if (alive) {
          setWarrantyPolicy(policy);
          setPolicyLoadError('');
        }
      })
      .catch((error) => {
        if (alive) {
          setWarrantyPolicy({
            title: 'سياسة الضمان',
            content: 'تعذر تحميل سياسة الضمان حاليًا. حاول تحديث الصفحة.',
            updatedAt: null,
            configured: false
          });
          setPolicyLoadError(error instanceof Error ? error.message : 'تعذر تحميل سياسة الضمان.');
        }
      })
      .finally(() => { if (alive) setPolicyLoading(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/store-settings', { cache: 'no-store' })
      .then(async (response) => response.ok ? await response.json() as { customerContactFields?: unknown } : null)
      .then((data) => {
        if (active && data && Array.isArray(data.customerContactFields)) {
          setCustomerContactFields(normalizeCustomerContactFields(data.customerContactFields));
        }
      })
      .catch(() => { /* Keep the default customer fields if settings cannot be loaded. */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem('erd-algwal-checkout-draft-v1');
      const savedDraft = raw ? JSON.parse(raw) as Partial<CheckoutForm> & { neighborhood?: string; street?: string; building?: string; notes?: string } : {};
      const restored: CheckoutForm = {
        ...EMPTY_FORM,
        fullName: typeof savedDraft.fullName === 'string' ? savedDraft.fullName : '',
        phone: typeof savedDraft.phone === 'string' ? sanitizeSaudiPhoneInput(savedDraft.phone) : '',
        idNumber: typeof savedDraft.idNumber === 'string' ? normalizeSaudiPhoneDigits(savedDraft.idNumber).replace(/[^0-9]/g, '').slice(0, 10) : '',
        customFields: savedDraft.customFields && typeof savedDraft.customFields === 'object'
          ? Object.fromEntries(Object.entries(savedDraft.customFields).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
          : {},
        city: typeof savedDraft.city === 'string' ? savedDraft.city : '',
        addressDetails: typeof savedDraft.addressDetails === 'string'
          ? savedDraft.addressDetails
          : [savedDraft.neighborhood, savedDraft.street, savedDraft.building, savedDraft.notes].filter((part): part is string => typeof part === 'string' && part.trim().length > 0).join('، '),
        installment: savedDraft.installment === 'yes' ? 'yes' : 'no',
        installmentDownPayment: Number.isInteger(Number(savedDraft.installmentDownPayment)) && Number(savedDraft.installmentDownPayment) > 0 ? String(savedDraft.installmentDownPayment) : '',
        installmentMonths: Number.isInteger(Number(savedDraft.installmentMonths)) && Number(savedDraft.installmentMonths) > 0 && Number(savedDraft.installmentMonths) <= 120 ? String(savedDraft.installmentMonths) : '',
        acceptedPolicies: savedDraft.acceptedPolicies === true
      };
      setForm(restored);
    } catch {
      // A malformed local draft should never block checkout.
    }
  }, []);

  const cartLines = useMemo(() => Object.entries(cart).map(([cartKey, quantity]) => {
    const { productId, color, storage } = parseCartItemKey(cartKey);
    const product = products.find((item) => item.id === productId || Object.values(item.storageProductIds || {}).includes(productId));
    return { cartKey, productId, color, storage, product, quantity };
  }).filter((line) => Boolean(line.product)), [cart, products]);

  const total = cartLines.reduce((sum, line) => sum + (line.product ? getProductPrice(line.product, line.storage) : 0) * line.quantity, 0);
  const payableTotal = appliedDiscount?.total ?? total;

  useEffect(() => {
    let active = true;
    const items: DiscountItemInput[] = cartLines.map(({ product, productId, quantity, storage }) => ({
      productId,
      quantity,
      ...(storage ? { storage } : {})
    }));
    if (!hydrated || !items.length) {
      setAvailableDiscount(null);
      setAppliedDiscount(null);
      setDiscountMessage('');
      setDiscountError('');
      return () => { active = false; };
    }
    requestDiscountQuote(items)
      .then((quote) => {
        if (!active) return;
        setAvailableDiscount(quote);
        setAppliedDiscount((current) => current && quote && current.code === quote.code ? quote : null);
        setDiscountError('');
        if (!quote) setDiscountMessage('');
      })
      .catch(() => {
        if (active) {
          setAvailableDiscount(null);
          setAppliedDiscount(null);
          setDiscountMessage('');
        }
      });
    return () => { active = false; };
  }, [hydrated, cartLines]);

  async function applyAvailableDiscount() {
    if (discountApplying || !availableDiscount) return;
    setDiscountApplying(true);
    setDiscountError('');
    setDiscountMessage('');
    try {
      const items: DiscountItemInput[] = cartLines.map(({ product, quantity, storage }) => ({
        productId: product!.id,
        quantity,
        ...(storage ? { storage } : {})
      }));
      const quote = await requestDiscountQuote(items);
      if (!quote) {
        setAvailableDiscount(null);
        setAppliedDiscount(null);
        throw new Error('كود الخصم لم يعد متاحًا لهذه المنتجات.');
      }
      setAvailableDiscount(quote);
      setAppliedDiscount(quote);
      setDiscountMessage(quote.discountType === 'multiple'
        ? 'تم تفعيل خصومات المنتجات المحددة بإجمالي ' + Number(quote.discountAmount).toLocaleString('en-US') + ' ر.س.'
        : quote.discountType === 'fixed'
          ? 'تم تفعيل الخصم بقيمة ' + Number(quote.discountValue || quote.discountAmount).toLocaleString('en-US') + ' ر.س.'
          : 'تم تفعيل الخصم بنسبة ' + quote.discountPercent + '٪.');
    } catch (error) {
      setDiscountError(error instanceof Error ? error.message : 'تعذر تفعيل الخصم.');
    } finally {
      setDiscountApplying(false);
    }
  }

  async function openWarrantyPolicy() {
    setPolicyOpen(true);
    setPolicyLoading(true);
    setPolicyLoadError('');
    try {
      const latestPolicy = await requestWarrantyPolicy();
      if (warrantyPolicy.updatedAt && latestPolicy.updatedAt !== warrantyPolicy.updatedAt) {
        setForm((current) => ({ ...current, acceptedPolicies: false }));
      }
      setWarrantyPolicy(latestPolicy);
    } catch (error) {
      setPolicyLoadError(error instanceof Error ? error.message : 'تعذر تحميل سياسة الضمان.');
    } finally {
      setPolicyLoading(false);
    }
  }

  function setField<K extends keyof CheckoutForm>(key: K, value: CheckoutForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFormError('');
  }

  function setCustomContactField(id: string, value: string) {
    setForm((current) => ({ ...current, customFields: { ...current.customFields, [id]: value } }));
    setFormError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setFormError('');

    if (discountApplying) {
      setFormError('انتظر تفعيل الخصم ثم أكمل الطلب.');
      return;
    }
    if (!cartLines.length) {
      setFormError('سلة المشتريات فارغة. أضف المنتجات أولًا ثم ارجع لإتمام البيانات.');
      return;
    }
    const fullNameField = customerContactFields.find((field) => field.id === 'fullName');
    const phoneField = customerContactFields.find((field) => field.id === 'phone');
    if (fullNameField?.required && form.fullName.trim().length < 2) { setFormError('أكمل خانة ' + fullNameField.label + '.'); return; }
    const cleanPhone = normalizeSaudiPhoneDigits(form.phone);
    if ((phoneField?.required && !/^05[0-9]{8}$/.test(cleanPhone)) || (cleanPhone && !/^05[0-9]{8}$/.test(cleanPhone))) { setFormError('اكتب رقم جوال سعودي من 10 أرقام يبدأ بـ 05، مثل 05XXXXXXXX.'); return; }
    const addressField = customerContactFields.find((field) => field.id === 'address');
    if (addressField?.required && !form.addressDetails.trim()) { setFormError('أكمل خانة ' + addressField.label + '.'); return; }
    const cleanIdNumber = normalizeSaudiPhoneDigits(form.idNumber).replace(/[^0-9]/g, '');
    const idNumberField = customerContactFields.find((field) => field.id === 'idNumber');
    const validIdNumber = /^[12][0-9]{9}$/.test(cleanIdNumber);
    if ((idNumberField?.required && !validIdNumber) || (cleanIdNumber && !validIdNumber)) {
      setFormError('من فضلك عدّل رقم الهوية فقط.');
      return;
    }
    for (const field of customerContactFields.filter((item) => !['fullName', 'phone', 'idNumber', 'address'].includes(item.id))) {
      if (field.required && !(form.customFields[field.id] || '').trim()) {
        setFormError('أكمل خانة ' + field.label + '.');
        return;
      }
    }
    if (policyLoading) {
      setFormError('انتظر تحميل سياسة الضمان ثم حاول مرة أخرى.');
      return;
    }
    if (!warrantyPolicy.configured || !warrantyPolicy.updatedAt) {
      setFormError('لا يمكن إكمال الطلب قبل أن تضيف الإدارة سياسة الضمان المعتمدة.');
      return;
    }
    if (!form.acceptedPolicies) {
      setFormError('يجب قراءة سياسة الضمان والموافقة عليها بعلامة الصح قبل إكمال الطلب.');
      return;
    }

    const items = cartLines.map(({ product, productId, quantity, color, storage }) => ({
      productId,
      quantity,
      ...(color ? { color } : {}),
      ...(storage ? { storage } : {})
    }));
    const payload = {
      fullName: form.fullName.trim(),
      phone: cleanPhone,
      idNumber: cleanIdNumber,
      contactFields: customerContactFields
        .filter((field) => !['fullName', 'phone', 'idNumber', 'address'].includes(field.id))
        .map((field) => ({ id: field.id, value: (form.customFields[field.id] || '').trim() })),
      city: form.city.trim() || form.addressDetails.trim(),
      addressDetails: form.addressDetails.trim(),
      installment: 'no',
      installmentDownPayment: null,
      installmentMonths: null,
      acceptedPolicies: form.acceptedPolicies,
      warrantyPolicyUpdatedAt: warrantyPolicy.updatedAt,
      ...(appliedDiscount ? { discountCode: appliedDiscount.code } : {}),
      items
    };
    const fingerprint = JSON.stringify(payload);

    try {
      setIsSubmitting(true);
      let submissionId = '';
      try {
        const previousRaw = window.sessionStorage.getItem('erd-algwal-checkout-draft-v1');
        if (previousRaw) {
          const previous = JSON.parse(previousRaw) as { submissionId?: string; submissionFingerprint?: string; orderId?: string };
          if (previous.submissionFingerprint === fingerprint && typeof previous.submissionId === 'string' && !previous.orderId) {
            submissionId = previous.submissionId;
          }
        }
      } catch {
        // A malformed local draft is replaced below.
      }
      if (!submissionId) submissionId = window.crypto.randomUUID();

      let reviewToken = '';
      try {
        reviewToken = window.localStorage.getItem('erd-algwal-review-token') || '';
        if (!reviewToken) {
          reviewToken = window.crypto.randomUUID();
          window.localStorage.setItem('erd-algwal-review-token', reviewToken);
        }
      } catch {
        reviewToken = window.crypto.randomUUID();
      }

      const customerNotificationKey = getCustomerNotificationKey();
      const checkoutDraft = {
        ...form,
        ...payload,
        items: cartLines.map(({ product, productId, quantity, color, storage }) => ({
          productId,
          name: product!.name,
          unitPrice: getProductPrice(product!, storage),
          quantity,
          ...(color ? { color } : {}),
          ...(storage ? { storage } : {})
        })),
        subtotal: appliedDiscount?.subtotal ?? total,
        discountAmount: appliedDiscount?.discountAmount ?? 0,
        discountCode: appliedDiscount?.code || '',
        discountPercent: appliedDiscount?.discountPercent ?? 0,
        discountType: appliedDiscount?.discountType || 'percentage',
        total: payableTotal,
        currency: 'SAR',
        submissionId,
        submissionFingerprint: fingerprint,
        customerNotificationKey,
        reviewToken,
        savedAt: new Date().toISOString(),
        stage: 'phone-verification'
      };

      // Save the checkout draft and create the order. The admin notification is
      // intentionally sent only after the customer completes the payment step.
      window.sessionStorage.setItem('erd-algwal-checkout-draft-v1', JSON.stringify(checkoutDraft));
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          submissionId,
          reviewToken,
          customerNotificationKey
        })
      });
      const result = await response.json() as {
        ok?: boolean;
        total?: number;
        subtotal?: number;
        discountAmount?: number;
        orderId?: string;
        orderNumber?: string;
        notificationSent?: boolean;
        error?: string;
        message?: string;
      };
      if (!response.ok || !result.ok || !result.orderId) {
        if (response.status === 409 && appliedDiscount) {
          setAvailableDiscount(null);
          setAppliedDiscount(null);
          setDiscountMessage('');
          setDiscountError(result.error || 'كود الخصم لم يعد متاحًا.');
        }
        throw new Error(result.error || 'تعذر إرسال الطلب للإدارة. حاول مرة أخرى.');
      }
      window.sessionStorage.setItem('erd-algwal-checkout-draft-v1', JSON.stringify({
        ...checkoutDraft,
        orderId: result.orderId,
        orderNumber: result.orderNumber || '',
        ...(typeof result.total === 'number' ? { total: result.total } : {}),
        ...(typeof result.subtotal === 'number' ? { subtotal: result.subtotal } : {}),
        ...(typeof result.discountAmount === 'number' ? { discountAmount: result.discountAmount } : {}),
      }));
      router.push('/cart2');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'تعذر تجهيز تأكيد رقم الهاتف. حاول مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!hydrated) {
    return <main className={`${styles.checkoutShell} container checkout-page`}><div className="cart-loading">جاري تجهيز صفحة إتمام الطلب...</div></main>;
  }

  return (
    <main className={`${styles.checkoutShell} container checkout-page`}>
      <div className="breadcrumbs">
        <Link href="/">الرئيسية</Link><span>/</span><span>إتمام الطلب</span>
      </div>

      {!cartLines.length ? (
        <section className="checkout-empty">
          <div className="empty-cart-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 1.9-1.4L21 8H6" /><circle cx="10" cy="20" r="1.2" /><circle cx="18" cy="20" r="1.2" /></svg></div>
          <h2>لم تختر أي منتجات بعد</h2>
          <p>اختر المنتجات أولًا، ثم ارجع لإتمام بيانات الطلب.</p>
          <Link href="/#categories" className="primary-button">تصفح المنتجات</Link>
        </section>
      ) : (
        <div className="checkout-layout">
          <form className="checkout-form-card" onSubmit={handleSubmit}>
            <section className="checkout-form-section checkout-contact-fields">
              <div className="checkout-section-heading"><div><h2>بيانات التواصل</h2></div></div>
              <div className="checkout-fields-grid">
                {customerContactFields.map((field) => {
                  if (field.id === 'fullName') {
                    return (
                      <label className="checkout-field checkout-field-full" key={field.id}>
                        <div className="checkout-input-with-icon">
                          <input name="fullName" value={form.fullName} onChange={(event) => setField('fullName', event.target.value)} placeholder={field.label} autoComplete="name" required={field.required} minLength={field.required ? 2 : undefined} />
                          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
                        </div>
                      </label>
                    );
                  }
                  if (field.id === 'phone') {
                    return (
                      <label className="checkout-field checkout-field-full" key={field.id}>
                        <div className="checkout-input-with-icon">
                          <input name="phone" type="tel" dir="ltr" value={form.phone} onChange={(event) => setField('phone', sanitizeSaudiPhoneInput(event.target.value))} placeholder={field.label} inputMode="numeric" autoComplete="tel-national" maxLength={10} minLength={10} required={field.required} />
                          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M10 18h4"/></svg>
                        </div>
                      </label>
                    );
                  }
                  if (field.id === 'address') {
                    return (
                      <label className="checkout-field checkout-field-full" key={field.id}>
                        <div className="checkout-input-with-icon checkout-address-input-wrap">
                          <input name="addressDetails" aria-label={field.label} value={form.addressDetails} onChange={(event) => { setField('addressDetails', event.target.value); setField('city', event.target.value); }} placeholder={field.label} autoComplete="street-address" required={field.required} />
                          <button type="button" className="checkout-location-trigger" aria-label="تحديد العنوان على الخريطة" onClick={() => { setAddressOptionsOpen(true); setAddressLookupError(''); }}>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                          </button>
                        </div>
                      </label>
                    );
                  }
                  if (field.id === 'idNumber') {
                    return (
                      <label className="checkout-field checkout-field-full" key={field.id}>
                        <div className="checkout-input-with-icon">
                          <input name="idNumber" value={form.idNumber} onChange={(event) => setField('idNumber', normalizeSaudiPhoneDigits(event.target.value).replace(/[^0-9]/g, '').slice(0, 10))} placeholder={field.label} inputMode="numeric" autoComplete="off" maxLength={10} minLength={field.required ? 10 : undefined} pattern={field.required ? '[0-9]{10}' : undefined} required={field.required} />
                          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.8-1.6 4.2-1.6 5 0m3-4h4m-4 3h4"/></svg>
                        </div>
                      </label>
                    );
                  }
                  return (
                    <label className="checkout-field checkout-field-full" key={field.id}>
                      <div className="checkout-input-with-icon">
                        <input name={field.id} value={form.customFields[field.id] || ''} onChange={(event) => setCustomContactField(field.id, event.target.value)} placeholder={field.label} maxLength={500} required={field.required} />
                      </div>
                    </label>
                  );
                })}

              </div>
            </section>



            {availableDiscount ? (
              <section className="checkout-discount-card" aria-label="كود الخصم">
                <div className="checkout-discount-heading">
                  <strong>كود الخصم</strong>
                  <span>خصم {availableDiscount.discountPercent}٪</span>
                </div>
                <div className="checkout-discount-row">
                  <code dir="ltr">{availableDiscount.code}</code>
                  <button type="button" className="checkout-discount-apply" onClick={applyAvailableDiscount} disabled={discountApplying || Boolean(appliedDiscount)}>
                    {appliedDiscount ? 'تم تفعيل الخصم' : discountApplying ? 'جارٍ التفعيل...' : 'تطبيق الخصم'}
                  </button>
                </div>
                {discountMessage ? <p className="checkout-discount-success" role="status">{discountMessage}</p> : null}
                {discountError ? <p className="checkout-discount-error" role="alert">{discountError}</p> : null}
              </section>
            ) : null}

            <section className="checkout-form-section checkout-extra-options">
              <div className="policy-consent">
                <input
                  id="checkout-policy-accepted"
                  type="checkbox"
                  checked={form.acceptedPolicies}
                  onChange={(event) => setField('acceptedPolicies', event.target.checked)}
                  required
                />
                <div className="policy-consent-text">
                  <label htmlFor="checkout-policy-accepted">أوافق على </label>
                  <button type="button" className="policy-modal-link" onClick={openWarrantyPolicy}>سياسة الضمان</button>
                  <span> وأتعهد بالالتزام بالشروط.</span>
                </div>
              </div>
            </section>

            {addressOptionsOpen ? (
              <div className="checkout-location-backdrop" role="presentation" onClick={() => setAddressOptionsOpen(false)}>
                <section className="checkout-location-options" role="dialog" aria-modal="true" aria-labelledby="checkout-location-title" onClick={(event) => event.stopPropagation()}>
                  <button type="button" className="checkout-location-close" aria-label="إغلاق" onClick={() => setAddressOptionsOpen(false)}>×</button>
                  <h3 id="checkout-location-title">تحديد عنوان التوصيل</h3>
                  <button type="button" className="checkout-location-option" disabled={addressLookupLoading} onClick={() => {
                    if (!navigator.geolocation) { setAddressLookupError('المتصفح لا يدعم تحديد الموقع.'); return; }
                    setAddressLookupLoading(true); setAddressLookupError('');
                    navigator.geolocation.getCurrentPosition(async (position) => {
                      const { latitude, longitude } = position.coords;
                      try {
                        const params = new URLSearchParams({ format: 'jsonv2', lat: String(latitude), lon: String(longitude), zoom: '18', addressdetails: '1', 'accept-language': 'ar' });
                        const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`);
                        const data = await response.json();
                        if (!response.ok || !data.display_name) throw new Error();
                        const parts = data.address || {};
                        setField('addressDetails', formatSaudiAddress(parts, data.display_name));
                        setField('city', parts.city || parts.town || parts.village || parts.state_district || parts.state || '');
                        setAddressOptionsOpen(false);
                      } catch { setAddressLookupError('تعذر قراءة العنوان من الموقع الحالي.'); }
                      finally { setAddressLookupLoading(false); }
                    }, () => { setAddressLookupLoading(false); setAddressLookupError('اسمح للمتصفح بالوصول إلى موقعك ثم حاول مرة أخرى.'); }, { enableHighAccuracy: true, timeout: 15000 });
                  }}>
                    <span className="checkout-location-option-icon">⌖</span><span><strong>موقعي الحالي</strong><small>{addressLookupLoading ? 'جارٍ تحديد موقعك...' : 'استخدم GPS لتحديد عنوانك تلقائيًا'}</small></span>
                  </button>
                  <button type="button" className="checkout-location-option" onClick={() => { setAddressOptionsOpen(false); setAddressMapOpen(true); }}>
                    <span className="checkout-location-option-icon">⌖</span><span><strong>تحديد على الخريطة</strong><small>ابحث عن المكان أو اضغط على الخريطة</small></span>
                  </button>
                  {addressLookupError ? <p className="checkout-location-error" role="alert">{addressLookupError}</p> : null}
                </section>
              </div>
            ) : null}
            {addressMapOpen ? (
              <SaudiAddressPicker initialAddress={form.addressDetails} onClose={() => setAddressMapOpen(false)} onSave={(address, city) => { setField('addressDetails', address); if (city) setField('city', city); setAddressMapOpen(false); }} />
            ) : null}
            {formError ? <div className="checkout-alert checkout-alert-error" role="alert"><span>!</span>{formError}</div> : null}
            <div className="checkout-form-actions">
              <button type="submit" className="primary-button checkout-submit" disabled={isSubmitting}>{isSubmitting ? 'جارٍ تجهيز التأكيد...' : 'تأكيد الطلب'} <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17l9-10"/></svg></button>
            </div>

            {policyOpen ? (
              <div className="policy-modal-backdrop" role="presentation" onClick={() => setPolicyOpen(false)}>
                <section
                  className="policy-modal"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="checkout-policy-title"
                  onClick={(event) => event.stopPropagation()}
                >
                  <header className="policy-modal-header">
                    <h2 id="checkout-policy-title">{warrantyPolicy.title}</h2>
                    <button type="button" className="policy-modal-close" aria-label="إغلاق" onClick={() => setPolicyOpen(false)}>×</button>
                  </header>
                  <div className="policy-modal-content">
                    {policyLoading ? 'جاري تحميل الشروط...' : policyLoadError || warrantyPolicy.content}
                    {!policyLoading && !warrantyPolicy.configured ? (
                      <p className="policy-modal-warning">لم تنشر الإدارة سياسة الضمان بعد، لذلك لن يمكن إكمال الطلب حتى إضافتها.</p>
                    ) : null}
                  </div>
                  <footer className="policy-modal-footer">
                    <button type="button" className="primary-button" onClick={() => setPolicyOpen(false)}>إغلاق</button>
                  </footer>
                </section>
              </div>
            ) : null}
          </form>

          <aside className="checkout-order-summary checkout-order-summary-compact">
            <div className="checkout-order-summary-heading">
              <h2>تفاصيل طلبك</h2>
              <button type="button" className="checkout-clear-cart" onClick={() => setClearCartDialogOpen(true)} disabled={isSubmitting}>
                تفريغ السلة
              </button>
            </div>
            <div className="checkout-order-items">
              {cartLines.map(({ cartKey, product, color, storage, quantity }) => product ? (
                <div className="checkout-order-item" key={cartKey}>
                  <img src={product.image} alt={product.name} />
                  <div><strong>{product.name}</strong>{color ? <small>اللون: {color}</small> : null}{storage ? <small>مساحة التخزين: {storage}</small> : null}<small>الكمية: {quantity}</small></div>
                  <b>{formatPrice(getProductPrice(product, storage) * quantity)}</b>
                  <button
                    type="button"
                    className="checkout-order-remove"
                    onClick={() => removeFromCart(cartKey)}
                    disabled={isSubmitting}
                    aria-label={'إزالة ' + product.name + (color ? ' بلون ' + color : '') + (storage ? ' بسعة ' + storage : '') + ' من السلة'}
                    title="إزالة من السلة"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                  </button>
                </div>
              ) : null)}
            </div>
            <div className="checkout-total-row"><span>عدد القطع</span><strong>{cartLines.reduce((sum, line) => sum + line.quantity, 0)}</strong></div>
            {appliedDiscount ? (
              <>
                <div className="checkout-total-row"><span>المجموع قبل الخصم</span><strong>{formatPrice(appliedDiscount.subtotal)}</strong></div>
                <div className="checkout-total-row checkout-discount-total"><span>الخصم ({appliedDiscount.discountPercent}٪)</span><strong>-{formatPrice(appliedDiscount.discountAmount)}</strong></div>
              </>
            ) : null}
            <div className="checkout-grand-total"><span>{appliedDiscount ? 'الإجمالي بعد الخصم' : 'الإجمالي الحالي'}</span><strong>{formatPrice(payableTotal)}</strong></div>
          </aside>
          {clearCartDialogOpen ? (
            <div className="checkout-clear-cart-backdrop" role="presentation" onClick={() => setClearCartDialogOpen(false)}>
              <section
                className="checkout-clear-cart-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="checkout-clear-cart-title"
                onClick={(event) => event.stopPropagation()}
              >
                <h3 id="checkout-clear-cart-title">تفريغ سلة المشتريات؟</h3>
                <p>سيتم حذف جميع المنتجات والاختيارات الموجودة في السلة. هل تريد المتابعة؟</p>
                <div className="checkout-clear-cart-actions">
                  <button type="button" className="checkout-clear-cart-cancel" onClick={() => setClearCartDialogOpen(false)}>إلغاء</button>
                  <button type="button" className="checkout-clear-cart-confirm" onClick={() => { clearCart(); setClearCartDialogOpen(false); }}>نعم، إفراغ السلة</button>
                </div>
              </section>
            </div>
          ) : null}
        </div>
      )}
    </main>
  );
}
