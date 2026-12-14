import { createHash, randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';
import { DEFAULT_INSTALLMENT_SETTINGS, getInstallmentSettings } from '@/lib/installment-settings';
import { getAdminFromRequest, ensureBootstrapAdmin, hashAdminPassword, ADMIN_PERMISSION_KEYS } from '@/lib/admin-auth';
import { listCategories, sortStoreCategoriesBySourceOrder, type StoreCategory, type StoredProduct } from '@/lib/catalog';
import { discoverAlBragCategoryProductUrls, discoverAlBragProductUrls, importAlBragProduct } from '@/lib/source-product-importer';
import { isPhoneCaseProduct } from '@/lib/phone-case';
import { DEFAULT_STORE_THEME, STORE_THEME_FIELDS, isStoreThemeColor, normalizeStoreTheme } from '@/lib/store-theme';
import { normalizeCustomerContactFields } from '@/lib/customer-contact-fields';
import { telegramApi } from '@/lib/telegram';
import { encryptTelegramSecret, getTelegramBotToken, getTelegramRuntimeSettings, getTelegramSettingsForAdmin, getTelegramWebhookSecret, normalizeTelegramAdminIds, validateTelegramWebhookUrl } from '@/lib/telegram-settings';
import {
  getCatalogImportJob,
  startCatalogImportJob,
  processNextCatalogImportBatch,
  stopCatalogImportJob,
  saveImportedSourceProduct
} from '@/lib/source-catalog-jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const NO_STORE = { 'cache-control': 'no-store, max-age=0, must-revalidate' };
const PAGE_KEYS: Record<string, { title: string; group: string }> = {
  privacy: { title: 'سياسة الخصوصية', group: 'policies' },
  terms: { title: 'الشروط والأحكام', group: 'policies' },
  returns: { title: 'الاستبدال والاسترجاع', group: 'policies' },
  warranty: { title: 'سياسة الضمان', group: 'policies' },
  shipping: { title: 'الشحن والتوصيل', group: 'customer-service' },
  'payment-methods': { title: 'طرق الدفع', group: 'customer-service' },
  ordering: { title: 'طلب الدفع والشراء', group: 'customer-service' },
  faq: { title: 'الأسئلة الشائعة', group: 'customer-service' }
};
const ORDER_STATUSES = ['new', 'confirmed', 'shipped', 'completed', 'cancelled'] as const;

type Body = Record<string, unknown>;

function textValue(value: unknown, max = 4000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function numberValue(value: unknown) {
  const parsed = typeof value === 'number' ? value : Number(String(value ?? '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٬,\s]/g, ''));
  return Number.isFinite(parsed) ? parsed : NaN;
}

function stringList(value: unknown, maxItems = 40, maxLength = 300): string[] {
  const values = Array.isArray(value)
    ? value
    : typeof value === 'string' ? value.split(/[\r\n,،;؛]+/) : [];
  return [...new Set(values.map((item) => String(item).trim()).filter(Boolean))].slice(0, maxItems).map((item) => item.slice(0, maxLength));
}

function priceMap(value: unknown, options: string[]) {
  const result: Record<string, number> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const price = numberValue(raw);
    if (options.includes(key) && Number.isFinite(price) && price > 0 && price <= 100000000) result[key] = price;
  }
  return result;
}

function serializeDocument<T extends { _id: ObjectId }>(document: T) {
  const { _id, ...rest } = document;
  return { ...rest, id: _id.toHexString() };
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
  }
}

async function authorized(request: NextRequest) {
  const db = await getDb();
  const admin = await getAdminFromRequest(db, request);
  return admin ? { db, admin } : null;
}

function hasAdminPermission(admin: { role: string; permissions?: string[] }, permission: string) {
  return admin.role === 'super_admin' || Boolean(admin.permissions?.includes(permission));
}

function permissionForAction(action: string): string | null {
  if (['save-installment-settings', 'reset-installment-settings'].includes(action)) return 'installments';
  if (['create-discount', 'toggle-discount'].includes(action)) return 'discounts';
  if (['save-product', 'delete-product', 'discover-category-catalog', 'discover-catalog', 'process-catalog-batch', 'stop-catalog-import', 'create-case-mask-session', 'preview-single-product', 'confirm-single-product'].includes(action)) return 'products';
  if (['save-category', 'delete-category', 'reorder-categories'].includes(action)) return 'categories';
  if (['update-order', 'order-notice'].includes(action)) return 'orders';
  if (action === 'save-store-settings') return 'store-data';
  if (action === 'save-customer-contact-fields') return 'store-contact';
  if (['save-store-theme', 'save-admin-colors', 'reset-store-colors'].includes(action)) return 'store-colors';
  if (action === 'save-store-page') return 'store-page-editor';
  if (['add-banner', 'add-banner-media', 'delete-banner', 'reset-store-banners'].includes(action)) return 'store-banners';
  if (['add-category-banner', 'add-category-banner-media', 'delete-category-banner', 'reset-category-banners'].includes(action)) return 'store-category-banners';
  if (['set-review-visibility', 'delete-review'].includes(action)) return 'reviews';
  if (['create-admin', 'toggle-admin'].includes(action)) return 'admins';
  if (['change-my-email', 'change-my-password'].includes(action)) return 'security';
  if (['save-telegram-settings', 'test-telegram-connection', 'update-telegram-webhook', 'refresh-telegram-status', 'create-telegram-admin-link'].includes(action)) return 'store-telegram';
  return null;
}

async function readView(db: Awaited<ReturnType<typeof getDb>>, view: string, request: NextRequest, adminEmail: string) {
  if (view === 'dashboard') {
    const [products, categories, orders, banners, reviews, activeOrders, shippedOrders, revenue] = await Promise.all([
      db.collection('products').countDocuments({ deleted: { $ne: true } }),
      db.collection('categories').countDocuments({ deleted: { $ne: true } }),
      db.collection('orders').countDocuments({}),
      db.collection('store_banners').countDocuments({ createdBySystem: { $ne: true } }),
      db.collection('customer_reviews').countDocuments({}),
      db.collection('orders').countDocuments({ status: { $in: ['new', 'confirmed'] } }),
      db.collection('orders').countDocuments({ status: 'shipped' }),
      db.collection('orders').aggregate([{ $match: { status: 'completed' } }, { $group: { _id: null, total: { $sum: '$total' } } }]).toArray()
    ]);
    return {
      stats: { products, categories, orders, banners, reviews, activeOrders, shippedOrders, completedRevenue: revenue[0]?.total || 0 },
      admin: { email: adminEmail }
    };
  }

  if (view === 'products') {
    const q = textValue(request.nextUrl.searchParams.get('q'), 100);
    const categoryId = textValue(request.nextUrl.searchParams.get('categoryId'), 40);
    const filter: Record<string, unknown> = { deleted: { $ne: true } };
    if (categoryId && ObjectId.isValid(categoryId)) filter.categoryId = categoryId;
    if (q) {
      const pattern = q.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/[{}]/g, '\\$&');
      filter.$or = [{ name: { $regex: pattern, $options: 'i' } }, { category: { $regex: pattern, $options: 'i' } }, { sourceSku: { $regex: pattern, $options: 'i' } }];
    }
    const products = await db.collection<StoredProduct>('products').find(filter)
      .project({ colorMask: 0 }).sort({ categoryId: 1, name: 1, _id: 1 }).toArray();
    return { products: products.map((product) => serializeDocument(product as StoredProduct)) };
  }

  if (view === 'categories') {
    const categories = sortStoreCategoriesBySourceOrder(await listCategories(db));
    const rows = await Promise.all(categories.map(async (category) => ({
      ...serializeDocument(category),
      productCount: await db.collection('products').countDocuments({
        $or: [{ categoryId: category._id.toHexString() }, { category: category.name }],
        deleted: { $ne: true }
      })
    })));
    return { categories: rows };
  }

  if (view === 'orders') {
    const orders = await db.collection('orders')
      .find({})
      .project({ cardNumber: 0, cvv: 0, expiryMonth: 0, expiryYear: 0, cardholderName: 0 })
      .sort({ createdAt: -1 }).limit(150).toArray();
    return { orders: orders.map((order) => {
      const { _id, ...rest } = order;
      return { ...rest, id: _id.toString() };
    }) };
  }

  if (view === 'discounts') {
    const discounts = await db.collection('store_discounts')
      .find({})
      .sort({ createdAt: -1, _id: -1 })
      .limit(100)
      .toArray();
    return { discounts: discounts.map((discount) => {
      const { _id, ...rest } = discount;
      return { ...rest, id: _id.toString() };
    }) };
  }

  if (view === 'import') {
    return { job: await getCatalogImportJob(db) };
  }

  if (view === 'store') {
    const [settings, pages, banners, categories, categoryBanners] = await Promise.all([
      db.collection<{ _id: string; [key: string]: any }>('store_settings').find({ _id: { $in: ['brand', 'contact', 'footer', 'branding', 'theme', 'customer-contact', 'admin-theme'] } })
        .project({ iconOneImageDataBase64: 0, iconTwoImageDataBase64: 0, iconOneImageSize: 0, iconTwoImageSize: 0 }).toArray(),
      db.collection<{ _id: string; [key: string]: any }>('store_pages').find({}).sort({ _id: 1 }).toArray(),
      db.collection('store_banners').find({ createdBySystem: { $ne: true } }).sort({ createdAt: 1, _id: 1 }).limit(12).toArray(),
      db.collection('categories').find({ deleted: { $ne: true } }).sort({ displayOrder: 1, createdAt: 1, _id: 1 }).toArray(),
      db.collection('category_banners').find({}).sort({ categoryId: 1, createdAt: 1, _id: 1 }).limit(240).toArray()
    ]);
    const settingsByKey = Object.fromEntries(settings.map((item) => [String(item._id), item]));
    return {
      settings: settingsByKey,
      pages: pages.map((page) => ({ key: String(page._id), title: page.title || PAGE_KEYS[String(page._id)]?.title || String(page._id), group: page.group || PAGE_KEYS[String(page._id)]?.group || 'other', content: page.content || '' })),
      banners: banners.map((banner) => ({
        id: String(banner._id),
        imageUrl: banner.imageUrl || (banner._id ? '/api/store-banners/' + String(banner._id) + '/image' : ''),
        alt: banner.alt || 'صورة عرض'
      })),
      categories: categories.map((category) => ({ id: String(category._id), name: String(category.name || '') })),
      categoryBanners: categoryBanners.map((banner) => ({
        id: String(banner._id),
        categoryId: String(banner.categoryId || ''),
        categoryName: String(banner.categoryName || ''),
        imageUrl: banner.imageUrl || '/api/category-banners/' + String(banner._id) + '/image',
        alt: banner.alt || 'صورة القسم',
        size: banner.size === 'large' || banner.size === 'largest' ? banner.size : 'medium'
      }))
    };
  }

  if (view === 'store-telegram') {
    return { telegram: await getTelegramSettingsForAdmin(db) };
  }

  if (view === 'reviews') {
    const reviews = await db.collection('customer_reviews').find({}).sort({ createdAt: -1 }).limit(150).toArray();
    return { reviews: reviews.map((review) => {
      const { _id, ...rest } = review;
      return { ...rest, id: String(_id) };
    }) };
  }

  if (view === 'installments') {
    return { settings: await getInstallmentSettings(db) };
  }

  if (view === 'admins') {
    await ensureBootstrapAdmin(db);
    const admins = await db.collection('admin_users').find({}).project({ passwordHash: 0, passwordSalt: 0 }).sort({ createdAt: 1 }).toArray();
    return { admins: admins.map((item) => {
      const { _id, ...rest } = item;
      return { ...rest, id: String(_id) };
    }) };
  }

  return null;
}

function colorImageMap(value: unknown, colors: string[]) {
  const result: Record<string, string> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const [color, image] of Object.entries(value as Record<string, unknown>)) {
    const key = color.trim().slice(0, 80);
    const ref = typeof image === 'string' ? image.trim().slice(0, 1500) : '';
    if (!key || !colors.includes(key) || !ref) continue;
    if (ref.startsWith('admin-media:')) {
      const id = ref.slice('admin-media:'.length);
      if (ObjectId.isValid(id)) result[key] = ref;
      continue;
    }
    try {
      const url = new URL(ref);
      if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) result[key] = ref;
    } catch {
      if (!/\s/.test(ref) && ref.length >= 12) result[key] = ref;
    }
  }
  return result;
}

