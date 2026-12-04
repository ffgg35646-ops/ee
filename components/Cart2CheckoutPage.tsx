'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import styles from '@/app/cart2/cart2.module.css';

type CheckoutItem = {
  productId: string;
  quantity: number;
  storage?: string;
  color?: string;
  name?: string;
  unitPrice?: number;
};

type CheckoutDraft = {
  orderId?: string;
  orderNumber?: string;
  submissionId?: string;
  fullName?: string;
  acceptedPolicies?: boolean;
  total?: number;
  subtotal?: number;
  discountAmount?: number;
  discountCode?: string;
  discountPercent?: number;
  discountType?: 'percentage' | 'fixed' | 'multiple';
  currency?: string;
  installment?: 'yes' | 'no';
  installmentDownPayment?: number | string | null;
  installmentMonths?: number | string | null;
  installmentInvoicePath?: string;
  installmentContractPath?: string;
  items?: CheckoutItem[];
};

type DiscountQuote = {
  id?: string;
  code: string;
  discounts?: Array<{ id: string; code: string; discountType: 'percentage' | 'fixed'; discountValue: number; discountPercent: number; eligibleSubtotal: number; discountAmount: number; scope: 'all' | 'products' }>;
  discountPercent: number;
  discountType?: 'percentage' | 'fixed' | 'multiple';
  discountValue?: number;
  subtotal: number;
  eligibleSubtotal: number;
  discountAmount: number;
  total: number;
};

type OrderTotals = {
  subtotal: number;
  discountAmount: number;
  discountCode: string;
  discountPercent: number;
  discountType?: 'percentage' | 'fixed' | 'multiple';
  total: number;
};

type InstallmentSettings = {
  enabled: boolean;
  months: number[];
  downPayments: number[];
};

const DRAFT_KEY = 'erd-algwal-checkout-draft-v1';

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2
  }).format(value) + ' ر.س';
}

function buildSchedule(total: number, downPayment: number, months: number) {
  const remaining = Math.max(0, roundMoney(total - downPayment));
  const baseAmount = roundMoney(remaining / months);
  const start = new Date();
  let allocated = 0;

  return Array.from({ length: months }, (_, index) => {
    const monthDate = new Date(start.getFullYear(), start.getMonth() + index + 1, 1);
    const lastDay = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
    monthDate.setDate(Math.min(start.getDate(), lastDay));
    const amount = index === months - 1 ? roundMoney(remaining - allocated) : baseAmount;
    allocated = roundMoney(allocated + amount);
    return {
      number: index + 1,
      date: monthDate.toLocaleDateString('ar-EG'),
      amount
    };
  });
}

