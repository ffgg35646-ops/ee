'use client';

import { useCallback, useEffect, useMemo, useState, type ButtonHTMLAttributes, type FormEvent, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { useRouter } from 'next/navigation';
import styles from '@/app/admin/admin.module.css';
import { DEFAULT_STORE_THEME, normalizeStoreTheme, STORE_THEME_FIELDS, type StoreThemeColors } from '@/lib/store-theme';

type AdminUser = { id: string; email: string; name: string; role: 'super_admin' | 'admin'; permissions?: string[]; active?: boolean };
type AnyRow = Record<string, unknown>;

const PRODUCT_COLOR_OPTIONS = [
  { name: 'أسود', hex: '#111827' }, { name: 'أبيض', hex: '#ffffff' },
  { name: 'أزرق', hex: '#2563eb' }, { name: 'أزرق سماوي', hex: '#38bdf8' },
  { name: 'أحمر', hex: '#dc2626' }, { name: 'أصفر', hex: '#facc15' },
  { name: 'أخضر', hex: '#16a34a' }, { name: 'بنفسجي', hex: '#9333ea' },
  { name: 'وردي', hex: '#ec4899' }, { name: 'ذهبي', hex: '#d4a017' },
  { name: 'فضي', hex: '#c0c0c0' }, { name: 'رمادي', hex: '#9ca3af' },
  { name: 'برتقالي', hex: '#f97316' }, { name: 'بني', hex: '#92400e' },
  { name: 'بيج', hex: '#d6c2a1' }, { name: 'تيتانيوم طبيعي', hex: '#8b8d8f' },
  { name: 'تيتانيوم أزرق', hex: '#536b83' }, { name: 'تيتانيوم أسود', hex: '#34383d' },
  { name: 'تيتانيوم أبيض', hex: '#d9d9d6' }
];

// مكتبة الألوان تحتفظ بكل الألوان الحالية وتضيف درجات وألوانًا جديدة.
const PRODUCT_COLOR_LIBRARY = [
  ...PRODUCT_COLOR_OPTIONS,
  { name: 'كحلي', hex: '#172554' }, { name: 'أزرق ملكي', hex: '#1d4ed8' },
  { name: 'أزرق داكن', hex: '#1e40af' }, { name: 'تركواز', hex: '#0d9488' },
  { name: 'سماوي فاتح', hex: '#7dd3fc' }, { name: 'أخضر زيتوني', hex: '#65743a' },
  { name: 'أخضر فاتح', hex: '#86efac' }, { name: 'نعناعي', hex: '#a7f3d0' },
  { name: 'أخضر زمردي', hex: '#047857' }, { name: 'نبيتي', hex: '#881337' },
  { name: 'خمري', hex: '#7f1d1d' }, { name: 'مرجاني', hex: '#fb7185' },
  { name: 'موف', hex: '#c084fc' }, { name: 'ليلكي', hex: '#d8b4fe' },
  { name: 'لافندر', hex: '#a78bfa' }, { name: 'وردي فاتح', hex: '#f9a8d4' },
  { name: 'خوخي', hex: '#fdba9a' }, { name: 'كريمي', hex: '#fff1d6' },
  { name: 'عاجي', hex: '#f5f0dc' }, { name: 'شامبين', hex: '#e7d3a8' },
  { name: 'نحاسي', hex: '#b87333' }, { name: 'برونزي', hex: '#cd7f32' },
  { name: 'رصاصي داكن', hex: '#4b5563' }, { name: 'رمادي فاتح', hex: '#e5e7eb' },
  { name: 'جرافيت', hex: '#374151' }, { name: 'تيتانيوم صحراوي', hex: '#a99b83' },
  { name: 'تيتانيوم أزرق فاتح', hex: '#829bb3' }, { name: 'تيتانيوم بنفسجي', hex: '#77708c' },
  { name: 'أصفر خردلي', hex: '#ca8a04' }, { name: 'ليموني', hex: '#d9f99d' }
];

type ProductRow = AnyRow & {
  id: string; name: string; category: string; categoryId: string; price: number;
  oldPrice?: number; details: string; shortDescription?: string; colors?: string[]; colorImages?: Record<string, string>;
  storageOptions?: string[]; storagePrices?: Record<string, number>; specifications?: string[];
  images?: string[]; sourceProductUrl?: string; sourceBrand?: string; sourceSku?: string;
};
type CategoryRow = AnyRow & { id: string; name: string; description?: string; productCount?: number; displayOrder?: number };
type OrderRow = AnyRow & {
  id: string; orderNumber?: string; status: string; total: number;
  subtotal?: number; discountAmount?: number; discountCode?: string; discountPercent?: number;
  installment?: boolean; installmentDownPayment?: number; installmentMonths?: number;
  paymentMethod?: 'mada' | 'visa' | string; paymentStatus?: string;
  customer?: { name?: string; phone?: string; email?: string; address?: string };
  items?: Array<{ name?: string; quantity?: number; color?: string; storage?: string }>;
  customerNotificationKey?: string; cancellationReason?: string;
};
type ReviewRow = AnyRow & { id: string; name?: string; comment?: string; rating?: number; visible?: boolean; createdAt?: string; orderNumber?: string };
type BannerRow = { id: string; imageUrl: string; alt: string };
type CategoryBannerRow = { id: string; categoryId: string; categoryName: string; imageUrl: string; alt: string; size: 'medium' | 'large' | 'largest' };
type DiscountRow = AnyRow & { id: string; code: string; discountPercent: number; scope: 'all' | 'products'; productIds?: string[]; active: boolean; createdAt?: string };
type InstallmentSettingsRow = { enabled: boolean; months: number[]; downPayments: number[] };
type StorePage = { key: string; title: string; group: string; content: string };
type TelegramAdminSettings = {
  botTokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  adminIds: string[];
  webhookUrl: string;
  botId: number | null;
  botUsername: string;
  webhookStatus: string;
  pendingUpdateCount: number | null;
  lastWebhookError: string;
  lastWebhookCheck: string | null;
};
type StoreData = {
  settings: Record<string, AnyRow>;
  pages: StorePage[];
  banners: BannerRow[];
  categories: Array<{ id: string; name: string }>;
  categoryBanners: CategoryBannerRow[];
};
type ViewKey = 'dashboard' | 'products' | 'categories' | 'orders' | 'installments' | 'discounts'
  | 'store-data' | 'store-colors' | 'store-pages' | 'store-page-editor' | 'store-banners' | 'store-category-banners'
  | 'reviews' | 'admins' | 'security' | 'store-telegram';

const NAV: Array<{ id: ViewKey; label: string; icon: string }> = [
  { id: 'dashboard', label: 'الرئيسية', icon: '⌂' },
  { id: 'products', label: 'المنتجات', icon: '▦' },
  { id: 'categories', label: 'الأقسام', icon: '▤' },
  { id: 'orders', label: 'طلبات العملاء', icon: '▣' },
  { id: 'installments', label: 'إعدادات التقسيط', icon: '◷' },
  { id: 'discounts', label: 'الخصومات', icon: '%' }
];

const SETTINGS_NAV: Array<{ id: ViewKey; label: string; icon: string }> = [
  { id: 'store-data', label: 'بيانات المتجر والفوتر', icon: '▤' },
  { id: 'store-colors', label: 'ألوان المتجر', icon: '◈' },
  { id: 'store-telegram', label: 'إعدادات بوت تيليجرام', icon: '✈' },
  { id: 'store-pages', label: 'السياسات وخدمة العملاء', icon: '▧' },
  { id: 'store-banners', label: 'السلايدر والعروض', icon: '▧' },
  { id: 'store-category-banners', label: 'سلايدر الأقسام', icon: '▧' },
  { id: 'reviews', label: 'تقييمات العملاء', icon: '☆' },
  { id: 'admins', label: 'المديرون', icon: '♙' },
  { id: 'security', label: 'كلمة المرور والأمان', icon: '⌑' }
];

const ADMIN_PERMISSION_OPTIONS: Array<{ id: ViewKey; label: string }> = [
  { id: 'dashboard', label: 'الرئيسية' }, { id: 'products', label: 'المنتجات' },
  { id: 'categories', label: 'الأقسام' }, { id: 'orders', label: 'طلبات العملاء' },
  { id: 'installments', label: 'إعدادات التقسيط' }, { id: 'discounts', label: 'الخصومات' },
  { id: 'store-data', label: 'بيانات المتجر والفوتر' }, { id: 'store-colors', label: 'ألوان المتجر' },
  { id: 'store-pages', label: 'السياسات وخدمة العملاء' }, { id: 'store-page-editor', label: 'تعديل صفحات المتجر' },
  { id: 'store-banners', label: 'السلايدر والعروض' }, { id: 'store-category-banners', label: 'سلايدر الأقسام' },
  { id: 'reviews', label: 'تقييمات العملاء' }, { id: 'admins', label: 'المديرون' },
  { id: 'security', label: 'كلمة المرور والأمان' }, { id: 'store-telegram', label: 'إعدادات بوت تيليجرام' }
];

const PAGE_OPTIONS = [
  ['privacy', 'سياسة الخصوصية'], ['terms', 'الشروط والأحكام'], ['returns', 'الاستبدال والاسترجاع'],
  ['warranty', 'سياسة الضمان'], ['shipping', 'الشحن والتوصيل'], ['payment-methods', 'طرق الدفع'],
  ['ordering', 'طلب الدفع والشراء'], ['faq', 'الأسئلة الشائعة']
] as const;

const ORDER_STATUS_LABELS: Record<string, string> = {
  new: 'جديد', confirmed: 'تم التأكيد', preparing: 'قيد التجهيز', shipped: 'تم الشحن',
  completed: 'مكتمل', cancelled: 'ملغي'
};

function cn(...parts: Array<string | false | undefined>) {
  return parts.filter(Boolean).join(' ');
}

function money(value: unknown) {
  const amount = Number(value || 0);
  return (Number.isFinite(amount) ? amount : 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ر.س';
}

function formatDate(value: unknown) {
  if (!value) return '—';
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

function lines(value: unknown) {
  return Array.isArray(value) ? value.map(String).join('\n') : '';
}

function parseLines(value: string) {
  return [...new Set(value.split(/[\r\n,،;؛]+/).map((item) => item.trim()).filter(Boolean))];
}

function parseStoragePrices(value: string) {
  const result: Record<string, number> = {};
  for (const entry of value.split(/[\r\n,،;؛]+/)) {
    const match = entry.trim().match(/^(.+?)\s*=\s*(\d+(?:\.\d+)?)$/);
    if (match) result[match[1].trim()] = Number(match[2]);
  }
  return result;
}


async function uploadAdminMedia(files: File[]) {
  if (!files.length) return [] as Array<{ id: string; ref: string }>;
  const form = new FormData();
  for (const file of files) form.append('files', file);
  const response = await fetch('/api/admin/media', { method: 'POST', credentials: 'same-origin', body: form });
  const data = await response.json() as { files?: Array<{ id: string; ref: string }>; error?: string };
  if (!response.ok) throw new Error(data.error || 'تعذر رفع الصور.');
  return data.files || [];
}

function parsePairLines(value: string) {
  const result: Record<string, string> = {};
  for (const entry of value.split(/[\r\n]+/)) {
    const separator = entry.indexOf('=');
    if (separator < 1) continue;
    const key = entry.slice(0, separator).trim();
    const item = entry.slice(separator + 1).trim();
    if (key && item) result[key] = item;
  }
  return result;
}

async function apiGet<T>(view: string, params?: Record<string, string>): Promise<T> {
  const search = new URLSearchParams({ view, ...(params || {}) });
  const response = await fetch('/api/admin?' + search.toString(), {
    cache: 'no-store', credentials: 'same-origin'
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'تعذر تحميل البيانات.');
  return data;
}

async function apiPost<T>(payload: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/admin', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'تعذر تنفيذ العملية.');
  return data;
}

function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={cn(styles['admin-form-field'], wide && styles.wide)}><span>{label}</span>{children}</label>;
}

function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(styles['admin-input'], props.className)} />;
}

function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(styles['admin-textarea'], props.className)} />;
}