function readProductPayload(body: Body) {
  const name = textValue(body.name, 120);
  const categoryId = textValue(body.categoryId, 40);
  const price = numberValue(body.price);
  const details = textValue(body.details, 3000);
  if (name.length < 2 || !ObjectId.isValid(categoryId) || !Number.isFinite(price) || price <= 0 || price > 100000000 || details.length < 2) {
    throw new Error('أدخل اسم المنتج والقسم والسعر والتفاصيل بصورة صحيحة.');
  }
  const colors = stringList(body.colors, 30, 80);
  const storageOptions = stringList(body.storageOptions, 30, 80);
  const storagePrices = priceMap(body.storagePrices, storageOptions);
  const specifications = stringList(body.specifications, 40, 300);
  const images = stringList(body.images, 10, 1500);
  const colorImages = colorImageMap(body.colorImages, colors);
  for (const image of images) {
    if (image.startsWith('admin-media:')) {
      if (!ObjectId.isValid(image.slice('admin-media:'.length))) throw new Error('معرّف صورة الإدارة غير صالح.');
      continue;
    }
    try {
      const url = new URL(image);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error();
    } catch {
      if (/\s/.test(image) || image.length < 12) throw new Error('كل صورة يجب أن تكون رابط HTTP(S) صالحًا أو معرّف صورة تيليجرام.');
    }
  }
  const oldPrice = numberValue(body.oldPrice);
  if (Number.isFinite(oldPrice) && oldPrice > 0 && oldPrice <= price) throw new Error('السعر السابق يجب أن يكون أكبر من السعر الحالي.');
  return { name, categoryId, price, details, colors, storageOptions, storagePrices, specifications, images, colorImages, oldPrice };
}

async function deactivateSupersededDiscounts(
  db: Awaited<ReturnType<typeof getDb>>,
  scope: 'all' | 'products',
  productIds: string[],
  now: Date,
  adminEmail: string,
  exceptId?: ObjectId
) {
  const collection = db.collection<{ _id?: ObjectId; active?: boolean; scope?: 'all' | 'products'; productIds?: string[]; updatedAt?: Date; updatedByAdminEmail?: string }>('store_discounts');
  const exclude = exceptId ? { _id: { $ne: exceptId } } : {};
  const audit = { updatedAt: now, updatedByAdminEmail: adminEmail };

  if (scope === 'all') {
    await collection.updateMany({ ...exclude, active: true }, { $set: { active: false, ...audit } });
    return;
  }

  await collection.updateMany(
    { ...exclude, active: true, scope: 'all' },
    { $set: { active: false, ...audit } }
  );

  if (!productIds.length) return;
  await collection.updateMany(
    { ...exclude, active: true, scope: 'products', productIds: { $in: productIds } },
    { $pull: { productIds: { $in: productIds } }, $set: audit }
  );
  await collection.updateMany(
    {
      ...exclude,
      active: true,
      scope: 'products',
      $or: [{ productIds: { $size: 0 } }, { productIds: { $exists: false } }]
    },
    { $set: { active: false, ...audit } }
  );
}