export default function Cart2CheckoutPage() {
  const router = useRouter();
  const [draft, setDraft] = useState<CheckoutDraft | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [pageError, setPageError] = useState('');
  const [method, setMethod] = useState<'cash' | 'installment'>('cash');
  const [downPayment, setDownPayment] = useState('');
  const [months, setMonths] = useState('');
  const [installmentSettings, setInstallmentSettings] = useState<InstallmentSettings | null>(null);
  const [installmentSettingsLoading, setInstallmentSettingsLoading] = useState(true);
  const [installmentSettingsError, setInstallmentSettingsError] = useState('');
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [totals, setTotals] = useState<OrderTotals>({
    subtotal: 0,
    discountAmount: 0,
    discountCode: '',
    discountPercent: 0,
    discountType: 'percentage',
    total: 0
  });
  const [availableDiscount, setAvailableDiscount] = useState<DiscountQuote | null>(null);
  const [discountLoading, setDiscountLoading] = useState(false);
  const [discountApplying, setDiscountApplying] = useState(false);
  const [discountMessage, setDiscountMessage] = useState('');
  const [discountError, setDiscountError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let saved: CheckoutDraft | null = null;
    try {
      const raw = window.sessionStorage.getItem(DRAFT_KEY);
      saved = raw ? JSON.parse(raw) as CheckoutDraft : null;
    } catch {
      saved = null;
    }

    if (!saved?.orderId || !saved.submissionId || !saved.fullName || saved.acceptedPolicies !== true || !Array.isArray(saved.items) || !saved.items.length) {
      setPageError('بيانات الطلب غير مكتملة. ارجع إلى السلة وأكمل بيانات الطلب أولًا.');
      setDraftLoaded(true);
      router.replace('/cart');
      return;
    }

    setDraft(saved);
    setTotals({
      subtotal: Number(saved.subtotal ?? saved.total ?? 0),
      discountAmount: Number(saved.discountAmount || 0),
      discountCode: typeof saved.discountCode === 'string' ? saved.discountCode : '',
      discountPercent: Number(saved.discountPercent || 0),
      discountType: saved.discountType === 'multiple' ? 'multiple' : saved.discountType === 'fixed' ? 'fixed' : 'percentage',
      total: Number(saved.total || 0)
    });
    setMethod(saved.installment === 'yes' ? 'installment' : 'cash');
    if (saved.installmentDownPayment) setDownPayment(String(saved.installmentDownPayment));
    if (saved.installmentMonths) setMonths(String(saved.installmentMonths));
    setDraftLoaded(true);
  }, [router]);

  useEffect(() => {
    let active = true;
    fetch('/api/installments/settings', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json() as { settings?: InstallmentSettings; error?: string };
        if (!response.ok || !data.settings) throw new Error(data.error || 'تعذر تحميل إعدادات التقسيط.');
        const settings = data.settings;
        return {
          enabled: settings.enabled === true,
          months: Array.isArray(settings.months) ? settings.months.map(Number).filter((value) => Number.isInteger(value) && value > 0 && value <= 120) : [],
          downPayments: Array.isArray(settings.downPayments) ? settings.downPayments.map(Number).filter((value) => Number.isInteger(value) && value > 0) : []
        };
      })
      .then((settings) => {
        if (active) {
          setInstallmentSettings(settings);
          setInstallmentSettingsError('');
        }
      })
      .catch((error) => {
        if (active) {
          setInstallmentSettings({ enabled: false, months: [], downPayments: [] });
          setInstallmentSettingsError(error instanceof Error ? error.message : 'تعذر تحميل إعدادات التقسيط.');
        }
      })
      .finally(() => {
        if (active) setInstallmentSettingsLoading(false);
      });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!installmentSettings) return;
    setMonths((current) => installmentSettings.months.includes(Number(current))
      ? current
      : String(installmentSettings.months[0] ?? ''));
    const allowedPayments = installmentSettings.downPayments.filter((amount) => amount < totals.total);
    setDownPayment((current) => allowedPayments.includes(Number(current))
      ? current
      : String(allowedPayments[0] ?? ''));
    if (!installmentSettings.enabled) setMethod('cash');
  }, [installmentSettings, totals.total]);

  useEffect(() => {
    if (!draftLoaded || !draft?.items?.length || totals.discountCode) return;

    let active = true;
    setDiscountLoading(true);
    fetch('/api/discounts/quote', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        items: draft.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          ...(item.storage ? { storage: item.storage } : {})
        }))
      })
    })
      .then(async (response) => {
        const data = await response.json() as { available?: boolean; discount?: DiscountQuote };
        if (!response.ok) throw new Error('تعذر تحميل كود الخصم.');
        return data.available && data.discount ? data.discount : null;
      })
      .then((quote) => {
        if (active) setAvailableDiscount(quote);
      })
      .catch(() => {
        if (active) setAvailableDiscount(null);
      })
      .finally(() => {
        if (active) setDiscountLoading(false);
      });

    return () => { active = false; };
  }, [draftLoaded, draft?.items, totals.discountCode]);

  const validDownPayments = useMemo(
    () => (installmentSettings?.downPayments || []).filter((amount) => amount < totals.total),
    [installmentSettings, totals.total]
  );
  const availableMonths = installmentSettings?.months || [];
  const selectedDownPayment = Number(downPayment);
  const selectedMonths = Number(months);
  const validInstallmentSelection = Boolean(installmentSettings?.enabled)
    && validDownPayments.includes(selectedDownPayment)
    && availableMonths.includes(selectedMonths);
  const monthlyAmount = validInstallmentSelection
    ? roundMoney(Math.max(0, totals.total - selectedDownPayment) / selectedMonths)
    : 0;
  const scheduleRows = useMemo(
    () => validInstallmentSelection ? buildSchedule(totals.total, selectedDownPayment, selectedMonths) : [],
    [totals.total, selectedDownPayment, selectedMonths, validInstallmentSelection]
  );
  const displayedCoupon = availableDiscount?.code || totals.discountCode;
  const couponAlreadyApplied = Boolean(totals.discountCode && (!availableDiscount || availableDiscount.code === totals.discountCode));
  const canApplyDiscount = Boolean(availableDiscount && !couponAlreadyApplied && !discountApplying);

  async function applyAdminDiscount() {
    if (!draft?.orderId || !draft.submissionId || !availableDiscount || !canApplyDiscount) return;
    let reviewToken = '';
    try {
      reviewToken = window.localStorage.getItem('erd-algwal-review-token') || '';
    } catch {
      reviewToken = '';
    }
    if (!reviewToken) {
      setDiscountError('تعذر التحقق من الطلب. ارجع إلى السلة وحاول مرة أخرى.');
      return;
    }

    setDiscountApplying(true);
    setDiscountError('');
    setDiscountMessage('');
    try {
      const response = await fetch('/api/orders/discount', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderId: draft.orderId,
          submissionId: draft.submissionId,
          reviewToken,
          discountCode: ''
        })
      });
      const result = await response.json() as {
        ok?: boolean;
        error?: string;
        subtotal?: number;
        total?: number;
        discountAmount?: number;
        discountCode?: string;
        discountPercent?: number;
        discountType?: 'percentage' | 'fixed' | 'multiple';
        discountCodes?: string[];
        discounts?: DiscountQuote['discounts'];
      };
      if (!response.ok || !result.ok || typeof result.total !== 'number' || typeof result.subtotal !== 'number') {
        throw new Error(result.error || 'تعذر تطبيق كود الخصم.');
      }

      const nextTotals: OrderTotals = {
        subtotal: result.subtotal,
        total: result.total,
        discountAmount: Number(result.discountAmount || 0),
        discountCode: result.discountCode || availableDiscount.code,
        discountPercent: Number(result.discountPercent || 0),
        discountType: result.discountType === 'multiple' ? 'multiple' : result.discountType === 'fixed' || availableDiscount.discountType === 'fixed' ? 'fixed' : 'percentage'
      };
      setTotals(nextTotals);
      const updatedDraft: CheckoutDraft = {
        ...draft,
        subtotal: nextTotals.subtotal,
        total: nextTotals.total,
        discountAmount: nextTotals.discountAmount,
        discountCode: nextTotals.discountCode,
        discountPercent: nextTotals.discountPercent,
        discountType: nextTotals.discountType
      };
      setDraft(updatedDraft);
      try {
        window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(updatedDraft));
      } catch {}
      setDiscountMessage('تم تطبيق خصومات المنتجات المتاحة بنجاح.');
    } catch (error) {
      setDiscountError(error instanceof Error ? error.message : 'تعذر تطبيق كود الخصم.');
    } finally {
      setDiscountApplying(false);
    }
  }

  async function continueToPayment() {
    if (submitting || !draft?.orderId || !draft.submissionId || totals.total <= 0) return;
    if (method === 'installment' && !validInstallmentSelection) {
      setPageError(validDownPayments.length
        ? 'اختر الدفعة المقدمة ومدة التقسيط.'
        : 'إجمالي الطلب لا يسمح بأي من خيارات الدفعة المقدمة المتاحة.');
      return;
    }

    let reviewToken = '';
    try {
      reviewToken = window.localStorage.getItem('erd-algwal-review-token') || '';
    } catch {
      reviewToken = '';
    }
    if (!reviewToken) {
      setPageError('تعذر التحقق من الطلب. ارجع إلى السلة وحاول مرة أخرى.');
      return;
    }

    setSubmitting(true);
    setPageError('');
    try {
      const installment = method === 'installment';
      const response = await fetch('/api/orders/installment', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          orderId: draft.orderId,
          submissionId: draft.submissionId,
          reviewToken,
          installment: installment ? 'yes' : 'no',
          installmentDownPayment: installment ? selectedDownPayment : null,
          installmentMonths: installment ? selectedMonths : null
        })
      });
      const result = await response.json() as {
        ok?: boolean;
        error?: string;
        installmentInvoiceToken?: string;
        installmentContractToken?: string;
      };
      if (!response.ok || !result.ok) throw new Error(result.error || 'تعذر حفظ طريقة الدفع.');

      const updatedDraft: CheckoutDraft = {
        ...draft,
        installment: installment ? 'yes' : 'no',
        installmentDownPayment: installment ? selectedDownPayment : null,
        installmentMonths: installment ? selectedMonths : null,
        installmentInvoicePath: installment && result.installmentInvoiceToken
          ? '/installments-invoice/print/' + encodeURIComponent(result.installmentInvoiceToken)
          : undefined,
        installmentContractPath: installment && result.installmentContractToken
          ? '/installments-contract/print/' + encodeURIComponent(result.installmentContractToken)
          : undefined
      };
      setDraft(updatedDraft);
      try {
        window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(updatedDraft));
      } catch {}
      router.push('/checkout/payment');
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'تعذر حفظ اختيار طريقة الدفع.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!draftLoaded) {
    return <main className={styles.pageShell + " cart2-page"}><div className={styles.loading}>جاري تجهيز بيانات الطلب...</div></main>;
  }

  if (pageError && !draft) {
    return (
      <main className={styles.pageShell + " cart2-page"}>
        <section className={styles.card}>
          <h1>تعذر فتح طريقة الدفع</h1>
          <p>{pageError}</p>
          <Link className={styles.backLink} href="/cart">العودة إلى السلة</Link>
        </section>
      </main>
    );
  }

  if (!draft) return null;

  return (
    <main className={styles.pageShell + " cart2-page"}>
      <div className={styles.wrap}>
        <div className={styles.breadcrumbs}>
          <Link href="/">الرئيسية</Link><span>/</span><Link href="/cart">السلة وبيانات الطلب</Link><span>/</span><strong>طريقة الدفع</strong>
        </div>

        <section className={styles.card} aria-label="اختيار طريقة الدفع">
          <div className={styles.headingRow}>
            <div>
              <p className={styles.eyebrow}>الخطوة الثانية</p>
              <h1>طريقة الدفع</h1>
            </div>
            {draft.orderNumber ? <span className={styles.orderNumber}>طلب {draft.orderNumber}</span> : null}
          </div>

          <div className={styles.tabs} role="group" aria-label="اختيار طريقة الدفع">
            <button type="button" className={method === 'cash' ? styles.tab + ' ' + styles.tabActive : styles.tab} aria-pressed={method === 'cash'} onClick={() => { setMethod('cash'); setPageError(''); }}>
              <span aria-hidden="true">💵</span><strong>كاش كامل</strong><small>دفع كامل بدون تقسيط</small>
            </button>
            {installmentSettings?.enabled ? (
              <button type="button" className={method === 'installment' ? styles.tab + ' ' + styles.tabActive : styles.tab} aria-pressed={method === 'installment'} onClick={() => { setMethod('installment'); setPageError(''); }}>
                <span aria-hidden="true">🗓️</span><strong>تقسيط</strong><small>قسّم المبلغ على دفعات شهرية</small>
              </button>
            ) : installmentSettingsLoading ? (
              <button type="button" className={styles.tab} disabled>
                <span aria-hidden="true">🗓️</span><strong>تقسيط</strong><small>جاري تحميل خيارات التقسيط...</small>
              </button>
            ) : null}
          </div>
          {installmentSettingsError ? <p className={styles.inlineError} role="status">{installmentSettingsError}</p> : null}

          {method === 'cash' ? (
            <div className={styles.cashSummary}>
              <div><span>إجمالي الدفع كاش</span><strong>{formatMoney(totals.total)}</strong></div>
              <p>سيتم متابعة إتمام الدفع بالوسيلة المتاحة في الخطوة التالية.</p>
            </div>
          ) : (
            <div className={styles.installmentBox}>
              <h2>جهة التقسيط</h2>
              <div className={styles.provider}>
                <span className={styles.providerIcon} aria-hidden="true">🏬</span>
                <div><strong>نظام المتجر</strong><small>تقسيط مرن بدون فوائد مباشرة من المتجر</small></div>
              </div>

              <h2>عدد أشهر التقسيط</h2>
              <div className={styles.optionsGrid}>
                {availableMonths.map((option) => (
                  <button key={option} type="button" className={selectedMonths === option ? styles.option + ' ' + styles.optionActive : styles.option} aria-pressed={selectedMonths === option} onClick={() => setMonths(String(option))}>
                    {option}<small>{option === 1 ? 'شهر' : option === 2 ? 'شهران' : option >= 3 && option <= 10 ? 'أشهر' : 'شهرًا'}</small>
                  </button>
                ))}
              </div>

              <h2>الدفعة الأولى</h2>
              <div className={styles.optionsGrid}>
                {validDownPayments.map((option) => (
                  <button key={option} type="button" className={selectedDownPayment === option ? styles.option + ' ' + styles.optionActive : styles.option} aria-pressed={selectedDownPayment === option} onClick={() => setDownPayment(String(option))}>
                    {new Intl.NumberFormat('en-US').format(option)}<small>ر.س</small>
                  </button>
                ))}
              </div>
              {!availableMonths.length ? <p className={styles.inlineError}>لا توجد مدد تقسيط متاحة حاليًا.</p> : null}
              {!validDownPayments.length ? <p className={styles.inlineError}>لا توجد دفعة مقدمة متاحة لهذا الإجمالي.</p> : null}

              <div className={styles.installmentSummary}>
                <div><span>القسط الشهري التقريبي</span><strong>{validInstallmentSelection ? formatMoney(monthlyAmount) : '—'}</strong></div>
                <div><span>لمدة</span><strong>{selectedMonths} شهر</strong></div>
              </div>

              <button type="button" className={styles.scheduleToggle} aria-expanded={scheduleOpen} onClick={() => setScheduleOpen((open) => !open)}>
                {scheduleOpen ? '⌃ إخفاء جدول الأقساط التفصيلي' : '⌄ عرض جدول الأقساط التفصيلي'}
              </button>
              {scheduleOpen ? (
                <div className={styles.scheduleWrap}>
                  <table className={styles.scheduleTable}>
                    <thead><tr><th>البند</th><th>التاريخ</th><th>المبلغ</th></tr></thead>
                    <tbody>
                      <tr><td>الدفعة الأولى</td><td>اليوم</td><td>{formatMoney(selectedDownPayment)}</td></tr>
                      {scheduleRows.map((row) => (
                        <tr key={row.number}><td>القسط {row.number}</td><td>{row.date}</td><td>{formatMoney(row.amount)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          )}

          <section className={styles.couponSection} aria-label="خصومات الإدارة">
            <h2>🏷️ خصومات الإدارة <span>(تُطبّق على المنتجات المؤهلة)</span></h2>
            <div className={styles.couponRow}>
              <input value={displayedCoupon} readOnly placeholder={discountLoading ? 'جاري التحقق من خصومات الإدارة...' : 'لا توجد خصومات متاحة للسلة'} aria-label="الخصومات المتاحة من الإدارة" dir="ltr" />
              <button type="button" onClick={applyAdminDiscount} disabled={!canApplyDiscount || discountLoading}>
                {discountApplying ? 'جارٍ التطبيق...' : couponAlreadyApplied ? 'تم التطبيق' : totals.discountCode ? 'استبدال الكود' : 'تطبيق'}
              </button>
            </div>
            {totals.discountCode ? <p className={styles.successMessage}>الخصومات المطبقة: <b dir="ltr">{totals.discountCode}</b> — {totals.discountType === 'multiple' ? 'خصومات منتجات متعددة' : totals.discountType === 'fixed' ? 'خصم ثابت' : 'خصم ' + totals.discountPercent + '٪'}</p> : null}
            {!totals.discountCode && !availableDiscount && !discountLoading ? <p className={styles.mutedMessage}>لا يوجد كود خصم فعّال ينطبق على منتجات هذه السلة حاليًا.</p> : null}
            {discountMessage ? <p className={styles.successMessage} role="status">{discountMessage}</p> : null}
            {discountError ? <p className={styles.errorMessage} role="alert">{discountError}</p> : null}
          </section>

          <section className={styles.totalsBox} aria-label="ملخص المبلغ">
            <div><span>الإجمالي قبل الخصم</span><strong>{formatMoney(totals.subtotal)}</strong></div>
            <div className={styles.discountTotal}><span>خصم الكوبون</span><strong>- {formatMoney(totals.discountAmount)}</strong></div>
            <div className={styles.finalTotal}><span>الإجمالي بعد الخصم</span><strong>{formatMoney(totals.total)}</strong></div>
          </section>

          {pageError ? <p className={styles.errorMessage} role="alert">{pageError}</p> : null}

          {method === 'installment' && draft.installmentInvoicePath && draft.installmentContractPath ? (
            <div className={styles.documentLinks}>
              <Link href={draft.installmentInvoicePath} target="_blank">عرض فاتورة الأقساط</Link>
              <Link href={draft.installmentContractPath} target="_blank">عرض عقد التقسيط</Link>
            </div>
          ) : null}

          <button type="button" className={styles.submitButton} onClick={continueToPayment} disabled={submitting || totals.total <= 0 || installmentSettingsLoading || (method === 'installment' && !validInstallmentSelection)}>
            <span>{submitting ? 'جارٍ حفظ الاختيار...' : 'إتمام الطلب'}</span><span aria-hidden="true">←</span>
          </button>
          <Link href="/cart" className={styles.backLink}>العودة إلى بيانات الطلب</Link>
        </section>
      </div>
    </main>
  );
}