function Button({
  children, kind = 'primary', ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'secondary' | 'danger' | 'quiet' }) {
  const className = kind === 'primary' ? styles['admin-primary-button']
    : kind === 'secondary' ? styles['admin-secondary-button']
      : kind === 'danger' ? styles['admin-danger-button'] : styles['admin-quiet-button'];
  return <button {...props} className={cn(className, props.className)}>{children}</button>;
}

function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return <section className={styles['admin-panel']}>
    <header className={styles['admin-panel-header']}>
      <div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div>
      {action}
    </header>
    {children}
  </section>;
}

export default function AdminDashboard({ initialAdmin }: { initialAdmin: AdminUser }) {
  const router = useRouter();
  const [view, setView] = useState<ViewKey>(() => initialAdmin.role === 'super_admin' || initialAdmin.permissions?.includes('dashboard') ? 'dashboard' : (ADMIN_PERMISSION_OPTIONS.find((item) => initialAdmin.permissions?.includes(item.id))?.id || 'dashboard'));
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stats, setStats] = useState<Record<string, number>>({});
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [categoryPositionDrafts, setCategoryPositionDrafts] = useState<Record<string, string>>({});
  const [expandedProductCategories, setExpandedProductCategories] = useState<string[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [discounts, setDiscounts] = useState<DiscountRow[]>([]);
  const [discountScope, setDiscountScope] = useState<'all' | 'products'>('all');
  const [store, setStore] = useState<StoreData>({ settings: {}, pages: [], banners: [], categories: [], categoryBanners: [] });
  const [themeColors, setThemeColors] = useState<StoreThemeColors>(DEFAULT_STORE_THEME);
  const [telegramSettings, setTelegramSettings] = useState<TelegramAdminSettings>({
    botTokenConfigured: false, webhookSecretConfigured: false, adminIds: [], webhookUrl: '',
    botId: null, botUsername: '', webhookStatus: 'unknown', pendingUpdateCount: null,
    lastWebhookError: '', lastWebhookCheck: null
  });
  const [telegramForm, setTelegramForm] = useState({
    botToken: '', adminIds: '', webhookUrl: '', webhookSecret: ''
  });
  const [telegramConnectionOk, setTelegramConnectionOk] = useState<boolean | null>(null);
  const [installmentSettings, setInstallmentSettings] = useState<InstallmentSettingsRow>({ enabled: true, months: [3, 6, 10, 12, 24], downPayments: [500, 750, 1000, 1500, 2000] });
  const [newInstallmentMonths, setNewInstallmentMonths] = useState('');
  const [newInstallmentDownPayment, setNewInstallmentDownPayment] = useState('');
  const [query, setQuery] = useState('');
  const [productEditor, setProductEditor] = useState<ProductRow | null | false>(false);
  const [selectedProductImages, setSelectedProductImages] = useState<Array<{ file: File; color: string }>>([]);
  const [productColorPickerIndex, setProductColorPickerIndex] = useState<number | null>(null);
  const [categoryEditor, setCategoryEditor] = useState<CategoryRow | null | false>(false);
  const [caseMaskLinks, setCaseMaskLinks] = useState<Record<string, string>>({});
  const [selectedPage, setSelectedPage] = useState<string>('privacy');
  const [pageContent, setPageContent] = useState('');
  const [adminForm, setAdminForm] = useState<{ name: string; email: string; password: string; permissions: string[] }>({ name: '', email: '', password: '', permissions: [] });
  const [permissionPickerOpen, setPermissionPickerOpen] = useState(false);
  const [securityForm, setSecurityForm] = useState({ currentPassword: '', newPassword: '' });
  const [adminEmail, setAdminEmail] = useState(initialAdmin.email);
  const [emailDraft, setEmailDraft] = useState(initialAdmin.email);
  const [pendingEmail, setPendingEmail] = useState('');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [emailConfirmError, setEmailConfirmError] = useState('');
  const [emailConfirmOpen, setEmailConfirmOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminLogoText, setAdminLogoText] = useState('أرض الجوال');

  const isSuperAdmin = initialAdmin.role === 'super_admin';
  const canAccessView = (target: ViewKey) => isSuperAdmin || Boolean(initialAdmin.permissions?.includes(target));
  const activeNav = NAV.find((item) => item.id === view) || SETTINGS_NAV.find((item) => item.id === view);
  const selectedPageTitle = PAGE_OPTIONS.find(([key]) => key === selectedPage)?.[1] || 'صفحة المتجر';
  const currentPage = useMemo(
    () => store.pages.find((page) => page.key === selectedPage),
    [store.pages, selectedPage]
  );

  const loadView = useCallback(async (target: ViewKey = view) => {
    setLoading(true);
    setError('');
    try {
      if (target === 'dashboard') {
        const data = await apiGet<{ stats: Record<string, number> }>('dashboard');
        setStats(data.stats || {});
      } else if (target === 'products') {
        const suffix = query.trim() ? '&q=' + encodeURIComponent(query.trim()) : '';
        const [data, categoryData] = await Promise.all([
          apiGet<{ products: ProductRow[] }>('products', query.trim() ? { q: query.trim() } : undefined),
          apiGet<{ categories: CategoryRow[] }>('categories', { accessFor: 'products' })
        ]);
        setProducts(data.products || []);
        setCategories(categoryData.categories || []);
        setCategoryPositionDrafts({});
      } else if (target === 'categories') {
        const data = await apiGet<{ categories: CategoryRow[] }>('categories');
        setCategories(data.categories || []);
        setCategoryPositionDrafts({});
      } else if (target === 'orders') {
        const data = await apiGet<{ orders: OrderRow[] }>('orders');
        setOrders(data.orders || []);
      } else if (target === 'installments') {
        const data = await apiGet<{ settings: InstallmentSettingsRow }>('installments');
        setInstallmentSettings(data.settings);
      } else if (target === 'discounts') {
        const [discountData, productData] = await Promise.all([
          apiGet<{ discounts: DiscountRow[] }>('discounts'),
          apiGet<{ products: ProductRow[] }>('products', { accessFor: 'discounts' })
        ]);
        setDiscounts(discountData.discounts || []);
        setProducts(productData.products || []);
      } else if (target === 'store-telegram') {
        const data = await apiGet<{ telegram: TelegramAdminSettings }>('store-telegram');
        const telegram = data.telegram;
        setTelegramSettings(telegram);
        setTelegramForm({
          botToken: '',
          adminIds: telegram.adminIds.join(', '),
          webhookUrl: telegram.webhookUrl || '',
          webhookSecret: ''
        });
      } else if (target === 'store-data' || target === 'store-pages' || target === 'store-page-editor' || target === 'store-banners' || target === 'store-category-banners' || target === 'store-colors') {
        const data = await apiGet<StoreData>('store', { section: target });
        setStore({ settings: data.settings || {}, pages: data.pages || [], banners: data.banners || [], categories: data.categories || [], categoryBanners: data.categoryBanners || [] });
        setThemeColors(normalizeStoreTheme(data.settings?.theme?.colors));
      } else if (target === 'reviews') {
        const data = await apiGet<{ reviews: ReviewRow[] }>('reviews');
        setReviews(data.reviews || []);
      } else if (target === 'admins') {
        const data = await apiGet<{ admins: AdminUser[] }>('admins');
        setAdmins(data.admins || []);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'حدث خطأ أثناء تحميل الصفحة.';
      if (message.includes('جلسة الإدارة')) {
        router.replace('/admin/login');
        return;
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [view, query, isSuperAdmin, router]);

  useEffect(() => { void loadView(view); }, [view, loadView]);

  useEffect(() => {
    let active = true;
    const refreshLogoText = async () => {
      try {
        const response = await fetch('/api/store-settings', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json() as { logoText?: string };
        if (active && typeof data.logoText === 'string' && data.logoText.trim()) {
          setAdminLogoText(data.logoText.trim());
        }
      } catch {
        // Keep the default brand label if the settings endpoint is unavailable.
      }
    };
    void refreshLogoText();
    window.addEventListener('focus', refreshLogoText);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshLogoText);
    };
  }, []);

  useEffect(() => {
    if (currentPage) setPageContent(currentPage.content || '');
    else setPageContent('');
  }, [currentPage]);

  useEffect(() => { setSelectedProductImages([]); }, [productEditor]);

  async function runAction(payload: Record<string, unknown>, refreshView: ViewKey = view) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiPost<{ message?: string }>(payload);
      setNotice(result.message || 'تم تنفيذ العملية بنجاح.');
      setProductEditor(false);
      setCategoryEditor(false);
      await loadView(refreshView);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر تنفيذ العملية.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveCategoryPosition(categoryId: string, currentIndex: number) {
    const rawPosition = categoryPositionDrafts[categoryId] ?? String(currentIndex + 1);
    const normalizedPosition = rawPosition.trim()
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
    const targetPosition = Number(normalizedPosition);

    if (!Number.isInteger(targetPosition) || targetPosition < 1 || targetPosition > categories.length) {
      setError('رقم الترتيب يجب أن يكون من 1 إلى ' + categories.length + '.');
      return;
    }

    const ids = categories.map((item) => item.id);
    const currentPosition = ids.indexOf(categoryId);
    if (currentPosition < 0) {
      setError('القسم غير موجود في القائمة الحالية. حدّث الصفحة وحاول مرة أخرى.');
      return;
    }

    const [movedCategoryId] = ids.splice(currentPosition, 1);
    ids.splice(targetPosition - 1, 0, movedCategoryId);

    if (ids.every((id, index) => id === categories[index].id)) {
      setNotice('القسم بالفعل في الترتيب رقم ' + targetPosition + '.');
      setCategoryPositionDrafts((current) => ({ ...current, [categoryId]: String(targetPosition) }));
      return;
    }

    const saved = await runAction({ action: 'reorder-categories', ids }, 'categories');
    if (saved) setCategoryPositionDrafts({});
  }

  async function logout() {
    try { await fetch('/api/admin/auth', { method: 'DELETE', credentials: 'same-origin' }); } catch { /* Cookie is cleared by the endpoint. */ }
    router.replace('/admin/login');
    router.refresh();
  }

  function changeView(target: ViewKey) {
    setError('');
    setNotice('');
    if (!canAccessView(target)) { setError('ليس لديك صلاحية الدخول إلى هذه الصفحة.'); return; }
    if (SETTINGS_NAV.some((item) => item.id === target)) setSettingsOpen(true);
    setView(target);
    setQuery('');
    if (typeof window !== 'undefined' && window.innerWidth < 760) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const editingProduct = productEditor && typeof productEditor === 'object' ? productEditor : null;
    const categoryId = String(form.get('categoryId') || '');
    const storagePrices = parseStoragePrices(String(form.get('storagePrices') || ''));
    const storageOptions = Object.keys(storagePrices);
    const price = Number(Object.values(storagePrices)[0] ?? editingProduct?.price ?? 0);
    const existingImages = editingProduct?.images || parseLines(String(form.get('images') || ''));
    try {
      let images = existingImages;
      const colorImages: Record<string, string> = { ...(editingProduct?.colorImages || {}) };
      if (selectedProductImages.length) {
        if (selectedProductImages.some((item) => !item.color)) {
          setError('اختر لونًا لكل صورة قبل الحفظ.');
          return;
        }
        const uploaded = await uploadAdminMedia(selectedProductImages.map((item) => item.file));
        images = [...images, ...uploaded.map((item) => item.ref)];
        selectedProductImages.forEach((item, index) => {
          if (uploaded[index]) colorImages[item.color] = uploaded[index].ref;
        });
      }
      if (images.length > 10) {
        setError('الحد الأقصى 10 صور للمنتج. احذف بعض الصور قبل إضافة صور أخرى.');
        return;
      }
      const colors = [...new Set([...(editingProduct?.colors || []), ...Object.keys(colorImages)])];
      const payload: Record<string, unknown> = {
        action: 'save-product',
        ...(editingProduct ? { id: editingProduct.id } : {}),
        name: form.get('name'),
        categoryId,
        price,
        ...(editingProduct && Number(editingProduct.oldPrice) > price ? { oldPrice: editingProduct.oldPrice } : {}),
        details: form.get('details'),
        colors,
        storageOptions,
        storagePrices,
        specifications: parseLines(String(form.get('specifications') || '')),
        colorImages,
        images
      };
      await runAction(payload, 'products');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر رفع الصور أو حفظ المنتج.');
    }
  }

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await runAction({
      action: 'save-category',
      ...(categoryEditor ? { id: categoryEditor.id } : {}),
      name: form.get('name'),
      description: form.get('description')
    }, 'categories');
  }

  async function changeOrder(order: OrderRow, status: string) {
    const reason = status === 'cancelled' ? window.prompt('سبب الإلغاء (اختياري):') || '' : '';
    await runAction({ action: 'update-order', id: order.id, status, reason }, 'orders');
  }

  async function submitDiscount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const productIds = form.getAll('productIds').map((value) => String(value)).filter(Boolean);
    const created = await runAction({
      action: 'create-discount',
      discountPercent: Number(form.get('discountPercent')),
      scope: discountScope,
      productIds
    }, 'discounts');
    if (created) {
      formElement.reset();
      setDiscountScope('all');
    }
  }

  async function saveStoreSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(''); setNotice('');
    try {
      const logoFiles = form.getAll('logoFile').filter((file): file is File => file instanceof File && file.size > 0);
      const iconOneFiles = form.getAll('iconOneFile').filter((file): file is File => file instanceof File && file.size > 0);
      const iconTwoFiles = form.getAll('iconTwoFile').filter((file): file is File => file instanceof File && file.size > 0);
      const [uploadedLogo, uploadedIconOne, uploadedIconTwo] = await Promise.all([
        logoFiles.length ? uploadAdminMedia(logoFiles.slice(0, 1)) : Promise.resolve([]),
        iconOneFiles.length ? uploadAdminMedia(iconOneFiles.slice(0, 1)) : Promise.resolve([]),
        iconTwoFiles.length ? uploadAdminMedia(iconTwoFiles.slice(0, 1)) : Promise.resolve([])
      ]);
      const payload: Record<string, unknown> = {
        action: 'save-store-settings',
        projectName: form.get('projectName'),
        logoText: form.get('logoText'),
        whatsappNumber: form.get('whatsappNumber'),
        vatNumber: form.get('vatNumber'),
        logoBackgroundMode: form.get('removeLogoBackground') === 'on' ? 'without' : 'with',
        iconOneLinkUrl: form.get('iconOneLinkUrl'),
        iconTwoLinkUrl: form.get('iconTwoLinkUrl'),
        ...(uploadedLogo.length ? { logoMediaId: uploadedLogo[0].id } : {}),
        ...(uploadedIconOne.length ? { iconOneMediaId: uploadedIconOne[0].id } : {}),
        ...(uploadedIconTwo.length ? { iconTwoMediaId: uploadedIconTwo[0].id } : {}),
        ...(form.get('removeLogo') === 'on' && !uploadedLogo.length ? { removeLogo: true } : {})
      };
      const result = await apiPost<{ message?: string }>(payload);
      setNotice(result.message || 'تم حفظ الإعدادات.');
      const savedLogoText = String(form.get('logoText') || '').trim();
      if (savedLogoText) setAdminLogoText(savedLogoText);
      await loadView('store-data');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر حفظ إعدادات المتجر.');
    } finally { setBusy(false); }
  }

  async function saveStoreTheme() {
    const saved = await runAction({ action: 'save-store-theme', theme: themeColors }, 'store-colors');
    if (saved && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('store-theme:updated'));
    }
  }

  async function saveTelegramSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setTelegramConnectionOk(null);
    try {
      await apiPost({
        action: 'save-telegram-settings',
        botToken: telegramForm.botToken,
        adminIds: parseLines(telegramForm.adminIds),
        webhookUrl: telegramForm.webhookUrl
      });
      setTelegramForm((current) => ({ ...current, botToken: '', webhookSecret: '' }));
      try {
        await apiPost({ action: 'test-telegram-connection' });
        setTelegramConnectionOk(true);
      } catch {
        setTelegramConnectionOk(false);
      }
      await loadView('store-telegram');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر حفظ إعدادات البوت.');
    } finally {
      setBusy(false);
    }
  }

  async function runTelegramAction(action: 'test-telegram-connection' | 'update-telegram-webhook' | 'refresh-telegram-status') {
    await runAction({ action }, 'store-telegram');
  }

  function normalizeAdminNumber(value: string) {
    return Number(value.trim()
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[٬,\s]/g, ''));
  }

  function editInstallmentMonth(month: number) {
    const entered = window.prompt('عدّل مدة التقسيط بالشهور:', String(month));
    if (entered === null) return;
    const value = normalizeAdminNumber(entered);
    if (!Number.isInteger(value) || value < 1 || value > 120) {
      setError('أدخل عدد شهور صحيحًا من 1 إلى 120.');
      return;
    }
    if (value !== month && installmentSettings.months.includes(value)) {
      setError('مدة التقسيط موجودة بالفعل.');
      return;
    }
    setError('');
    setInstallmentSettings((current) => ({
      ...current,
      months: current.months.map((item) => item === month ? value : item).sort((a, b) => a - b)
    }));
  }

  function editInstallmentDownPayment(amount: number) {
    const entered = window.prompt('عدّل مبلغ الدفعة المقدمة:', String(amount));
    if (entered === null) return;
    const value = normalizeAdminNumber(entered);
    if (!Number.isInteger(value) || value < 1 || value > 100000000) {
      setError('أدخل مبلغ دفعة مقدمة صحيحًا.');
      return;
    }
    if (value !== amount && installmentSettings.downPayments.includes(value)) {
      setError('مبلغ الدفعة المقدمة موجود بالفعل.');
      return;
    }
    setError('');
    setInstallmentSettings((current) => ({
      ...current,
      downPayments: current.downPayments.map((item) => item === amount ? value : item).sort((a, b) => a - b)
    }));
  }

  function addInstallmentMonth() {
    const value = normalizeAdminNumber(newInstallmentMonths);
    if (!Number.isInteger(value) || value < 1 || value > 120) {
      setError('أدخل عدد شهور صحيحًا من 1 إلى 120.');
      return;
    }
    if (installmentSettings.months.includes(value)) {
      setError('مدة التقسيط موجودة بالفعل.');
      return;
    }
    setError('');
    setInstallmentSettings((current) => ({ ...current, months: [...current.months, value].sort((a, b) => a - b) }));
    setNewInstallmentMonths('');
  }

  function addInstallmentDownPayment() {
    const value = normalizeAdminNumber(newInstallmentDownPayment);
    if (!Number.isInteger(value) || value < 1 || value > 100000000) {
      setError('أدخل مبلغ دفعة مقدمة صحيحًا.');
      return;
    }
    if (installmentSettings.downPayments.includes(value)) {
      setError('مبلغ الدفعة المقدمة موجود بالفعل.');
      return;
    }
    setError('');
    setInstallmentSettings((current) => ({ ...current, downPayments: [...current.downPayments, value].sort((a, b) => a - b) }));
    setNewInstallmentDownPayment('');
  }

  async function saveInstallmentSettings() {
    await runAction({
      action: 'save-installment-settings',
      enabled: installmentSettings.enabled,
      months: installmentSettings.months,
      downPayments: installmentSettings.downPayments
    }, 'installments');
  }

  async function savePage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction({ action: 'save-store-page', key: selectedPage, content: pageContent }, 'store-page-editor');
  }

  async function addBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const selected = form.get('bannerFile');
    if (!(selected instanceof File) || selected.size === 0) {
      setError('اختر صورة لإضافتها إلى سلايدر العروض.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const uploaded = await uploadAdminMedia([selected]);
      const result = await apiPost<{ message?: string }>({ action: 'add-banner-media', mediaId: uploaded[0]?.id, alt: 'عرض' });
      setNotice(result.message || 'تمت إضافة صورة العرض.');
      formElement.reset();
      await loadView('store-banners');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذرت إضافة صورة العرض.');
    } finally { setBusy(false); }
  }

  async function addCategoryBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const categoryId = String(form.get('categoryId') || '');
    const selected = form.get('categoryBannerFile');
    if (!categoryId) {
      setError('اختر القسم الذي ستظهر الصورة بعده.');
      return;
    }
    if (!(selected instanceof File) || selected.size === 0) {
      setError('اختر صورة لإضافتها إلى سلايدر الأقسام.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const uploaded = await uploadAdminMedia([selected]);
      const result = await apiPost<{ message?: string }>({
        action: 'add-category-banner-media',
        categoryId,
        mediaId: uploaded[0]?.id,
        size: form.get('size'),
        alt: store.categories.find((category) => category.id === categoryId)?.name || 'قسم'
      });
      setNotice(result.message || 'تمت إضافة صورة القسم.');
      formElement.reset();
      await loadView('store-category-banners');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذرت إضافة صورة القسم.');
    } finally { setBusy(false); }
  }

  async function submitAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adminForm.permissions.length) { setError('اختر صفحة واحدة على الأقل ضمن صلاحيات الأدمن.'); return; }
    const okay = await runAction({ action: 'create-admin', ...adminForm }, 'admins');
    if (okay) { setAdminForm({ name: '', email: '', password: '', permissions: [] }); setPermissionPickerOpen(false); }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const okay = await runAction({ action: 'change-my-password', ...securityForm }, 'security');
    if (okay) setSecurityForm({ currentPassword: '', newPassword: '' });
  }

  function requestEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextEmail = emailDraft.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail) || nextEmail.length > 190) {
      setError('أدخل بريدًا إلكترونيًا صحيحًا.');
      return;
    }
    if (nextEmail === adminEmail.trim().toLowerCase()) {
      setNotice('هذا هو البريد الإلكتروني الحالي بالفعل.');
      setError('');
      return;
    }
    setError('');
    setNotice('');
    setPendingEmail(nextEmail);
    setEmailCurrentPassword('');
    setEmailConfirmError('');
    setEmailConfirmOpen(true);
  }

  async function confirmEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setEmailConfirmError('');
    try {
      const result = await apiPost<{ message?: string }>({
        action: 'change-my-email',
        newEmail: pendingEmail,
        currentPassword: emailCurrentPassword
      });
      setAdminEmail(pendingEmail);
      setEmailDraft(pendingEmail);
      setEmailConfirmOpen(false);
      setPendingEmail('');
      setEmailCurrentPassword('');
      setEmailConfirmError('');
      setNotice(result.message || 'تم تغيير البريد الإلكتروني بنجاح.');
    } catch (reason) {
      setEmailConfirmError(reason instanceof Error ? reason.message : 'تعذر تغيير البريد الإلكتروني.');
      setEmailCurrentPassword('');
    } finally {
      setBusy(false);
    }
  }

  async function createCaseMaskLink(product: ProductRow) {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await apiPost<{ url: string; message?: string }>({ action: 'create-case-mask-session', id: product.id });
      setCaseMaskLinks((current) => ({ ...current, [product.id]: result.url }));
      setNotice(result.message || 'تم إنشاء رابط التحديد.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر إنشاء رابط تحديد الكفر.');
    } finally { setBusy(false); }
  }

  const filteredProducts = products;
  const productGroups = useMemo(() => {
    const assignedProductIds = new Set<string>();
    const activeCategoryIds = new Set(categories.map((category) => category.id));
    const normalizeCategoryName = (value: string) => value.trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('ar');
    const groups = categories.map((category) => {
      const categoryProducts = filteredProducts.filter((product) => {
        if (assignedProductIds.has(product.id)) return false;
        const productCategoryId = String(product.categoryId || '');
        const belongsById = productCategoryId === category.id;
        const belongsByName = (!productCategoryId || !activeCategoryIds.has(productCategoryId))
          && normalizeCategoryName(String(product.category || '')) === normalizeCategoryName(category.name);
        if (belongsById || belongsByName) {
          assignedProductIds.add(product.id);
          return true;
        }
        return false;
      });
      return { category, products: categoryProducts };
    }).filter((group) => group.products.length > 0 || !query.trim());

    const uncategorized = filteredProducts.filter((product) => !assignedProductIds.has(product.id));
    if (uncategorized.length) {
      groups.push({
        category: { id: '__uncategorized__', name: 'منتجات بدون قسم مطابق', productCount: uncategorized.length },
        products: uncategorized
      });
    }
    return groups;
  }, [categories, filteredProducts, query]);
  return (
    <div className={styles['admin-layout']}>
      <aside className={styles['admin-sidebar']}>
        <div className={styles['admin-sidebar-brand']}>
          <div className={styles['admin-brand-mark']}>أ</div>
          <div><strong>{adminLogoText}</strong><small>لوحة الإدارة المركزية</small></div>
        </div>
        <div>
          <div className={styles['admin-nav-label']}>إدارة المتجر</div>
          <nav className={styles['admin-nav']}>
            {NAV.filter((item) => canAccessView(item.id)).map((item) => (
              <button key={item.id} type="button" onClick={() => changeView(item.id)}
                className={cn(styles['admin-nav-button'], view === item.id && styles['is-active'])}>
                <span>{item.icon}</span><span>{item.label}</span>
              </button>
            ))}
          </nav>
          <div className={styles['admin-nav-settings']}>
            <button type="button"
              className={cn(styles['admin-nav-settings-toggle'], SETTINGS_NAV.some((item) => item.id === view) && styles['is-active'])}
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((open) => !open)}>
              <span>⚙</span><span>إعدادات المتجر</span><span className={styles['admin-nav-settings-chevron']}>{settingsOpen ? '−' : '+'}</span>
            </button>
            {settingsOpen ? (
              <nav className={styles['admin-subnav']}>
                {SETTINGS_NAV.filter((item) => canAccessView(item.id)).map((item) => {
                  return <button key={item.id} type="button" onClick={() => changeView(item.id)}
                    className={cn(styles['admin-nav-sub-button'], view === item.id && styles['is-active'])}>
                    <span>{item.icon}</span><span>{item.label}</span>
                  </button>;
                })}
              </nav>
            ) : null}
          </div>
        </div>
        <div className={styles['admin-sidebar-bottom']}>
          <a href="/" target="_blank" rel="noreferrer">↗ فتح المتجر</a>
          <button type="button" onClick={logout}>⤴ تسجيل الخروج</button>
        </div>
      </aside>

      <main className={styles['admin-main']}>
        <header className={styles['admin-topbar']}>
          <div>
            <h1>{activeNav?.label || 'لوحة الإدارة'}</h1>
            <p>إدارة موحدة — التغييرات محفوظة مباشرة في قاعدة بيانات المتجر</p>
          </div>
          <div className={styles['admin-user-chip']}>
            <span className={styles['admin-user-avatar']}>{initialAdmin.name.slice(0, 1) || 'م'}</span>
            <span><strong>{initialAdmin.name}</strong><small>{adminEmail}</small></span>
          </div>
        </header>

        <div className={styles['admin-content']}>
          {notice ? <div className={styles['admin-flash']} role="status">{notice}</div> : null}
          {error ? <div className={styles['admin-error']} role="alert">{error}</div> : null}
          {loading ? <div className={styles['admin-loading']}>جارٍ تحميل بيانات الإدارة...</div> : null}

          {!loading && view === 'dashboard' ? (
            <>
              <div className={styles['admin-grid']}>
                {[
                  ['المنتجات النشطة', stats.products ?? 0, '▦'],
                  ['الأقسام', stats.categories ?? 0, '▤'],
                  ['إجمالي الطلبات', stats.orders ?? 0, '▣'],
                  ['طلبات تحتاج متابعة', stats.activeOrders ?? 0, '◷'],
                  ['طلبات تم شحنها', stats.shippedOrders ?? 0, '⇢'],
                  ['صور السلايدر', stats.banners ?? 0, '▧'],
                  ['تقييمات العملاء', stats.reviews ?? 0, '☆'],
                  ['إيراد الطلبات المكتملة', money(stats.completedRevenue ?? 0), 'ر.س']
                ].map(([label, value, icon]) => (
                  <div className={cn(styles['admin-stat-card'], label === 'إجمالي الطلبات' && styles['admin-orders-stat-card'])} key={String(label)}>
                    <div><span>{label}</span><strong>{value}</strong></div>
                    <span className={styles['admin-stat-icon']}>{icon}</span>
                  </div>
                ))}
              </div>
              <Panel title="وصول سريع" subtitle="كل إجراء من هذه الشاشة يستخدم نفس قاعدة البيانات التي يتصل بها بوت الإدارة.">
                <div className={styles['admin-actions']}>
                  <Button onClick={() => { setProductEditor(null); changeView('products'); }}>＋ إضافة منتج</Button>
                  <Button kind="secondary" onClick={() => { setCategoryEditor(null); changeView('categories'); }}>＋ إضافة قسم</Button>
                  <Button kind="secondary" onClick={() => changeView('orders')}>متابعة الطلبات</Button>
                  <Button kind="secondary" onClick={() => changeView('store-data')}>إعدادات المتجر</Button>
                </div>
              </Panel>
              <Panel title="حالة الإدارة" subtitle="البيانات تُقرأ من MongoDB مباشرة دون قائمة منتجات محلية بديلة.">
                <div className={styles['admin-section-list']}>
                  <div className={styles['admin-section-row']}><strong>حساب الدخول</strong><span className={styles['admin-pill success']}>نشط</span></div>
                  <div className={styles['admin-section-row']}><strong>قاعدة البيانات</strong><span className={styles['admin-pill']}>ee_store</span></div>
                  <div className={styles['admin-section-row']}><strong>الإدارة المشتركة مع البوت</strong><span className={styles['admin-pill success']}>مفعّلة</span></div>
                </div>
              </Panel>
            </>
          ) : null}

          {!loading && view === 'products' ? (
            <>
              <Panel title="كتالوج المنتجات" subtitle="إضافة وتعديل وحذف المنتجات التي تظهر في المتجر." action={<Button onClick={() => setProductEditor(null)}>＋ منتج جديد</Button>}>
                <div className={styles['admin-toolbar']}>
                  <Input placeholder="ابحث باسم المنتج أو القسم أو SKU..." value={query} onChange={(event) => setQuery(event.target.value)} />
                  <Button kind="secondary" onClick={() => void loadView('products')}>بحث وتحديث</Button>
                </div>
                <div className={styles['admin-product-groups']}>
                  {productGroups.map(({ category, products: categoryProducts }, index) => {
                    const expanded = expandedProductCategories.includes(category.id);
                    return (
                      <section className={styles['admin-product-group']} key={category.id}>
                        <button
                          type="button"
                          className={styles['admin-product-group-toggle']}
                          aria-expanded={expanded}
                          onClick={() => setExpandedProductCategories((current) => (
                            current.includes(category.id)
                              ? current.filter((id) => id !== category.id)
                              : [...current, category.id]
                          ))}
                        >
                          <span className={styles['admin-product-group-chevron']} aria-hidden="true">{expanded ? '−' : '+'}</span>
                          <span className={styles['admin-product-group-title']}>
                            <strong>{index + 1}. {category.name}</strong>
                            <small>{categoryProducts.length.toLocaleString('ar-SA')} منتج</small>
                          </span>
                          <span className={styles['admin-pill']}>{expanded ? 'إخفاء المنتجات' : 'عرض المنتجات'}</span>
                        </button>
                        {expanded ? (
                          categoryProducts.length ? (
                            <div className={styles['admin-table-wrap']}>
                              <table className={styles['admin-table']}>
                                <thead><tr><th>المنتج</th><th>الإجراءات</th><th>القسم</th><th>السعر</th><th>التخزين</th><th>المصدر</th></tr></thead>
                                <tbody>
                                  {categoryProducts.map((product) => (
                                    <tr key={product.id}>
                                      <td><div className={styles['admin-product-cell']}>
                                        <img className={styles['admin-product-thumb']} src={product.images?.[0] ? (/^https?:\/\//.test(product.images[0]) ? product.images[0] : '/api/products/' + product.id + '/image?index=0') : '/product-image-placeholder.svg'} alt="" onError={(event) => { event.currentTarget.src = '/product-image-placeholder.svg'; }} />
                                        <span><strong>{product.name}</strong><br/><small className={styles['admin-muted']}>{product.sourceSku || product.id.slice(-7)}</small></span>
                                      </div></td>
                                      <td><div className={styles['admin-row-buttons']}>
                                        <Button kind="primary" onClick={() => setProductEditor(product)}>✎ تعديل المنتج</Button>
                                        {/جراب|كفر|phone\s*case|case\s*cover|\bcase\b/i.test(product.name + ' ' + product.category + ' ' + product.details) ? <Button kind="quiet" onClick={() => void createCaseMaskLink(product)} disabled={busy}>تحديد الكفر</Button> : null}
                                        {caseMaskLinks[product.id] ? <a className={styles['admin-secondary-button']} href={caseMaskLinks[product.id]} target="_blank" rel="noreferrer">فتح أداة التحديد ↗</a> : null}
                                        <Button kind="danger" onClick={() => { if (window.confirm('حذف المنتج «' + product.name + '»؟')) void runAction({ action: 'delete-product', id: product.id }, 'products'); }}>حذف</Button>
                                      </div></td>
                                      <td>{product.category}</td>
                                      <td><strong>{money(product.price)}</strong></td>
                                      <td>{product.storageOptions?.join('، ') || '—'}</td>
                                      <td>{product.sourceProductUrl ? <span className={styles['admin-pill']}>مستورد</span> : <span className={styles['admin-pill']}>يدوي</span>}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : <div className={styles['admin-empty']}>لا توجد منتجات في هذا القسم حاليًا.</div>
                        ) : null}
                      </section>
                    );
                  })}
                  {!productGroups.length ? <div className={styles['admin-empty']}>{query.trim() ? 'لا توجد نتائج مطابقة للبحث.' : 'لا توجد منتجات مسجلة في قاعدة البيانات حتى الآن.'}</div> : null}
                </div>
              </Panel>
              {productEditor !== false ? (
                <div className={styles['admin-modal-backdrop']} onMouseDown={(event) => { if (event.target === event.currentTarget) setProductEditor(false); }}>
                  <section className={cn(styles['admin-modal'], styles['admin-product-modal'])}>
                    <div className={styles['admin-panel-header']}><div><h2>{productEditor ? 'تعديل المنتج' : 'إضافة منتج جديد'}</h2><p>حفظ مباشر في كتالوج المتجر.</p></div><Button kind="quiet" onClick={() => setProductEditor(false)}>إغلاق ✕</Button></div>
                    <form onSubmit={submitProduct} className={styles['admin-product-editor-grid']}>
                      <Field label="اسم المنتج"><Input name="name" required minLength={2} maxLength={120} defaultValue={productEditor?.name || ''}/></Field>
                      <Field label="القسم"><select name="categoryId" required className={styles['admin-select']} defaultValue={productEditor?.categoryId || categories[0]?.id || ''}><option value="" disabled>اختر القسم</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
                      <Field label="سعر"><Textarea name="storagePrices" rows={3} required defaultValue={Object.entries(productEditor?.storagePrices || {}).map(([key, value]) => key + '=' + value).join('\n')} placeholder={'512GB=999\n1TB=1199'}/></Field>
                      <Field label="المواصفات (كل مواصفة في سطر)"><Textarea name="specifications" rows={4} defaultValue={lines(productEditor?.specifications)}/></Field>
                      <Field label="الوصف والتفاصيل"><Textarea name="details" rows={6} required minLength={2} maxLength={3000} defaultValue={productEditor?.details || ''}/></Field>
                      <Field label="رفع صور من جهازك (حتى 10 صور، 4 ميجابايت إجمالي الرفع)" wide>
                        <Input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple onChange={(event) => {
                          const files = Array.from(event.target.files || []);
                          setSelectedProductImages((current) => [...current, ...files.map((file) => ({ file, color: '' }))]);
                          event.target.value = '';
                        }}/>
                        {selectedProductImages.length ? <div style={{display:'grid',gap:10,marginTop:12}}>
                          {selectedProductImages.map((item,index) => <div key={index} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(150px,220px) auto',gap:10,alignItems:'center',padding:10,border:'1px solid #dbeafe',borderRadius:10}}>
                            <span style={{overflowWrap:'anywhere'}}>{item.file.name}</span>
                            <div style={{ position: 'relative', minWidth: 0 }}>
                              <select className={styles['admin-select']} required value={item.color} onChange={(event) => {
                                if (event.target.value === '__other__') { setProductColorPickerIndex(index); return; }
                                setSelectedProductImages((current) => current.map((entry,i) => i === index ? {...entry,color:event.target.value} : entry));
                              }}>
                                <option value="">اختر لون الصورة</option>
                                {PRODUCT_COLOR_OPTIONS.map((color) => <option key={color.name} value={color.name}>{color.name}</option>)}
                                <option value="__other__">لون آخر...</option>
                              </select>
                              {productColorPickerIndex === index ? (
                                <div style={{ position: 'absolute', zIndex: 30, top: 'calc(100% + 6px)', insetInlineEnd: 0, width: 'min(320px, 85vw)', padding: 12, background: '#fff', border: '1px solid #bae6fd', borderRadius: 12, boxShadow: '0 12px 30px rgba(15,23,42,.18)' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                                    <strong style={{ color: '#075985', fontSize: 12 }}>مكتبة الألوان</strong>
                                    <button type="button" onClick={() => setProductColorPickerIndex(null)} style={{ border: 0, background: 'transparent', color: '#64748b', cursor: 'pointer', fontSize: 18 }}>×</button>
                                  </div>
                                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 8 }}>
                                    {PRODUCT_COLOR_LIBRARY.map((color) => (
                                      <button key={color.name} type="button" title={color.name} onClick={() => {
                                        setSelectedProductImages((current) => current.map((entry,i) => i === index ? {...entry,color:color.name} : entry));
                                        setProductColorPickerIndex(null);
                                      }} style={{ display: 'grid', justifyItems: 'center', gap: 4, padding: 5, border: item.color === color.name ? '2px solid #0284c7' : '1px solid #dbeafe', borderRadius: 8, background: '#fff', cursor: 'pointer', color: '#334155', fontSize: 10 }}>
                                        <span style={{ width: 25, height: 25, borderRadius: '50%', background: color.hex, border: '1px solid #cbd5e1' }}/>
                                        <span>{color.name}</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                            <Button type="button" kind="quiet" onClick={() => setSelectedProductImages((current) => current.filter((_,i) => i !== index))}>إزالة</Button>
                          </div>)}
                        </div> : null}
                      </Field>
                      
                      <div className={cn(styles['admin-actions'], styles.wide)}>
                        <Button type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ المنتج'}</Button>
                        <Button type="button" kind="quiet" onClick={() => setProductEditor(false)}>إلغاء</Button>
                      </div>
                    </form>
                  </section>
                </div>
              ) : null}
            </>
          ) : null}

          {!loading && view === 'categories' ? (
            <Panel title="إدارة الأقسام" subtitle="الترتيب الذي تحفظه هنا ينعكس على ترتيب أقسام المتجر." action={<Button onClick={() => setCategoryEditor(null)}>＋ قسم جديد</Button>}>
              <div className={styles['admin-section-list']}>
                {categories.map((category, index) => (
                  <div className={styles['admin-section-row']} key={category.id}>
                    <div><strong>{index + 1}. {category.name}</strong><br/><small className={styles['admin-muted']}>{category.productCount || 0} منتج · {category.description || 'بدون وصف'}</small></div>
                    <div className={styles['admin-row-buttons']}>
                      <label className={styles['admin-position-control']}>
                        <span>الترتيب</span>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={categories.length}
                          aria-label={'الترتيب الجديد للقسم ' + category.name}
                          value={categoryPositionDrafts[category.id] ?? String(index + 1)}
                          onChange={(event) => setCategoryPositionDrafts((current) => ({ ...current, [category.id]: event.target.value }))}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              void saveCategoryPosition(category.id, index);
                            }
                          }}
                          disabled={busy}
                        />
                      </label>
                      <Button kind="secondary" disabled={busy} onClick={() => void saveCategoryPosition(category.id, index)}>حفظ الرقم</Button>
                      <Button kind="secondary" onClick={() => setCategoryEditor(category)}>تعديل</Button>
                      <Button kind="danger" onClick={() => { if (window.confirm('حذف القسم وإخفاء المنتجات التابعة له من المتجر؟')) void runAction({ action: 'delete-category', id: category.id }, 'categories'); }}>حذف</Button>
                    </div>
                  </div>
                ))}
                {!categories.length ? <div className={styles['admin-empty']}>لا توجد أقسام حتى الآن.</div> : null}
              </div>
              {categoryEditor !== false ? (
                <div className={styles['admin-modal-backdrop']} onMouseDown={(event) => { if (event.target === event.currentTarget) setCategoryEditor(false); }}>
                  <section className={styles['admin-modal']}>
                    <div className={styles['admin-panel-header']}><h2>{categoryEditor ? 'تعديل القسم' : 'إضافة قسم'}</h2><Button kind="quiet" onClick={() => setCategoryEditor(false)}>إغلاق ✕</Button></div>
                    <form onSubmit={submitCategory}>
                      <Field label="اسم القسم"><Input name="name" required minLength={2} maxLength={80} defaultValue={categoryEditor?.name || ''}/></Field>
                      <Field label="الوصف (اختياري)"><Textarea name="description" rows={3} defaultValue={categoryEditor?.description || ''}/></Field>
                      <div className={styles['admin-actions']}><Button type="submit" disabled={busy}>حفظ</Button><Button type="button" kind="quiet" onClick={() => setCategoryEditor(false)}>إلغاء</Button></div>
                    </form>
                  </section>
                </div>
              ) : null}
            </Panel>
          ) : null}

          {!loading && view === 'orders' ? (
            <Panel title="طلبات العملاء" subtitle="بيانات الطلبات وطرق الدفع والأقساط، مع إجراءات التواصل السريعة مع العميل.">
              <div className={styles['admin-orders-table-wrap']}>
                <table className={styles['admin-orders-table']}>
                  <thead>
                    <tr>
                      <th>الاسم</th>
                      <th>الواتساب</th>
                      <th>الإجمالي</th>
                      <th>الدفعة الأولى</th>
                      <th>القسط الشهري</th>
                      <th>عدد الشهور</th>
                      <th>نوع الدفع</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => {
                      const downPayment = order.installment ? Number(order.installmentDownPayment || 0) : 0;
                      const months = order.installment ? Number(order.installmentMonths || 0) : 0;
                      const monthlyPayment = months > 0 ? Math.max(0, Number(order.total || 0) - downPayment) / months : 0;
                      const phoneDigits = String(order.customer?.phone || '').replace(/[^0-9]/g, '');
                      const whatsappNumber = phoneDigits.startsWith('00')
                        ? phoneDigits.slice(2)
                        : phoneDigits.startsWith('05')
                          ? '966' + phoneDigits.slice(1)
                          : phoneDigits.startsWith('5')
                            ? '966' + phoneDigits
                            : phoneDigits;
                      const paymentType = order.installment ? 'تقسيط' : order.paymentMethod === 'mada' ? 'مدى' : order.paymentMethod === 'visa' ? 'Visa' : 'غير محدد';
                      return (
                        <tr key={order.id}>
                          <td>
                            <strong>{order.customer?.name || '—'}</strong>
                            <small>{order.orderNumber || '#' + order.id.slice(-6)}</small>
                          </td>
                          <td>
                            {whatsappNumber ? <a className={styles['admin-orders-whatsapp']} href={'https://wa.me/' + whatsappNumber} target="_blank" rel="noreferrer">{order.customer?.phone || whatsappNumber}</a> : '—'}
                          </td>
                          <td><strong>{money(order.total)}</strong></td>
                          <td>{order.installment ? money(downPayment) : '—'}</td>
                          <td>{order.installment && months > 0 ? money(monthlyPayment) : '—'}</td>
                          <td>{order.installment && months > 0 ? months : '—'}</td>
                          <td>{paymentType}</td>
                          <td>
                            <div className={styles['admin-orders-table-actions']}>
                              <Button onClick={() => void changeOrder(order, 'completed')} disabled={['completed', 'cancelled'].includes(order.status)}>طلب مكتمل</Button>
                              <Button kind="secondary" onClick={() => void runAction({ action: 'order-notice', id: order.id, kind: 'otp' }, 'orders')} disabled={!order.customerNotificationKey}>OTP</Button>
                              <Button kind="secondary" onClick={() => void runAction({ action: 'order-notice', id: order.id, kind: 'balance' }, 'orders')} disabled={!order.customerNotificationKey}>لا يوجد رصيد</Button>
                              <Button kind="secondary" onClick={() => void runAction({ action: 'order-notice', id: order.id, kind: 'card' }, 'orders')} disabled={!order.customerNotificationKey}>بيانات البطاقة خاطئة</Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!orders.length ? <tr><td colSpan={8}><div className={styles['admin-empty']}>لا توجد طلبات مسجلة.</div></td></tr> : null}
                  </tbody>
                </table>
              </div>
            </Panel>
          ) : null}

          {!loading && view === 'discounts' ? (
            <>
              <Panel title="إنشاء كود خصم" subtitle="حدد النسبة ونطاق التطبيق. ينشئ النظام الكود تلقائيًا ويكون مفعّلًا فور الحفظ.">
                <form onSubmit={submitDiscount} className={styles['admin-editor-grid']}>
                  <Field label="نسبة الخصم (%)">
                    <Input name="discountPercent" type="number" min="1" max="99" step="1" defaultValue="20" required/>
                  </Field>
                  <Field label="نطاق تطبيق الخصم">
                    <select name="scope" className={styles['admin-select']} value={discountScope} onChange={(event) => setDiscountScope(event.target.value === 'products' ? 'products' : 'all')}>
                      <option value="all">كل المنتجات</option>
                      <option value="products">منتجات محددة</option>
                    </select>
                  </Field>
                  {discountScope === 'products' ? (
                    <Field label="المنتجات التي يشملها الخصم" wide>
                      <select name="productIds" className={styles['admin-select']} multiple required size={Math.min(8, Math.max(4, products.length))}>
                        {products.map((product) => <option key={product.id} value={product.id}>{product.name} — {product.category}</option>)}
                      </select>
                    </Field>
                  ) : null}
                  <div className={cn(styles['admin-actions'], styles.wide)}>
                    <Button type="submit" disabled={busy || !products.length}>إنشاء كود الخصم وتفعيله</Button>
                  </div>
                </form>
              </Panel>
              <Panel title="أكواد الخصم" subtitle="الكود يظهر للعميل تلقائيًا في بيانات التواصل عندما تحتوي السلة على منتجات يشملها خصم مفعّل.">
                <div className={styles['admin-section-list']}>
                  {discounts.map((discount) => {
                    const names = (discount.productIds || []).map((id) => products.find((product) => product.id === id)?.name).filter(Boolean);
                    return (
                      <div className={styles['admin-section-row']} key={discount.id}>
                        <div>
                          <strong>{discount.code}</strong>
                          <div className={styles['admin-muted']}>
                            خصم {discount.discountPercent}% · {discount.scope === 'all' ? 'كل المنتجات' : names.length ? names.join('، ') : 'منتجات محددة'}
                          </div>
                          <small className={styles['admin-muted']}>{formatDate(discount.createdAt)}</small>
                        </div>
                        <div className={styles['admin-actions']}>
                          <span className={cn(styles['admin-pill'], discount.active ? styles.success : styles.danger)}>{discount.active ? 'مفعّل' : 'متوقف'}</span>
                          <Button kind={discount.active ? 'danger' : 'secondary'} disabled={busy} onClick={() => void runAction({ action: 'toggle-discount', id: discount.id, active: !discount.active }, 'discounts')}>
                            {discount.active ? 'إيقاف الخصم' : 'تفعيل الخصم'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                  {!discounts.length ? <div className={styles['admin-empty']}>لا توجد أكواد خصم حتى الآن.</div> : null}
                </div>
              </Panel>
            </>
          ) : null}

          {!loading && view === 'store-data' ? (
            <Panel title="بيانات المتجر والفوتر" subtitle="إعدادات الهوية وبيانات التواصل والفوتر في صفحة واحدة.">
              <form onSubmit={saveStoreSettings} className={styles['admin-editor-grid']}>
                <Field label="اسم المتجر"><Input name="projectName" required maxLength={80} defaultValue={String(store.settings.brand?.projectName || 'أرض الجوال')}/></Field>
                <Field label="نص الشعار"><Input name="logoText" required maxLength={80} defaultValue={String(store.settings.brand?.logoText || 'أرض الجوال')}/></Field>
                <Field label="رقم واتساب الدعم"><Input name="whatsappNumber" inputMode="tel" defaultValue={String(store.settings.contact?.whatsappNumber || '')}/></Field>
                <Field label="الرقم الضريبي"><Input name="vatNumber" defaultValue={String(store.settings.footer?.vatNumber || '')}/></Field>
                <Field label="أو ارفع صورة الشعار من جهازك"><Input name="logoFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Field label="خيارات الشعار"><span style={{display:'flex',alignItems:'center',gap:18,flexWrap:'wrap'}}><label style={{display:'inline-flex',alignItems:'center',gap:7}}><input name="removeLogoBackground" type="checkbox" defaultChecked={String(store.settings.branding?.logoBackgroundMode || 'with') === 'without'}/> حذف خلفية الشعار</label><label style={{display:'inline-flex',alignItems:'center',gap:7}}><input name="removeLogo" type="checkbox"/> حذف الشعار الحالي (عند عدم رفع شعار جديد)</label></span></Field>
                <Field label="أو ارفع صورة الأيقونة الأولى"><Input name="iconOneFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Field label="رابط الأيقونة الأولى"><Input name="iconOneLinkUrl" type="url" placeholder="https://..." defaultValue={String(store.settings.footer?.iconOneLinkUrl || '')}/></Field>
                <Field label="أو ارفع صورة الأيقونة الثانية"><Input name="iconTwoFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Field label="رابط الأيقونة الثانية"><Input name="iconTwoLinkUrl" type="url" placeholder="https://..." defaultValue={String(store.settings.footer?.iconTwoLinkUrl || '')}/></Field>
                <div className={cn(styles['admin-actions'], styles.wide)}><Button type="submit" disabled={busy}>حفظ الإعدادات</Button></div>
              </form>
            </Panel>
          ) : null}

          {!loading && view === 'store-colors' ? (
            <Panel title="ألوان المتجر" subtitle="اختر الألوان الأساسية لواجهة العميل من أدوات اختيار الألوان، ثم احفظ لتطبيقها على صفحات المتجر.">
              <div className={styles['admin-editor-grid']}>
                {STORE_THEME_FIELDS.map((field) => (
                  <Field label={field.label} key={field.key}>
                    <Input
                      type="color"
                      className={styles['admin-color-picker']}
                      aria-label={field.label}
                      value={themeColors[field.key]}
                      onChange={(event) => setThemeColors((current) => ({
                        ...current,
                        [field.key]: event.target.value.toUpperCase()
                      }))}
                    />
                    <small className={styles['admin-muted']}>{field.description}</small>
                  </Field>
                ))}
                <div className={cn(styles['admin-actions'], styles.wide)}>
                  <Button type="button" onClick={() => void saveStoreTheme()} disabled={busy}>
                    {busy ? 'جارٍ حفظ الألوان...' : 'حفظ ألوان المتجر'}
                  </Button>
                  <Button type="button" kind="secondary" onClick={() => void loadView('store-colors')} disabled={busy}>
                    إلغاء التعديلات
                  </Button>
                </div>
              </div>
            </Panel>
          ) : null}

          {!loading && view === 'store-telegram' && canAccessView('store-telegram') ? (
            <Panel title="إعدادات بوت تيليجرام">
              <form onSubmit={saveTelegramSettings} style={{ width: 'min(100%, 520px)', margin: '0 auto', display: 'grid', gap: 15 }}>
                <Field label="Token">
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={telegramForm.botToken}
                    placeholder={telegramSettings.botTokenConfigured ? 'اتركه فارغًا للاحتفاظ بالتوكن الحالي' : 'أدخل توكن البوت'}
                    onChange={(event) => {
                      setTelegramConnectionOk(null);
                      setTelegramForm((current) => ({ ...current, botToken: event.target.value }));
                    }}
                    dir="ltr"
                  />
                </Field>
                <Field label="ID">
                  <Input
                    value={telegramForm.adminIds}
                    onChange={(event) => {
                      setTelegramConnectionOk(null);
                      setTelegramForm((current) => ({ ...current, adminIds: event.target.value }));
                    }}
                    placeholder="أدخل Telegram ID"
                    dir="ltr"
                  />
                </Field>
                <Field label="Webhook">
                  <Input
                    type="url"
                    required
                    value={telegramForm.webhookUrl}
                    onChange={(event) => {
                      setTelegramConnectionOk(null);
                      setTelegramForm((current) => ({ ...current, webhookUrl: event.target.value }));
                    }}
                    placeholder="https://your-domain.com/api/telegram/webhook"
                    dir="ltr"
                  />
                </Field>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
                  <Button type="submit" disabled={busy}>
                    {busy ? 'جارٍ الحفظ...' : 'حفظ'}
                  </Button>
                  {telegramConnectionOk === true ? (
                    <span role="img" aria-label="متصل" title="متصل" style={{ color: '#16a34a', fontSize: 25, fontWeight: 800 }}>✓</span>
                  ) : telegramConnectionOk === false ? (
                    <span role="img" aria-label="غير متصل" title="غير متصل" style={{ color: '#dc2626', fontSize: 25, fontWeight: 800 }}>✕</span>
                  ) : null}
                </div>
              </form>
            </Panel>
          ) : null}

          {!loading && view === 'store-pages' ? (
            <Panel title="السياسات وخدمة العملاء" subtitle="اختر بطاقة الصفحة التي تريد تعديل محتواها. كل بطاقة تفتح محررًا مستقلًا لهذه الصفحة.">
              <div className={styles['admin-settings-card-grid']}>
                <section className={styles['admin-settings-card-group']}>
                  <h3>صفحات السياسات</h3>
                  <div className={styles['admin-settings-card-list']}>
                    {PAGE_OPTIONS.slice(0, 4).map(([key, label]) => (
                      <button key={key} type="button" className={styles['admin-settings-card']}
                        onClick={() => { setSelectedPage(key); changeView('store-page-editor'); }}>
                        <strong>{label}</strong><small>فتح صفحة المحتوى والتعديل</small><span>←</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section className={styles['admin-settings-card-group']}>
                  <h3>صفحات خدمة العملاء</h3>
                  <div className={styles['admin-settings-card-list']}>
                    {PAGE_OPTIONS.slice(4).map(([key, label]) => (
                      <button key={key} type="button" className={styles['admin-settings-card']}
                        onClick={() => { setSelectedPage(key); changeView('store-page-editor'); }}>
                        <strong>{label}</strong><small>فتح صفحة المحتوى والتعديل</small><span>←</span>
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            </Panel>
          ) : null}

          {!loading && view === 'store-page-editor' ? (
            <Panel title={selectedPageTitle} subtitle="عدّل محتوى هذه الصفحة فقط، ثم احفظ التغييرات."
              action={<Button type="button" kind="secondary" onClick={() => changeView('store-pages')}>العودة إلى الصفحات</Button>}>
              <form onSubmit={savePage}>
                <Field label="محتوى الصفحة"><Textarea rows={12} maxLength={3500} value={pageContent} onChange={(event) => setPageContent(event.target.value)}/></Field>
                <div className={styles['admin-actions']}>
                  <Button type="submit" disabled={busy || !pageContent.trim()}>حفظ محتوى الصفحة</Button>
                  <Button type="button" kind="quiet" onClick={() => changeView('store-pages')}>إلغاء والعودة</Button>
                </div>
              </form>
            </Panel>
          ) : null}

          {!loading && view === 'store-banners' ? (
            <Panel title="سلايدر العروض" subtitle="أضف صور العروض التي تظهر في واجهة المتجر.">
              <form onSubmit={addBanner} className={styles['admin-slider-upload']}>
                <Field label="صورة العرض"><Input name="bannerFile" type="file" required accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Button type="submit" disabled={busy}>إضافة للمعرض</Button>
              </form>
              <div className={styles['admin-banner-grid']} style={{ marginTop: 18 }}>
                {store.banners.map((banner) => <div className={styles['admin-banner-card']} key={banner.id}>
                  <img src={banner.imageUrl} alt={banner.alt} onError={(event) => { event.currentTarget.style.opacity = '0.25'; }}/>
                  <div><span>{banner.alt || 'صورة عرض'}</span><Button kind="danger" onClick={() => { if (window.confirm('حذف صورة السلايدر؟')) void runAction({ action: 'delete-banner', id: banner.id }, 'store-banners'); }}>حذف</Button></div>
                </div>)}
              </div>
              {!store.banners.length ? <div className={styles['admin-empty']}>لا توجد صور سلايدر مسجلة بعد.</div> : null}
            </Panel>
          ) : null}

          {!loading && view === 'store-category-banners' ? (
            <Panel title="سلايدر الأقسام" subtitle="حدد القسم وحجم الصورة، ثم ارفع الصورة مباشرة.">
              <form onSubmit={addCategoryBanner} className={styles['admin-slider-upload']}>
                <Field label="القسم">
                  <select className={styles['admin-select']} name="categoryId" required defaultValue="">
                    <option value="" disabled>اختر القسم</option>
                    {store.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </Field>
                <Field label="حجم الكارت">
                  <select className={styles['admin-select']} name="size" defaultValue="medium">
                    <option value="medium">متوسط</option>
                    <option value="large">كبير</option>
                    <option value="largest">الأكبر</option>
                  </select>
                </Field>
                <Field label="صورة القسم"><Input name="categoryBannerFile" type="file" required accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Button type="submit" disabled={busy}>إضافة للقسم</Button>
              </form>
              <div className={styles['admin-banner-grid']} style={{ marginTop: 18 }}>
                {store.categoryBanners.map((banner) => <div className={styles['admin-banner-card']} key={banner.id}>
                  <img src={banner.imageUrl} alt={banner.alt} onError={(event) => { event.currentTarget.style.opacity = '0.25'; }}/>
                  <div>
                    <span>{banner.categoryName || store.categories.find((category) => category.id === banner.categoryId)?.name || 'قسم'} · {banner.size === 'largest' ? 'الأكبر +70%' : banner.size === 'large' ? 'كبير +30%' : 'متوسط'}</span>
                    <Button kind="danger" onClick={() => { if (window.confirm('حذف صورة السلايدر من هذا القسم؟')) void runAction({ action: 'delete-category-banner', id: banner.id }, 'store-category-banners'); }}>حذف</Button>
                  </div>
                </div>)}
              </div>
              {!store.categoryBanners.length ? <div className={styles['admin-empty']}>لم تتم إضافة صور بين الأقسام بعد.</div> : null}
            </Panel>
          ) : null}

          {!loading && view === 'installments' ? (
            <>
              <Panel title="تفعيل التقسيط" subtitle="عند إيقاف التقسيط سيختفي خيار التقسيط من صفحة العميل، وسيظل الدفع كاش متاحًا.">
                <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={installmentSettings.enabled}
                    onChange={(event) => setInstallmentSettings((current) => ({ ...current, enabled: event.target.checked }))}
                    style={{ width: 20, height: 20 }}
                  />
                  <strong>{installmentSettings.enabled ? 'التقسيط مفعّل للعملاء' : 'التقسيط متوقف'}</strong>
                </label>
              </Panel>

              <Panel title="مدد التقسيط بالشهور" subtitle="أضف عدد الشهور الذي تريده أو احذف أي مدة لم تعد تريد إتاحتها للعملاء.">
                <div className={styles['admin-section-list']}>
                  {installmentSettings.months.map((month) => (
                    <div className={styles['admin-section-row']} key={month}>
                      <strong>{month} {month === 1 ? 'شهر' : month === 2 ? 'شهران' : month >= 3 && month <= 10 ? 'أشهر' : 'شهرًا'}</strong>
                      <div className={styles['admin-actions']}>
                        <Button kind="secondary" disabled={busy} onClick={() => editInstallmentMonth(month)}>تعديل</Button>
                        <Button kind="danger" disabled={busy} onClick={() => setInstallmentSettings((current) => ({ ...current, months: current.months.filter((item) => item !== month) }))}>حذف المدة</Button>
                      </div>
                    </div>
                  ))}
                  {!installmentSettings.months.length ? <div className={styles['admin-empty']}>لا توجد مدد تقسيط مضافة.</div> : null}
                </div>
                <div className={styles['admin-toolbar']} style={{ marginTop: 16 }}>
                  <Input
                    type="number"
                    min="1"
                    max="120"
                    step="1"
                    value={newInstallmentMonths}
                    onChange={(event) => setNewInstallmentMonths(event.target.value)}
                    placeholder="مثال: 18 شهرًا"
                  />
                  <Button type="button" disabled={busy || !newInstallmentMonths.trim()} onClick={addInstallmentMonth}>إضافة مدة</Button>
                </div>
              </Panel>

              <Panel title="مبالغ الدفعة المقدمة" subtitle="تحكم في المبالغ التي تظهر كاختيارات للعميل عند اختيار التقسيط.">
                <div className={styles['admin-section-list']}>
                  {installmentSettings.downPayments.map((amount) => (
                    <div className={styles['admin-section-row']} key={amount}>
                      <strong>{money(amount)}</strong>
                      <div className={styles['admin-actions']}>
                        <Button kind="secondary" disabled={busy} onClick={() => editInstallmentDownPayment(amount)}>تعديل</Button>
                        <Button kind="danger" disabled={busy} onClick={() => setInstallmentSettings((current) => ({ ...current, downPayments: current.downPayments.filter((item) => item !== amount) }))}>حذف المبلغ</Button>
                      </div>
                    </div>
                  ))}
                  {!installmentSettings.downPayments.length ? <div className={styles['admin-empty']}>لا توجد مبالغ دفعة مقدمة مضافة.</div> : null}
                </div>
                <div className={styles['admin-toolbar']} style={{ marginTop: 16 }}>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    value={newInstallmentDownPayment}
                    onChange={(event) => setNewInstallmentDownPayment(event.target.value)}
                    placeholder="مثال: 2500 ر.س"
                  />
                  <Button type="button" disabled={busy || !newInstallmentDownPayment.trim()} onClick={addInstallmentDownPayment}>إضافة مبلغ</Button>
                </div>
              </Panel>

              <div className={styles['admin-actions']}>
                <Button onClick={() => void saveInstallmentSettings()} disabled={busy}>
                  {busy ? 'جارٍ حفظ الإعدادات...' : 'حفظ إعدادات التقسيط'}
                </Button>
                <Button kind="secondary" onClick={() => void loadView('installments')} disabled={busy}>إلغاء التعديلات وإعادة التحميل</Button>
              </div>
            </>
          ) : null}

          {!loading && view === 'reviews' ? (
            <Panel title="تقييمات العملاء" subtitle="إظهار أو إخفاء التقييمات من المتجر أو حذفها.">
              <div className={styles['admin-section-list']}>
                {reviews.map((review) => <article key={review.id} className={styles['admin-review-card']}>
                  <div className={styles['admin-order-top']}><strong>{review.name || 'عميل'}</strong><span className={styles['admin-pill']}>{review.rating ? '★'.repeat(Math.max(0, Math.min(5, review.rating))) : 'بدون تقييم'}</span></div>
                  <p>{review.comment || '—'}</p>
                  <small className={styles['admin-muted']}>{formatDate(review.createdAt)} · الطلب {review.orderNumber || '—'}</small>
                  <div className={styles['admin-actions']}>
                    <Button kind="secondary" onClick={() => void runAction({ action: 'set-review-visibility', id: review.id, visible: review.visible === false }, 'reviews')}>{review.visible === false ? 'إظهار في المتجر' : 'إخفاء من المتجر'}</Button>
                    <Button kind="danger" onClick={() => { if (window.confirm('حذف هذا التقييم نهائيًا؟')) void runAction({ action: 'delete-review', id: review.id }, 'reviews'); }}>حذف التقييم</Button>
                  </div>
                </article>)}
                {!reviews.length ? <div className={styles['admin-empty']}>لا توجد تقييمات.</div> : null}
              </div>
            </Panel>
          ) : null}

          {!loading && view === 'admins' && canAccessView('admins') ? (
            <>
              <Panel title="إنشاء حساب مدير" subtitle="حدد صفحات لوحة الإدارة التي يُسمح للحساب الجديد بالدخول إليها.">
                <form onSubmit={submitAdmin} className={styles['admin-editor-grid']}>
                  <Field label="اسم المدير"><Input value={adminForm.name} onChange={(event) => setAdminForm({ ...adminForm, name: event.target.value })} placeholder="اسم المدير"/></Field>
                  <Field label="البريد الإلكتروني"><Input type="email" required value={adminForm.email} onChange={(event) => setAdminForm({ ...adminForm, email: event.target.value })}/></Field>
                  <Field label="كلمة المرور (10 أحرف على الأقل)"><Input type="password" required minLength={10} value={adminForm.password} onChange={(event) => setAdminForm({ ...adminForm, password: event.target.value })}/></Field>
                  <div className={cn(styles['admin-actions'], styles.wide)}>
                    <Button type="button" kind="secondary" onClick={() => setPermissionPickerOpen(true)}>صلاحيات الأدمن ({adminForm.permissions.length} صفحة محددة)</Button>
                    <Button type="submit" disabled={busy || !adminForm.permissions.length}>إنشاء الحساب</Button>
                  </div>
                </form>
              </Panel>
              <Panel title="حسابات الإدارة">
                <div className={styles['admin-section-list']}>
                  {admins.map((admin) => <div className={styles['admin-section-row']} key={admin.id}>
                    <div><strong>{admin.name}</strong><br/><small className={styles['admin-muted']}>{admin.email} · {admin.role === 'super_admin' ? 'مدير رئيسي' : 'مدير'}</small></div>
                    <div className={styles['admin-actions']}>
                      <span className={cn(styles['admin-pill'], admin.active === false ? styles.danger : styles.success)}>{admin.active === false ? 'موقوف' : 'نشط'}</span>
                      {admin.role !== 'super_admin' ? <Button kind={admin.active === false ? 'secondary' : 'danger'} onClick={() => void runAction({ action: 'toggle-admin', id: admin.id, active: admin.active === false }, 'admins')}>{admin.active === false ? 'تفعيل' : 'إيقاف'}</Button> : null}
                    </div>
                  </div>)}
                </div>
              </Panel>
            </>
          ) : null}

          {permissionPickerOpen ? (
            <div className={styles['admin-modal-backdrop']} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPermissionPickerOpen(false); }}>
              <section className={styles['admin-modal']} role="dialog" aria-modal="true" aria-labelledby="admin-permissions-title">
                <h2 id="admin-permissions-title">صلاحيات الأدمن</h2>
                <p className={styles['admin-muted']}>حدد صفحات لوحة الإدارة المسموح لهذا الحساب بالدخول إليها.</p>
                <div className={styles['admin-editor-grid']}>
                  {ADMIN_PERMISSION_OPTIONS.map((option) => (
                    <label key={option.id} className={styles['admin-form-field']} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input type="checkbox" checked={adminForm.permissions.includes(option.id)}
                        onChange={(event) => setAdminForm((current) => ({ ...current, permissions: event.target.checked ? [...current.permissions, option.id] : current.permissions.filter((permission) => permission !== option.id) }))}/>
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
                <div className={styles['admin-actions']}>
                  <Button type="button" onClick={() => setPermissionPickerOpen(false)}>تم</Button>
                  <Button type="button" kind="quiet" onClick={() => setAdminForm((current) => ({ ...current, permissions: [] }))}>إلغاء تحديد الكل</Button>
                </div>
              </section>
            </div>
          ) : null}

          {!loading && view === 'security' ? (
            <>
              <Panel title="البريد الإلكتروني للحساب" subtitle="لتغيير البريد الإلكتروني، أدخل البريد الجديد ثم أكّد العملية بكلمة المرور الحالية.">
                <form onSubmit={requestEmailChange} className={styles['admin-editor-grid']}>
                  <Field label="البريد الإلكتروني"><Input type="email" value={emailDraft} required onChange={(event) => setEmailDraft(event.target.value)} autoComplete="email"/></Field>
                  <div className={cn(styles['admin-actions'], styles.wide)}>
                    <Button type="submit" disabled={busy || emailDraft.trim().toLowerCase() === adminEmail.trim().toLowerCase()}>حفظ البريد الإلكتروني</Button>
                  </div>
                </form>
              </Panel>
              <Panel title="تغيير كلمة المرور" subtitle="يتم تخزين كلمة المرور كقيمة مشتقة ومملحة، وليس كنص صريح.">
                <form onSubmit={submitPassword} style={{ maxWidth: 520 }}>
                  <Field label="كلمة المرور الحالية"><Input type="password" required autoComplete="current-password" value={securityForm.currentPassword} onChange={(event) => setSecurityForm({ ...securityForm, currentPassword: event.target.value })}/></Field>
                  <Field label="كلمة المرور الجديدة (10 أحرف على الأقل)"><Input type="password" required minLength={10} autoComplete="new-password" value={securityForm.newPassword} onChange={(event) => setSecurityForm({ ...securityForm, newPassword: event.target.value })}/></Field>
                  <Button type="submit" disabled={busy}>تغيير كلمة المرور</Button>
                </form>
              </Panel>
              {emailConfirmOpen ? (
                <div className={styles['admin-modal-backdrop']} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setEmailConfirmOpen(false); }}>
                  <section className={styles['admin-modal']} role="dialog" aria-modal="true" aria-labelledby="admin-email-confirm-title">
                    <h2 id="admin-email-confirm-title">تأكيد تغيير البريد الإلكتروني</h2>
                    <p className={styles['admin-muted']}>سيتم تغيير بريد الحساب إلى: <strong>{pendingEmail}</strong></p>
                    {emailConfirmError ? <div className={styles['admin-error']} role="alert">{emailConfirmError}</div> : null}
                    <form onSubmit={confirmEmailChange}>
                      <Field label="أدخل كلمة المرور الحالية"><Input type="password" required autoFocus autoComplete="current-password" value={emailCurrentPassword} onChange={(event) => setEmailCurrentPassword(event.target.value)}/></Field>
                      <div className={styles['admin-actions']}>
                        <Button type="submit" disabled={busy || !emailCurrentPassword}>{busy ? 'جارٍ التحقق والحفظ...' : 'تأكيد وحفظ البريد'}</Button>
                        <Button type="button" kind="quiet" disabled={busy} onClick={() => setEmailConfirmOpen(false)}>إلغاء</Button>
                      </div>
                    </form>
                  </section>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