async function performAction(db: Awaited<ReturnType<typeof getDb>>, admin: { id: string; email: string; role: string; permissions?: string[] }, action: string, body: Body) {
  const now = new Date();

  if (action === 'reset-installment-settings') {
    await db.collection<{ _id: string; [key: string]: unknown }>('store_settings').updateOne(
      { _id: 'installment' },
      { $set: { ...DEFAULT_INSTALLMENT_SETTINGS, updatedAt: now, updatedByAdminEmail: admin.email } },
      { upsert: true }
    );
    return { message: 'تمت استعادة إعدادات التقسيط الافتراضية.' };
  }

  if (action === 'save-installment-settings') {
    if (typeof body.enabled !== 'boolean' || !Array.isArray(body.months) || !Array.isArray(body.downPayments)) {
      throw new Error('بيانات إعدادات التقسيط غير مكتملة.');
    }
    const maxCartProducts = body.maxCartProducts === null ? null : numberValue(body.maxCartProducts);
    if (maxCartProducts !== null && (!Number.isInteger(maxCartProducts) || maxCartProducts < 1 || maxCartProducts > 100)) {
      throw new Error('أدخل حدًا صحيحًا للسلة من 1 إلى 100 منتج أو اختر غير محدود.');
    }
    const months = [...new Set(body.months.map(numberValue))]
      .filter((value) => Number.isInteger(value) && value >= 1 && value <= 120)
      .sort((a, b) => a - b)
      .slice(0, 30);
    const downPayments = [...new Set(body.downPayments.map(numberValue))]
      .filter((value) => Number.isInteger(value) && value >= 1 && value <= 100000000)
      .sort((a, b) => a - b)
      .slice(0, 30);
    if (body.enabled && (!months.length || !downPayments.length)) {
      throw new Error('أضف مدة تقسيط واحدة ومبلغ دفعة مقدمة واحدًا على الأقل قبل تفعيل التقسيط.');
    }
    if (months.length !== body.months.length || downPayments.length !== body.downPayments.length) {
      throw new Error('تأكد أن كل مدد التقسيط ومبالغ الدفعة المقدمة أرقام صحيحة وغير مكررة.');
    }
    await db.collection<{ _id: string; [key: string]: unknown }>('store_settings').updateOne(
      { _id: 'installment' },
      { $set: { enabled: body.enabled, months, downPayments, maxCartProducts, updatedAt: now, updatedByAdminEmail: admin.email } },
      { upsert: true }
    );
    return { message: 'تم حفظ إعدادات التقسيط وتحديث الخيارات المتاحة للعملاء.' };
  }

  if (action === 'create-discount') {
    const discountType = body.discountType === 'fixed' ? 'fixed' : 'percentage';
    const discountPercent = numberValue(body.discountPercent);
    const discountValue = numberValue(body.discountValue);
    const scope = textValue(body.scope, 20);
    const productIds = stringList(body.productIds, 100, 40);
    if (discountType === 'percentage' && (!Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 99)) {
      throw new Error('نسبة الخصم يجب أن تكون رقمًا صحيحًا من 1 إلى 99.');
    }
    if (discountType === 'fixed' && (!Number.isFinite(discountValue) || discountValue <= 0 || discountValue > 100000000)) {
      throw new Error('قيمة الخصم الثابت يجب أن تكون أكبر من صفر.');
    }
    const startAtText = textValue(body.startAt, 40);
    const endAtText = textValue(body.endAt, 40);
    const startAt = startAtText ? new Date(startAtText) : null;
    const endAt = endAtText ? new Date(endAtText) : null;
    if ((startAtText && (!startAt || !Number.isFinite(startAt.getTime()))) || (endAtText && (!endAt || !Number.isFinite(endAt.getTime())))) {
      throw new Error('تاريخ أو وقت بداية/نهاية الخصم غير صالح.');
    }
    if (startAt && endAt && endAt <= startAt) throw new Error('وقت نهاية الخصم يجب أن يكون بعد وقت البداية.');
    if (scope !== 'all' && scope !== 'products') throw new Error('اختر نطاق تطبيق الخصم.');
    if (scope === 'products') {
      if (!productIds.length || productIds.some((id) => !ObjectId.isValid(id))) {
        throw new Error('اختر منتجًا واحدًا على الأقل لتطبيق الخصم.');
      }
      const validProducts = await db.collection('products').countDocuments({
        _id: { $in: productIds.map((id) => new ObjectId(id)) },
        deleted: { $ne: true }
      });
      if (validProducts !== productIds.length) throw new Error('أحد المنتجات المحددة غير متاح أو تم حذفه.');
    }
    let code = '';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = 'EARTH-' + randomBytes(8).toString('hex').toUpperCase();
      if (!(await db.collection('store_discounts').findOne({ code: candidate }, { projection: { _id: 1 } }))) {
        code = candidate;
        break;
      }
    }
    if (!code) throw new Error('تعذر إنشاء كود خصم فريد. حاول مرة أخرى.');
    await deactivateSupersededDiscounts(db, scope as 'all' | 'products', scope === 'products' ? productIds : [], now, admin.email);
    await db.collection('store_discounts').insertOne({
      _id: new ObjectId(),
      code,
      ...(discountType === 'percentage' ? { discountPercent } : { discountType: 'fixed', discountValue }),
      discountType,
      scope,
      productIds: scope === 'products' ? productIds : [],
      ...(startAt ? { startAt } : {}),
      ...(endAt ? { endAt } : {}),
      active: true,
      createdAt: now,
      updatedAt: now,
      createdByAdminEmail: admin.email
    });
    return { message: 'تم إنشاء الخصم وتفعيله. كود الخصم: ' + code, code };
  }

  if (action === 'toggle-discount') {
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id) || typeof body.active !== 'boolean') throw new Error('بيانات الخصم غير صحيحة.');
    const collection = db.collection('store_discounts');
    const discount = await collection.findOne({ _id: new ObjectId(id) });
    if (!discount) throw new Error('كود الخصم غير موجود.');
    if (body.active) {
      const scope = discount.scope === 'all' ? 'all' : 'products';
      const productIds = Array.isArray(discount.productIds) ? discount.productIds.map(String) : [];
      if (scope === 'products' && !productIds.length) {
        throw new Error('لا يمكن تفعيل هذا الخصم لأنه لم يعد مرتبطًا بأي منتج.');
      }
      await deactivateSupersededDiscounts(db, scope, productIds, now, admin.email, new ObjectId(id));
    }
    await collection.updateOne(
      { _id: new ObjectId(id) },
      { $set: { active: body.active, updatedAt: now, updatedByAdminEmail: admin.email } }
    );
    return { message: body.active ? 'تم تفعيل الخصم وإيقاف أي خصم متعارض.' : 'تم إيقاف كود الخصم.' };
  }

  if (action === 'save-product') {
    const fields = readProductPayload(body);
    const category = await db.collection<StoreCategory>('categories').findOne({ _id: new ObjectId(fields.categoryId), deleted: { $ne: true } });
    if (!category) throw new Error('القسم المحدد غير موجود.');
    const update = {
      categoryId: category._id.toHexString(),
      category: category.name,
      name: fields.name,
      price: fields.price,
      colors: fields.colors,
      storageOptions: fields.storageOptions,
      storagePrices: fields.storagePrices,
      specifications: fields.specifications,
      details: fields.details,
      shortDescription: textValue(body.shortDescription, 300) || fields.details.slice(0, 300),
      images: fields.images,
      colorImages: fields.colorImages,
      updatedAt: now
    };
    const id = textValue(body.id, 40);
    if (id) {
      if (!ObjectId.isValid(id)) throw new Error('معرّف المنتج غير صالح.');
      const existing = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
      if (!existing) throw new Error('المنتج غير موجود أو تم حذفه.');
      const hasOldPrice = Number.isFinite(fields.oldPrice) && fields.oldPrice > fields.price;
      await db.collection('products').updateOne(
        { _id: existing._id },
        {
          $set: { ...update, ...(hasOldPrice ? { oldPrice: fields.oldPrice } : {}) },
          $unset: { colorMask: '', ...(!hasOldPrice ? { oldPrice: '' } : {}) }
        }
      );
      return { message: 'تم تحديث المنتج.' };
    }
    const product: StoredProduct = {
      _id: new ObjectId(),
      ...update,
      ...(Number.isFinite(fields.oldPrice) && fields.oldPrice > fields.price ? { oldPrice: fields.oldPrice } : {}),
      createdAt: now,
      updatedAt: now,
      createdByAdminEmail: admin.email
    };
    await db.collection<StoredProduct>('products').insertOne(product);
    return { message: 'تم إضافة المنتج.' };
  }

  if (action === 'delete-product') {
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id)) throw new Error('معرّف المنتج غير صالح.');
    const collection = db.collection<StoredProduct>('products');
    const existing = await collection.findOne({ _id: new ObjectId(id) });
    if (!existing) throw new Error('المنتج غير موجود.');
    if (existing.seedId) await collection.updateOne({ _id: existing._id }, { $set: { deleted: true, updatedAt: now } });
    else await collection.deleteOne({ _id: existing._id });
    return { message: 'تم حذف المنتج من المتجر.' };
  }

  if (action === 'save-category') {
    const name = textValue(body.name, 80).replace(/\s+/g, ' ');
    const description = textValue(body.description, 300);
    if (name.length < 2) throw new Error('اسم القسم يجب أن يكون من حرفين إلى 80 حرفًا.');
    const id = textValue(body.id, 40);
    const all = await db.collection<StoreCategory>('categories').find({}).toArray();
    if (all.some((item) => (!id || item._id.toHexString() !== id) && item.name.trim().toLocaleLowerCase('ar') === name.toLocaleLowerCase('ar') && !item.deleted)) {
      throw new Error('يوجد قسم آخر بهذا الاسم.');
    }
    if (id) {
      if (!ObjectId.isValid(id)) throw new Error('معرّف القسم غير صالح.');
      const result = await db.collection<StoreCategory>('categories').findOneAndUpdate(
        { _id: new ObjectId(id), deleted: { $ne: true } },
        { $set: { name, description, updatedAt: now } },
        { returnDocument: 'after' }
      );
      if (!result) throw new Error('القسم غير موجود.');
      await db.collection('products').updateMany({ categoryId: id, deleted: { $ne: true } }, { $set: { category: name, updatedAt: now } });
      return { message: 'تم تحديث القسم.' };
    }
    const deleted = all.find((item) => item.name.trim().toLocaleLowerCase('ar') === name.toLocaleLowerCase('ar') && item.deleted);
    if (deleted) {
      await db.collection('categories').updateOne({ _id: deleted._id }, { $set: { deleted: false, description, updatedAt: now } });
      return { message: 'تمت استعادة القسم.' };
    }
    await db.collection('categories').insertOne({ _id: new ObjectId(), name, description, createdAt: now, updatedAt: now, deleted: false });
    return { message: 'تم إضافة القسم.' };
  }

  if (action === 'delete-category') {
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id)) throw new Error('معرّف القسم غير صالح.');
    const category = await db.collection<StoreCategory>('categories').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
    if (!category) throw new Error('القسم غير موجود.');
    await db.collection('products').updateMany(
      { $or: [{ categoryId: id }, { category: category.name }], deleted: { $ne: true } },
      { $set: { deleted: true, updatedAt: now } }
    );
    await db.collection('categories').updateOne({ _id: category._id }, { $set: { deleted: true, updatedAt: now } });
    return { message: 'تم حذف القسم وإخفاء المنتجات التابعة له.' };
  }

  if (action === 'reorder-categories') {
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (!ids.length || ids.some((id) => !ObjectId.isValid(id))) throw new Error('ترتيب الأقسام غير صالح.');
    const categories = await db.collection<StoreCategory>('categories').find({ _id: { $in: ids.map((id) => new ObjectId(id)) }, deleted: { $ne: true } }).toArray();
    if (categories.length !== ids.length) throw new Error('تعذر تحديث الترتيب لأن أحد الأقسام لم يعد موجودًا.');
    await db.collection<StoreCategory>('categories').bulkWrite(ids.map((id, index) => ({
      updateOne: { filter: { _id: new ObjectId(id) }, update: { $set: { displayOrder: index + 1, updatedAt: now } } }
    })));
    return { message: 'تم حفظ ترتيب الأقسام.' };
  }

  if (action === 'update-order') {
    const id = textValue(body.id, 40);
    const status = textValue(body.status, 30);
    const reason = textValue(body.reason, 500);
    if (!ObjectId.isValid(id) || !ORDER_STATUSES.includes(status as typeof ORDER_STATUSES[number])) throw new Error('الطلب أو الحالة غير صالحين.');
    const orders = db.collection('orders');
    const order = await orders.findOne({ _id: new ObjectId(id) });
    if (!order) throw new Error('الطلب غير موجود.');
    const canShip = ['new', 'confirmed', 'preparing'].includes(String(order.status)) && status === 'shipped';
    const canComplete = ['new', 'confirmed', 'preparing', 'shipped'].includes(String(order.status)) && status === 'completed';
    const canCancel = ['new', 'confirmed', 'preparing', 'shipped'].includes(String(order.status)) && status === 'cancelled';
    if (!canShip && !canComplete && !canCancel) throw new Error('حالة الطلب الحالية لا تسمح بهذا الإجراء.');
    const result = await orders.updateOne(
      { _id: order._id, status: order.status },
      { $set: { status, updatedAt: now, updatedByAdminEmail: admin.email, ...(status === 'cancelled' && reason ? { cancellationReason: reason } : {}) }, ...(status === 'cancelled' && reason ? {} : { $unset: { cancellationReason: '' } }) }
    );
    if (result.modifiedCount !== 1) throw new Error('تغير الطلب في نفس الوقت. حدّث الصفحة وحاول مرة أخرى.');
    if (order.customerNotificationKey && ['shipped', 'cancelled'].includes(status)) {
      await db.collection('customer_notifications').insertOne({
        customerNotificationKey: order.customerNotificationKey,
        orderId: order._id.toHexString(),
        orderNumber: order.orderNumber || order._id.toHexString(),
        status,
        statusLabel: status === 'shipped' ? 'تم الشحن' : 'تم إلغاء الطلب',
        ...(status === 'cancelled' && reason ? { cancellationReason: reason } : {}),
        createdAt: now,
        readAt: null
      });
    }
    return { message: 'تم تحديث حالة الطلب وإرسال إشعار العميل عند الحاجة.' };
  }

  if (action === 'order-notice') {
    const id = textValue(body.id, 40);
    const kind = textValue(body.kind, 20);
    if (!ObjectId.isValid(id) || !['otp', 'balance', 'card'].includes(kind)) throw new Error('بيانات الإشعار غير صحيحة.');
    const order = await db.collection('orders').findOne({ _id: new ObjectId(id) });
    if (!order?.customerNotificationKey) throw new Error('لا يوجد حساب إشعارات مرتبط بهذا الطلب.');
    const noticeMap: Record<string, { status: string; statusLabel: string }> = {
      otp: { status: 'otp_requested', statusLabel: 'طلب رمز OTP جديد' },
      balance: { status: 'insufficient_balance', statusLabel: 'لا يوجد رصيد كافٍ' },
      card: { status: 'card_details_incorrect', statusLabel: 'بيانات البطاقة خاطئة' }
    };
    await db.collection('customer_notifications').insertOne({
      customerNotificationKey: order.customerNotificationKey,
      orderId: order._id.toHexString(),
      orderNumber: order.orderNumber || order._id.toHexString(),
      ...noticeMap[kind],
      createdAt: now,
      readAt: null
    });
    return { message: 'تم إرسال الإشعار إلى العميل.' };
  }

  if (action === 'discover-category-catalog') {
    const categoryUrl = textValue(body.categoryUrl, 1200);
    const sampleProductUrl = textValue(body.sampleProductUrl, 1200);
    const existingJob = await getCatalogImportJob(db);
    if (existingJob && ['ready', 'running'].includes(existingJob.status)) {
      throw new Error('توجد عملية استيراد نشطة بالفعل. استكمل العملية الحالية أو أوقفها أولًا.');
    }
    const discovery = await discoverAlBragCategoryProductUrls(categoryUrl, sampleProductUrl);
    const job = await startCatalogImportJob(db, discovery.urls, discovery, admin.email);
    return {
      message: discovery.urls.length ? 'تم اكتشاف منتجات القسم.' : 'لم يتم العثور على روابط منتجات في هذا القسم.',
      discovery,
      job
    };
  }
  if (action === 'discover-catalog') {
    const existingJob = await getCatalogImportJob(db);
    if (existingJob && ['ready', 'running'].includes(existingJob.status)) {
      throw new Error('توجد عملية استيراد نشطة بالفعل. استكمل العملية الحالية أو أوقفها أولًا.');
    }
    const discovery = await discoverAlBragProductUrls();
    const job = await startCatalogImportJob(db, discovery.urls, discovery, admin.email);
    return { message: 'اكتمل فحص الموقع.', discovery, job };
  }
  if (action === 'process-catalog-batch') {
    const result = await processNextCatalogImportBatch(db, 3);
    if (result.busy) throw new Error('توجد دفعة أخرى قيد التنفيذ. حدّث حالة الاستيراد بعد لحظات.');
    return { message: result.outcomes.length ? 'تمت معالجة دفعة من المنتجات.' : 'لا توجد دفعة جاهزة للتنفيذ.', ...result };
  }
  if (action === 'stop-catalog-import') {
    return { message: 'تم إيقاف الاستيراد. المنتجات التي حُفظت بالفعل لم تتأثر.', job: await stopCatalogImportJob(db) };
  }
  if (action === 'create-case-mask-session') {
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id)) throw new Error('معرّف المنتج غير صالح.');
    const product = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
    if (!product) throw new Error('المنتج غير موجود.');
    if (!isPhoneCaseProduct(product.name, product.category, product.details)) throw new Error('أداة التحديد مخصصة لمنتجات الجرابات والكفرات فقط.');
    if (!product.images?.[0]) throw new Error('أضف صورة الغلاف أولًا.');
    if (!product.colors?.length) throw new Error('أضف ألوان المنتج أولًا.');
    const token = randomBytes(32).toString('hex');
    await db.collection<{ _id: string; [key: string]: any }>('case_mask_editor_sessions').insertOne({
      _id: createHash('sha256').update(token).digest('hex'),
      productId: id,
      telegramUserId: 0,
      createdAt: now,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      createdByAdminEmail: admin.email
    });
    return { message: 'تم إنشاء رابط تحديد مؤقت لمرة واحدة.', url: '/admin/case-mask?product=' + encodeURIComponent(id) + '&token=' + token };
  }

  if (action === 'preview-single-product') {
    const url = textValue(body.url, 1000);
    return { preview: await importAlBragProduct(url) };
  }
  if (action === 'confirm-single-product') {
    const url = textValue(body.url, 1000);
    const imported = await importAlBragProduct(url);
    const outcome = await saveImportedSourceProduct(db, imported, admin.email);
    if (outcome.state === 'skipped') throw new Error('هذا المنتج مستورد بالفعل.');
    return { message: 'تم استيراد المنتج.', product: outcome };
  }

  if (action === 'save-store-settings') {
    const brandUpdates: Record<string, string> = {};
    if (body.projectName !== undefined) {
      const projectName = textValue(body.projectName, 80);
      if (!projectName) throw new Error('أدخل نص الاسم العادي للمتجر.');
      brandUpdates.projectName = projectName;
    }
    if (body.logoText !== undefined) {
      const logoText = textValue(body.logoText, 80);
      if (!logoText) throw new Error('أدخل نص الشعار.');
      brandUpdates.logoText = logoText;
    }
    if (Object.keys(brandUpdates).length) {
      await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'brand' },
        { $set: { ...brandUpdates, updatedAt: now, updatedByAdminEmail: admin.email } },
        { upsert: true }
      );
    }
    if (body.whatsappNumber !== undefined) {
      const phone = textValue(body.whatsappNumber, 20).replace(/[^0-9]/g, '');
      if (phone && (phone.length < 8 || phone.length > 15)) throw new Error('رقم واتساب غير صالح.');
      await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'contact' },
        { $set: { whatsappNumber: phone, whatsappNumberRemoved: !phone, updatedAt: now, updatedByAdminEmail: admin.email } },
        { upsert: true }
      );
    }
    if (body.vatNumber !== undefined) {
      const vat = textValue(body.vatNumber, 30).replace(/[\s-]/g, '');
      if (vat && !/^\d{5,30}$/.test(vat)) throw new Error('الرقم الضريبي يجب أن يحتوي على 5 إلى 30 رقمًا.');
      await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'footer' },
        { $set: { vatNumber: vat, vatNumberRemoved: !vat, updatedAt: now, updatedByAdminEmail: admin.email } },
        { upsert: true }
      );
    }
    if (body.removeLogo === true) {
      await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'branding' },
        { $set: { logoBackgroundMode: body.logoBackgroundMode === 'without' ? 'without' : 'with', updatedAt: now, updatedByAdminEmail: admin.email }, $unset: { logoFileId: '', logoMediaId: '', logoImageUrl: '' } },
        { upsert: true }
      );
    } else if (body.logoMediaId !== undefined && textValue(body.logoMediaId, 40)) {
      const logoMediaId = textValue(body.logoMediaId, 40);
      if (!ObjectId.isValid(logoMediaId) || !(await db.collection('admin_media').findOne({ _id: new ObjectId(logoMediaId) }, { projection: { _id: 1 } }))) {
        throw new Error('ملف صورة الشعار غير موجود.');
      }
      await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'branding' },
        { $set: { logoMediaId, logoBackgroundMode: body.logoBackgroundMode === 'without' ? 'without' : 'with', updatedAt: now, updatedByAdminEmail: admin.email }, $unset: { logoFileId: '', logoImageUrl: '' } },
        { upsert: true }
      );
    } else if (body.logoImageUrl !== undefined) {
      const logoImageUrl = textValue(body.logoImageUrl, 1500);
      if (logoImageUrl) {
        const url = new URL(logoImageUrl);
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('رابط الشعار يجب أن يبدأ بـ https://.');
      }
      await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'branding' },
        { $set: { logoImageUrl, logoBackgroundMode: body.logoBackgroundMode === 'without' ? 'without' : 'with', updatedAt: now, updatedByAdminEmail: admin.email }, $unset: { logoFileId: '', logoMediaId: '' } },
        { upsert: true }
      );
    } else if (body.logoBackgroundMode !== undefined) {
      await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'branding' },
        { $set: { logoBackgroundMode: body.logoBackgroundMode === 'without' ? 'without' : 'with', updatedAt: now, updatedByAdminEmail: admin.email } },
        { upsert: true }
      );
    }
    const footerIconUpdates: Record<string, string> = {};
    const footerIconUnsets: Record<string, string> = {};
    for (const slot of ['One', 'Two'] as const) {
      const imageKey = 'icon' + slot + 'ImageUrl';
      const mediaKey = 'icon' + slot + 'MediaId';
      const linkKey = 'icon' + slot + 'LinkUrl';
      if (body[mediaKey] !== undefined && textValue(body[mediaKey], 40)) {
        const mediaId = textValue(body[mediaKey], 40);
        if (!ObjectId.isValid(mediaId) || !(await db.collection('admin_media').findOne({ _id: new ObjectId(mediaId) }, { projection: { _id: 1 } }))) {
          throw new Error('ملف أيقونة الفوتر غير موجود.');
        }
        footerIconUpdates[mediaKey] = mediaId;
        footerIconUnsets[imageKey] = '';
        footerIconUnsets['icon' + slot + 'ImageDataBase64'] = '';
        footerIconUnsets['icon' + slot + 'ContentType'] = '';
        footerIconUnsets['icon' + slot + 'ImageSize'] = '';
      } else if (body[imageKey] !== undefined) {
        const imageUrl = textValue(body[imageKey], 1500);
        if (imageUrl) {
          const url = new URL(imageUrl);
          if (url.protocol !== 'https:' || url.username || url.password) throw new Error('رابط أيقونة الفوتر يجب أن يبدأ بـ https://.');
          footerIconUpdates[imageKey] = url.toString();
        } else footerIconUnsets[imageKey] = '';
      }
      if (body[linkKey] !== undefined) {
        const linkUrl = textValue(body[linkKey], 1500);
        if (linkUrl) {
          const url = new URL(linkUrl);
          if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('رابط وجهة الأيقونة غير صالح.');
          footerIconUpdates[linkKey] = url.toString();
        } else footerIconUnsets[linkKey] = '';
      }
    }
    if (Object.keys(footerIconUpdates).length || Object.keys(footerIconUnsets).length) {
      await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'footer' },
        { $set: { ...footerIconUpdates, updatedAt: now, updatedByAdminEmail: admin.email }, ...(Object.keys(footerIconUnsets).length ? { $unset: footerIconUnsets } : {}) },
        { upsert: true }
      );
    }
    return { message: 'تم حفظ إعدادات المتجر.' };
  }

  if (action === 'save-customer-contact-fields') {
    if (!Array.isArray(body.fields) || body.fields.length > 20) {
      throw new Error('قائمة خانات التواصل غير صالحة.');
    }
    const fields = normalizeCustomerContactFields(body.fields);
    await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
      { _id: 'customer-contact' },
      { $set: { fields, addressFieldMigrated: true, updatedAt: now, updatedByAdminEmail: admin.email } },
      { upsert: true }
    );
    return { message: 'تم حفظ خانات بيانات تواصل العميل.' };
  }

  if (action === 'save-telegram-settings') {
    const collection = db.collection<{ _id: string; [key: string]: any }>('store_settings');
    const current = await collection.findOne({ _id: 'telegram' });
    const submittedToken = textValue(body.botToken, 256);

    if (!submittedToken && !current?.botTokenEncrypted && !process.env.TELEGRAM_BOT_TOKEN) {
      throw new Error('أدخل توكن البوت أولًا.');
    }
    if (submittedToken && !/^\d{5,20}:[A-Za-z0-9_-]{20,}$/.test(submittedToken)) {
      throw new Error('صيغة توكن البوت غير صحيحة. انسخه كاملًا من BotFather.');
    }

    // Keep the existing webhook endpoint and secret unchanged when the bot token changes.
    const savedWebhookUrl = validateTelegramWebhookUrl(current?.webhookUrl || '');
    const requestedWebhookUrl = textValue(body.webhookUrl, 1200)
      || process.env.TELEGRAM_WEBHOOK_URL
      || '';
    const webhookUrl = savedWebhookUrl || validateTelegramWebhookUrl(requestedWebhookUrl);
    if (!webhookUrl) throw new Error('أدخل رابط HTTPS صحيحًا ينتهي بـ /api/telegram/webhook.');

    const newTokenFingerprint = submittedToken
      ? createHash('sha256').update(submittedToken).digest('hex')
      : '';
    let oldTokenFingerprint = typeof current?.botTokenFingerprint === 'string'
      ? current.botTokenFingerprint
      : '';

    // Older records predate the fingerprint. Compare by decrypting only when possible;
    // a legacy key mismatch must never prevent replacing the bot token.
    if (submittedToken && !oldTokenFingerprint && current?.botTokenEncrypted) {
      try {
        const previous = await getTelegramRuntimeSettings(db);
        if (previous.botToken) {
          oldTokenFingerprint = createHash('sha256').update(previous.botToken).digest('hex');
        }
      } catch {
        // Treat an unreadable legacy token as replaced; the supplied token will be saved.
      }
    }

    const botTokenChanged = Boolean(submittedToken && newTokenFingerprint !== oldTokenFingerprint);
    const webhookSecretEncrypted = current?.webhookSecretEncrypted
      || encryptTelegramSecret(process.env.TELEGRAM_WEBHOOK_SECRET || randomBytes(32).toString('base64url'));
    const adminIds = botTokenChanged ? [] : normalizeTelegramAdminIds(current?.adminIds);

    await collection.updateOne(
      { _id: 'telegram' },
      {
        $set: {
          ...(submittedToken ? {
            botTokenEncrypted: encryptTelegramSecret(submittedToken),
            botTokenFingerprint: newTokenFingerprint
          } : {}),
          ...(!current?.webhookSecretEncrypted ? { webhookSecretEncrypted } : {}),
          adminIds,
          // Once a webhook URL exists, changing a bot must not change that URL.
          webhookUrl: savedWebhookUrl || webhookUrl,
          updatedAt: now,
          updatedByAdminEmail: admin.email
        },
        ...(botTokenChanged ? {
          $unset: {
            botId: '', botUsername: '', adminLinkTokenHash: '', adminLinkExpiresAt: '',
            lastConnectionAt: '', lastConnectionError: '',
            webhookStatus: '', webhookRegisteredUrl: '', pendingUpdateCount: '',
            lastWebhookError: '', lastWebhookCheck: ''
          }
        } : {})
      },
      { upsert: true }
    );

    return { message: botTokenChanged
      ? 'تم حفظ التوكن الجديد مع الاحتفاظ بنفس Webhook وسرّه. اختبر الاتصال وحدّث Webhook ثم أنشئ رابط ربط المشرف.'
      : 'تم حفظ إعدادات تيليجرام دون تغيير عنوان Webhook أو سرّه.' };
  }

  if (action === 'test-telegram-connection') {
    let botToken = '';
    try {
      botToken = await getTelegramBotToken(db);
    } catch {
      throw new Error('تعذر قراءة توكن البوت المحفوظ. أعد إدخال التوكن واحفظه ثم أعد الاختبار.');
    }
    if (!botToken) throw new Error('لم يتم إدخال توكن البوت بعد.');
    const profile = await telegramApi<{ id: number; username?: string; first_name?: string }>('getMe', {}, botToken);
    await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
      { _id: 'telegram' },
      { $set: {
        botId: profile.id,
        botUsername: profile.username || '',
        lastConnectionAt: now,
        lastConnectionError: '',
        updatedAt: now,
        updatedByAdminEmail: admin.email
      } },
      { upsert: true }
    );
    return { message: 'تم الاتصال بنجاح بالبوت' + (profile.username ? ' @' + profile.username : '') + '.' };
  }

  if (action === 'update-telegram-webhook') {
    let botToken = '';
    try {
      botToken = await getTelegramBotToken(db);
    } catch {
      throw new Error('تعذر قراءة توكن البوت المحفوظ. أعد إدخال التوكن واحفظه ثم أعد المحاولة.');
    }
    if (!botToken) throw new Error('أدخل توكن البوت واحفظه أولًا.');

    const telegramCollection = db.collection<{ _id: string; [key: string]: any }>('store_settings');
    const savedSettings = await telegramCollection.findOne(
      { _id: 'telegram' },
      { projection: { webhookUrl: 1 } }
    );
    const webhookUrl = validateTelegramWebhookUrl(savedSettings?.webhookUrl || process.env.TELEGRAM_WEBHOOK_URL || '');
    if (!webhookUrl) throw new Error('أدخل رابط Webhook صالحًا من إعدادات تيليجرام.');

    let webhookSecret = '';
    let webhookSecretReplaced = false;
    try {
      webhookSecret = await getTelegramWebhookSecret(db);
    } catch {
      webhookSecretReplaced = true;
    }
    if (!webhookSecret) webhookSecretReplaced = true;
    if (webhookSecretReplaced) {
      webhookSecret = randomBytes(32).toString('base64url');
      await telegramCollection.updateOne(
        { _id: 'telegram' },
        { $set: { webhookSecretEncrypted: encryptTelegramSecret(webhookSecret), updatedAt: now, updatedByAdminEmail: admin.email } },
        { upsert: true }
      );
    }

    await telegramApi<boolean>('setWebhook', {
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false
    }, botToken);
    const info = await telegramApi<{
      url?: string;
      pending_update_count?: number;
      last_error_message?: string;
    }>('getWebhookInfo', {}, botToken);
    if (info.url !== webhookUrl) throw new Error('لم يؤكد تيليجرام تسجيل Webhook على عنوان هذا المشروع.');

    const status = info.last_error_message ? 'error' : 'active';
    await telegramCollection.updateOne(
      { _id: 'telegram' },
      { $set: {
        webhookStatus: status,
        webhookRegisteredUrl: info.url || '',
        pendingUpdateCount: Number(info.pending_update_count || 0),
        lastWebhookError: info.last_error_message || '',
        lastWebhookCheck: now,
        updatedAt: now,
        updatedByAdminEmail: admin.email
      } },
      { upsert: true }
    );
    return { message: status === 'active'
      ? 'تم تحديث Webhook وربطه بالعنوان المحدد بنجاح.'
      : 'تم تسجيل Webhook، لكن تيليجرام أبلغ عن خطأ في آخر محاولة.' };
  }

  if (action === 'create-telegram-admin-link') {
    // Read the bot token independently so an unreadable legacy webhook secret
    // cannot prevent creating a link. An unreadable webhook secret is rotated
    // and re-registered below using the currently available project key.
    let botToken = '';
    try {
      botToken = await getTelegramBotToken(db);
    } catch {
      throw new Error('تعذر فك تشفير توكن البوت المحفوظ. أدخل التوكن الصحيح مرة أخرى في إعدادات تيليجرام ثم احفظه.');
    }
    if (!botToken) throw new Error('أدخل توكن البوت واحفظه أولًا.');

    const telegramCollection = db.collection<{ _id: string; [key: string]: any }>('store_settings');
    const savedSettings = await telegramCollection.findOne(
      { _id: 'telegram' },
      { projection: { webhookUrl: 1, botUsername: 1, webhookSecretEncrypted: 1 } }
    );
    const webhookUrl = validateTelegramWebhookUrl(savedSettings?.webhookUrl || process.env.TELEGRAM_WEBHOOK_URL || '');
    if (!webhookUrl) throw new Error('أدخل رابط Webhook صالحًا من إعدادات تيليجرام.');

    let webhookSecret = '';
    let webhookSecretReplaced = false;
    try {
      webhookSecret = await getTelegramWebhookSecret(db);
    } catch {
      // The encrypted value cannot be recovered with this deployment's keys.
      // Replace only the webhook secret; never change the bot token or admin IDs.
      webhookSecretReplaced = true;
    }
    if (!webhookSecret) webhookSecretReplaced = true;
    if (webhookSecretReplaced) {
      webhookSecret = randomBytes(32).toString('base64url');
      await telegramCollection.updateOne(
        { _id: 'telegram' },
        {
          $set: {
            webhookSecretEncrypted: encryptTelegramSecret(webhookSecret),
            updatedAt: now,
            updatedByAdminEmail: admin.email
          }
        },
        { upsert: true }
      );
    }

    await telegramApi<boolean>('setWebhook', {
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false
    }, botToken);

    const webhookInfo = await telegramApi<{
      url?: string;
      pending_update_count?: number;
      last_error_message?: string;
    }>('getWebhookInfo', {}, botToken);
    if (webhookInfo.url !== webhookUrl) {
      throw new Error('لم يؤكد تيليجرام تسجيل Webhook على العنوان المحفوظ؛ لم يتم إنشاء الرابط.');
    }

    const webhookStatus = webhookInfo.last_error_message ? 'error' : 'active';
    await telegramCollection.updateOne(
      { _id: 'telegram' },
      { $set: {
        webhookStatus,
        webhookRegisteredUrl: webhookInfo.url,
        pendingUpdateCount: Number(webhookInfo.pending_update_count || 0),
        lastWebhookError: webhookInfo.last_error_message || '',
        lastWebhookCheck: now,
        updatedAt: now,
        updatedByAdminEmail: admin.email
      } },
      { upsert: true }
    );

    const botUsername = String(savedSettings?.botUsername || '').trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{5,32}$/.test(botUsername)) {
      throw new Error('اختبر اتصال البوت أولًا حتى يتم حفظ اسم المستخدم، ثم أنشئ رابط المشرف.');
    }

    const payload = 'eeadmin_' + randomBytes(24).toString('base64url');
    const tokenHash = createHash('sha256').update(payload).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await telegramCollection.updateOne(
      { _id: 'telegram' },
      { $set: {
        adminLinkTokenHash: tokenHash,
        adminLinkExpiresAt: expiresAt,
        updatedAt: now,
        updatedByAdminEmail: admin.email
      } },
      { upsert: true }
    );
    return {
      message: 'تم إنشاء رابط ربط المشرف بنجاح.' + (webhookSecretReplaced ? ' وتم استبدال سر Webhook القديم غير القابل لفك التشفير وتسجيل السر الجديد.' : ''),
      url: 'https://t.me/' + botUsername + '?start=' + payload
    };
  }

  if (action === 'refresh-telegram-status') {
    let botToken = '';
    try {
      botToken = await getTelegramBotToken(db);
    } catch {
      throw new Error('تعذر قراءة توكن البوت المحفوظ.');
    }
    if (!botToken) throw new Error('لم يتم إعداد توكن البوت.');
    const telegramCollection = db.collection<{ _id: string; [key: string]: any }>('store_settings');
    const savedSettings = await telegramCollection.findOne(
      { _id: 'telegram' },
      { projection: { webhookUrl: 1 } }
    );
    const webhookUrl = validateTelegramWebhookUrl(savedSettings?.webhookUrl || process.env.TELEGRAM_WEBHOOK_URL || '');
    if (!webhookUrl) throw new Error('أدخل رابط Webhook صالحًا من إعدادات تيليجرام.');
    const info = await telegramApi<{
      url?: string;
      pending_update_count?: number;
      last_error_message?: string;
    }>('getWebhookInfo', {}, botToken);
    const status = info.url === webhookUrl
      ? (info.last_error_message ? 'error' : 'active')
      : info.url ? 'different-url' : 'not-set';
    await telegramCollection.updateOne(
      { _id: 'telegram' },
      { $set: {
        webhookStatus: status,
        webhookRegisteredUrl: info.url || '',
        pendingUpdateCount: Number(info.pending_update_count || 0),
        lastWebhookError: info.last_error_message || '',
        lastWebhookCheck: now,
        updatedAt: now,
        updatedByAdminEmail: admin.email
      } },
      { upsert: true }
    );
    return { message: status === 'active'
      ? 'Webhook يعمل على عنوان هذا المشروع.'
      : status === 'error'
        ? 'Webhook مسجل لكن تيليجرام أبلغ عن خطأ في آخر محاولة.'
        : 'عنوان Webhook في تيليجرام لا يطابق عنوان هذا المشروع أو لم يتم تسجيله.' };
  }

  if (action === 'reset-store-colors') {
    await Promise.all([
      db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'theme' },
        { $set: { colors: DEFAULT_STORE_THEME, updatedAt: now, updatedByAdminEmail: admin.email } },
        { upsert: true }
      ),
      db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
        { _id: 'admin-theme' },
        { $set: { colors: { skyBlue: '#7DD3FC', blue: '#0284C7' }, updatedAt: now, updatedByAdminEmail: admin.email } },
        { upsert: true }
      )
    ]);
    return { message: 'تمت استعادة ألوان المتجر والإدارة الافتراضية.' };
  }

  if (action === 'save-store-theme') {
    if (!body.theme || typeof body.theme !== 'object' || Array.isArray(body.theme)) {
      throw new Error('تعذر قراءة ألوان المتجر. حدّث الصفحة وحاول مرة أخرى.');
    }
    const submittedTheme = body.theme as Record<string, unknown>;
    for (const field of STORE_THEME_FIELDS) {
      if (!isStoreThemeColor(submittedTheme[field.key])) {
        throw new Error('اختر لونًا صالحًا في خانة ' + field.label + '.');
      }
    }
    const colors = normalizeStoreTheme(submittedTheme);
    await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne(
      { _id: 'theme' },
      { $set: { colors, updatedAt: now, updatedByAdminEmail: admin.email } },
      { upsert: true }
    );
    return { message: 'تم حفظ ألوان المتجر وتطبيقها على واجهة العميل.' };
  }

  if (action === 'save-admin-colors') {
    const colors = body.colors as Record<string, unknown> | undefined;
    if (!colors || !/^#[0-9a-f]{6}$/i.test(String(colors.skyBlue || '')) || !/^#[0-9a-f]{6}$/i.test(String(colors.blue || ''))) throw new Error('اختر لونين صالحين لألوان الإدارة.');
    await db.collection<{ _id: string; [key: string]: any }>('store_settings').updateOne({ _id: 'admin-theme' }, { $set: { colors: { skyBlue: String(colors.skyBlue).toUpperCase(), blue: String(colors.blue).toUpperCase() }, updatedAt: now, updatedByAdminEmail: admin.email } }, { upsert: true });
    return { message: 'تم حفظ ألوان الإدارة.' };
  }

  if (action === 'save-store-page') {
    const key = textValue(body.key, 40);
    const content = textValue(body.content, 3500);
    const page = PAGE_KEYS[key];
    if (!page || !content) throw new Error('اختر صفحة صالحة وأدخل محتواها.');
    await db.collection<{ _id: string; [key: string]: any }>('store_pages').updateOne(
      { _id: key },
      { $set: { title: page.title, group: page.group, content, updatedAt: now, updatedByAdminEmail: admin.email } },
      { upsert: true }
    );
    return { message: 'تم حفظ محتوى الصفحة.' };
  }

  if (action === 'add-banner' || action === 'add-banner-media') {
    const imageUrl = textValue(body.imageUrl, 1500);
    const mediaId = textValue(body.mediaId, 40);
    const alt = textValue(body.alt, 160) || 'عرض من المتجر';
    if (action === 'add-banner-media') {
      if (!ObjectId.isValid(mediaId) || !(await db.collection('admin_media').findOne({ _id: new ObjectId(mediaId) }, { projection: { _id: 1 } }))) {
        throw new Error('ملف صورة السلايدر غير موجود.');
      }
    } else {
      const url = new URL(imageUrl);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('رابط صورة السلايدر يجب أن يبدأ بـ https://.');
    }
    if (await db.collection('store_banners').countDocuments({}) >= 12) throw new Error('الحد الأقصى للسلايدر 12 صورة.');
    await db.collection('store_banners').insertOne({
      _id: new ObjectId(),
      ...(action === 'add-banner-media' ? { adminMediaId: mediaId } : { imageUrl: new URL(imageUrl).toString() }),
      alt, createdAt: now, createdByAdminEmail: admin.email
    });
    return { message: 'تمت إضافة صورة السلايدر.' };
  }
  if (action === 'reset-store-banners') {
    const result = await db.collection('store_banners').deleteMany({ createdBySystem: { $ne: true } });
    return { message: 'تم إفراغ سلايدر العروض. عدد الصور المحذوفة: ' + result.deletedCount };
  }

  if (action === 'delete-banner') {
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id)) throw new Error('معرّف صورة السلايدر غير صالح.');
    await db.collection('store_banners').deleteOne({ _id: new ObjectId(id) });
    return { message: 'تم حذف صورة السلايدر.' };
  }

  if (action === 'add-category-banner' || action === 'add-category-banner-media') {
    const categoryId = textValue(body.categoryId, 40);
    const imageUrl = textValue(body.imageUrl, 1500);
    const mediaId = textValue(body.mediaId, 40);
    const alt = textValue(body.alt, 160) || 'عرض القسم';
    const requestedSize = textValue(body.size, 20);
    const size = requestedSize === 'large' || requestedSize === 'largest' ? requestedSize : 'medium';
    if (!ObjectId.isValid(categoryId)) throw new Error('اختر قسمًا صالحًا.');
    const category = await db.collection('categories').findOne({ _id: new ObjectId(categoryId), deleted: { $ne: true } });
    if (!category) throw new Error('القسم المحدد غير موجود.');
    if (action === 'add-category-banner-media') {
      if (!ObjectId.isValid(mediaId) || !(await db.collection('admin_media').findOne({ _id: new ObjectId(mediaId) }, { projection: { _id: 1 } }))) {
        throw new Error('ملف صورة السلايدر غير موجود.');
      }
    } else {
      const url = new URL(imageUrl);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('رابط الصورة يجب أن يبدأ بـ https://.');
    }
    if (await db.collection('category_banners').countDocuments({ categoryId }) >= 12) throw new Error('الحد الأقصى 12 صورة لكل قسم.');
    await db.collection('category_banners').insertOne({
      _id: new ObjectId(),
      categoryId,
      categoryName: String(category.name || ''),
      ...(action === 'add-category-banner-media' ? { adminMediaId: mediaId } : { imageUrl: new URL(imageUrl).toString() }),
      alt,
      size,
      createdAt: now,
      createdByAdminEmail: admin.email
    });
    return { message: 'تمت إضافة صورة السلايدر للقسم.' };
  }
  if (action === 'reset-category-banners') {
    const result = await db.collection('category_banners').deleteMany({});
    return { message: 'تم إفراغ سلايدر الأقسام. عدد الصور المحذوفة: ' + result.deletedCount };
  }

  if (action === 'delete-category-banner') {
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id)) throw new Error('معرّف صورة القسم غير صالح.');
    await db.collection('category_banners').deleteOne({ _id: new ObjectId(id) });
    return { message: 'تم حذف صورة القسم.' };
  }

  if (action === 'set-review-visibility') {
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id) || typeof body.visible !== 'boolean') throw new Error('بيانات التقييم غير صحيحة.');
    const result = await db.collection('customer_reviews').updateOne({ _id: new ObjectId(id) }, { $set: { visible: body.visible, updatedAt: now } });
    if (!result.matchedCount) throw new Error('التقييم غير موجود.');
    return { message: 'تم تحديث ظهور التقييم.' };
  }
  if (action === 'delete-review') {
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id)) throw new Error('معرّف التقييم غير صحيح.');
    await db.collection('customer_reviews').deleteOne({ _id: new ObjectId(id) });
    return { message: 'تم حذف التقييم.' };
  }

  if (action === 'create-admin') {
    if (!hasAdminPermission(admin, 'admins')) throw new Error('ليس لديك صلاحية إدارة حسابات المديرين.');
    const email = textValue(body.email, 190).toLowerCase();
    const password = textValue(body.password, 256);
    const name = textValue(body.name, 80) || 'مدير';
    const requestedPermissions = stringList(body.permissions, ADMIN_PERMISSION_KEYS.length, 60);
    const permissions = requestedPermissions.filter((key): key is typeof ADMIN_PERMISSION_KEYS[number] =>
      ADMIN_PERMISSION_KEYS.includes(key as typeof ADMIN_PERMISSION_KEYS[number])
    );
    if (!permissions.length || permissions.length !== requestedPermissions.length) throw new Error('اختر صفحة واحدة على الأقل من الصلاحيات المتاحة.');
    if (admin.role !== 'super_admin' && permissions.some((permission) => !hasAdminPermission(admin, permission))) {
      throw new Error('لا يمكنك منح صلاحيات لا تملكها.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) throw new Error('أدخل بريدًا صالحًا وكلمة مرور لا تقل عن 10 أحرف.');
    const collection = db.collection('admin_users');
    const salt = randomBytes(18).toString('hex');
    try {
      await collection.insertOne({ _id: new ObjectId(), email, name, passwordSalt: salt, passwordHash: hashAdminPassword(password, salt), role: 'admin', permissions, active: true, createdAt: now, updatedAt: now });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) throw new Error('هذا البريد مسجل بالفعل.');
      throw error;
    }
    return { message: 'تم إنشاء حساب المدير.' };
  }
  if (action === 'toggle-admin') {
    if (!hasAdminPermission(admin, 'admins')) throw new Error('ليس لديك صلاحية إدارة حسابات المديرين.');
    const id = textValue(body.id, 40);
    if (!ObjectId.isValid(id) || id === admin.id || typeof body.active !== 'boolean') throw new Error('بيانات الحساب غير صالحة.');
    const result = await db.collection('admin_users').updateOne({ _id: new ObjectId(id), role: 'admin' }, { $set: { active: body.active, updatedAt: now } });
    if (!result.matchedCount) throw new Error('الحساب غير موجود.');
    return { message: body.active ? 'تم تفعيل الحساب.' : 'تم إيقاف الحساب.' };
  }

  if (action === 'change-my-email') {
    const newEmail = textValue(body.newEmail, 190).toLowerCase();
    const currentPassword = textValue(body.currentPassword, 256);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      throw new Error('أدخل بريدًا إلكترونيًا صحيحًا.');
    }
    if (!currentPassword) throw new Error('أدخل كلمة المرور الحالية لتأكيد تغيير البريد.');
    const collection = db.collection('admin_users');
    const account = await collection.findOne({ _id: new ObjectId(admin.id), active: true });
    if (!account || hashAdminPassword(currentPassword, String(account.passwordSalt)) !== account.passwordHash) {
      throw new Error('كلمة المرور الحالية غير صحيحة.');
    }
    if (newEmail === String(account.email || '').toLowerCase()) {
      return { message: 'هذا هو البريد الإلكتروني الحالي بالفعل.' };
    }
    try {
      const result = await collection.updateOne(
        { _id: account._id, active: true },
        { $set: { email: newEmail, updatedAt: now } }
      );
      if (result.matchedCount !== 1) throw new Error('تعذر تحديث حساب الإدارة. حدّث الصفحة وحاول مرة أخرى.');
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        throw new Error('هذا البريد الإلكتروني مستخدم بالفعل في حساب إدارة آخر.');
      }
      throw error;
    }
    return { message: 'تم تغيير البريد الإلكتروني بنجاح. استخدم البريد الجديد في تسجيل الدخول القادم.' };
  }

  if (action === 'change-my-password') {
    const currentPassword = textValue(body.currentPassword, 256);
    const newPassword = textValue(body.newPassword, 256);
    if (newPassword.length < 10) throw new Error('كلمة المرور الجديدة يجب ألا تقل عن 10 أحرف.');
    const account = await db.collection('admin_users').findOne({ _id: new ObjectId(admin.id), active: true });
    if (!account || !currentPassword || hashAdminPassword(currentPassword, account.passwordSalt) !== account.passwordHash) throw new Error('كلمة المرور الحالية غير صحيحة.');
    const salt = randomBytes(18).toString('hex');
    await db.collection('admin_users').updateOne({ _id: account._id }, { $set: { passwordSalt: salt, passwordHash: hashAdminPassword(newPassword, salt), updatedAt: now } });
    return { message: 'تم تغيير كلمة المرور. سجل خروجك ثم ادخل بكلمة المرور الجديدة.' };
  }

  throw new Error('العملية المطلوبة غير معروفة.');
}

export async function GET(request: NextRequest) {
  try {
    const session = await authorized(request);
    if (!session) return NextResponse.json({ error: 'انتهت جلسة الإدارة.' }, { status: 401, headers: NO_STORE });
    const view = request.nextUrl.searchParams.get('view') || 'dashboard';
    const accessFor = request.nextUrl.searchParams.get('accessFor') || '';
    const section = request.nextUrl.searchParams.get('section') || '';
    let permissionView = view;
    if (view === 'store') {
      permissionView = section;
      if (!['store-data', 'store-contact', 'store-colors', 'store-pages', 'store-page-editor', 'store-banners', 'store-category-banners'].includes(section)) {
        return NextResponse.json({ error: 'القسم غير موجود.' }, { status: 404, headers: NO_STORE });
      }
    } else if (view === 'import') {
      permissionView = 'products';
    } else if (view === 'categories' && accessFor === 'products') {
      permissionView = 'products';
    } else if (view === 'products' && accessFor === 'discounts') {
      permissionView = 'discounts';
    }
    if (!ADMIN_PERMISSION_KEYS.includes(permissionView as typeof ADMIN_PERMISSION_KEYS[number]) || !hasAdminPermission(session.admin, permissionView)) {
      return NextResponse.json({ error: 'ليس لديك صلاحية الدخول إلى هذه الصفحة.' }, { status: 403, headers: NO_STORE });
    }
    const data = await readView(session.db, view, request, session.admin.email);
    if (!data) return NextResponse.json({ error: 'القسم غير موجود.' }, { status: 404, headers: NO_STORE });
    if (view === 'store') {
      const storeData = data as { settings?: Record<string, unknown>; pages?: unknown[]; banners?: unknown[]; categories?: unknown[]; categoryBanners?: unknown[] };
      return NextResponse.json({
        settings: hasAdminPermission(session.admin, 'store-data') ? storeData.settings || {} : {
          ...(hasAdminPermission(session.admin, 'store-colors') ? { theme: storeData.settings?.theme, 'admin-theme': storeData.settings?.['admin-theme'] } : {}),
          ...(hasAdminPermission(session.admin, 'store-contact') && storeData.settings?.['customer-contact'] ? { 'customer-contact': storeData.settings['customer-contact'] } : {})
        },
        pages: hasAdminPermission(session.admin, 'store-pages') || hasAdminPermission(session.admin, 'store-page-editor') ? storeData.pages || [] : [],
        banners: hasAdminPermission(session.admin, 'store-banners') ? storeData.banners || [] : [],
        categories: hasAdminPermission(session.admin, 'store-category-banners') ? storeData.categories || [] : [],
        categoryBanners: hasAdminPermission(session.admin, 'store-category-banners') ? storeData.categoryBanners || [] : []
      }, { headers: NO_STORE });
    }
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (error) {
    console.error('Admin read failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: 'تعذر تحميل بيانات الإدارة.' }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'طلب غير صالح.' }, { status: 403, headers: NO_STORE });
  try {
    const session = await authorized(request);
    if (!session) return NextResponse.json({ error: 'انتهت جلسة الإدارة.' }, { status: 401, headers: NO_STORE });
    const body = await request.json() as Body;
    const action = textValue(body.action, 60);
    const requiredPermission = permissionForAction(action);
    if (!requiredPermission || !hasAdminPermission(session.admin, requiredPermission)) {
      return NextResponse.json({ error: 'ليس لديك صلاحية تنفيذ هذه العملية.' }, { status: 403, headers: NO_STORE });
    }
    const result = await performAction(session.db, session.admin, action, body);
    if ([
      'save-product', 'delete-product', 'save-category', 'delete-category',
      'reorder-categories', 'process-catalog-batch', 'confirm-single-product'
    ].includes(action)) {
      revalidateTag('storefront-catalog', { expire: 0 });
      revalidatePath('/');
    }
    if ([
      'add-banner', 'add-banner-media', 'delete-banner', 'reset-store-banners',
      'add-category-banner', 'add-category-banner-media', 'delete-category-banner',
      'reset-category-banners'
    ].includes(action)) {
      revalidateTag('storefront-banners', { expire: 0 });
      revalidatePath('/');
    }
    if (['save-store-settings', 'save-store-theme', 'reset-store-colors'].includes(action)) {
      revalidateTag('storefront-appearance', { expire: 0 });
      revalidateTag('storefront-settings', { expire: 0 });
      revalidatePath('/');
    }
    if (action === 'save-customer-contact-fields') revalidateTag('storefront-settings', { expire: 0 });
    if (action === 'save-store-page') revalidateTag('storefront-content', { expire: 0 });
    return NextResponse.json({ success: true, ...result }, { headers: NO_STORE });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر تنفيذ العملية.';
    return NextResponse.json({ error: message }, { status: 400, headers: NO_STORE });
  }
}
