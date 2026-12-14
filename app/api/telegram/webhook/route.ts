import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { ObjectId, type Db } from 'mongodb';
import { after, NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { getTelegramRuntimeSettings } from '@/lib/telegram-settings';
import { ensureDefaultCategories, ensureDefaultProducts, sortStoreCategoriesBySourceOrder, type StoreCategory, type StoredProduct } from '@/lib/catalog';
import {
  adminReplyKeyboard,
  ORDER_STATUS_LABELS,
  sendTelegramMessage,
  telegramApi,
  type OrderStatus,
  ensureTelegramIndexes
} from '@/lib/telegram';
import { formatOrderForAdmin, getRecentOrders, makeOrderNumber, type StoreOrder } from '@/lib/orders';
import { isPhoneCaseProduct } from '@/lib/phone-case';
import { discoverAlBragProductUrls, importAlBragProduct } from '@/lib/source-product-importer';
import { getCatalogImportJob, startCatalogImportJob, processNextCatalogImportBatch, stopCatalogImportJob } from '@/lib/source-catalog-jobs';
import siteLogo from '@/wrwerwe.jpg';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

let telegramIndexesPromise: Promise<void> | undefined;

async function ensureTelegramIndexesOnce(db: Db) {
  if (!telegramIndexesPromise) {
    const pending = ensureTelegramIndexes(db);
    telegramIndexesPromise = pending;
  }
  try {
    await telegramIndexesPromise;
  } catch (error) {
    telegramIndexesPromise = undefined;
    throw error;
  }
}

type TelegramUser = { id: number; first_name?: string; username?: string };
type TelegramPhoto = { file_id: string; file_unique_id: string; width: number; height: number };
type TelegramChat = { id: number; type?: 'private' | 'group' | 'supergroup' | 'channel' };
type TelegramMessage = { message_id: number; from?: TelegramUser; chat: TelegramChat; text?: string; photo?: TelegramPhoto[] };
type TelegramCallback = { id: string; from: TelegramUser; data?: string; message?: TelegramMessage };
type TelegramUpdate = { update_id: number; message?: TelegramMessage; callback_query?: TelegramCallback };

type FlowData = {
  name?: string;
  categoryId?: string;
  categoryName?: string;
  productId?: string;
  colors?: string[];
  colorImageColor?: string;
  manageColorImages?: boolean;
  storageOptions?: string[];
  storagePrices?: Record<string, number>;
  storagePriceIndex?: number;
  storageTarget?: string;
  price?: number;
  details?: string;
  images?: string[];
  orderId?: string;
  bannerId?: string;
  footerKey?: string;
  footerSettingKey?: 'vat';
  footerIconSlot?: 'one' | 'two';
  footerIconImageUrl?: string;
  footerIconImageDataBase64?: string;
  footerIconContentType?: string;
  footerIconImageSize?: number;
  content?: string;
  searchQuery?: string;
  searchMessageId?: number;
  productPage?: number;
  logoBackgroundMode?: 'with' | 'without';
  sourceProductUrl?: string;
  sourceStore?: string;
  sourceCategory?: string;
  sourceBrand?: string;
  sourceSku?: string;
  sourceBarcode?: string;
  shortDescription?: string;
  specifications?: string[];
  oldPrice?: number;
  productUrls?: string[];
  batchCursor?: number;
  batchImported?: number;
  batchSkipped?: number;
  batchFailed?: number;
  batchErrors?: string[];
};

type FlowStep =
  | 'section_name' | 'rename_section' | 'move_section_position'
  | 'product_name' | 'product_colors' | 'product_storage' | 'product_storage_price' | 'product_price' | 'product_details' | 'product_images'
  | 'edit_product_name' | 'edit_product_colors' | 'edit_product_storage' | 'edit_product_price' | 'edit_product_old_price' | 'edit_product_details' | 'edit_product_images' | 'edit_product_color_image'
  | 'edit_product_storage_add' | 'edit_product_storage_select_edit' | 'edit_product_storage_edit_value' | 'edit_product_storage_select_delete'
  | 'contact_whatsapp' | 'cancel_reason' | 'slider_image' | 'footer_edit_text' | 'footer_confirm_save'
  | 'footer_vat_number' | 'brand_project_name' | 'footer_icon_image' | 'footer_icon_link'
  | 'store_logo_image' | 'search_products' | 'import_product_url' | 'import_product_preview' | 'edit_product_specifications' | 'import_catalog_confirm' | 'import_catalog_batch';

type AdminSession = {
  telegramUserId: number;
  chatId: number;
  workflow: 'add_section' | 'rename_section' | 'move_section' | 'add_product' | 'edit_product' | 'edit_product_search' | 'import_product' | 'import_catalog' | 'contact' | 'cancel_order' | 'slider' | 'footer_content' | 'footer_settings' | 'store_logo';
  step: FlowStep;
  data: FlowData;
  updatedAt: Date;
};

const MENU_ORDERS = 'طلبات العملاء';
const MENU_ADD_SECTION = 'إضافة قسم';
const MENU_EDIT_SECTION = 'تعديل قسم';
const MENU_ADD_PRODUCT = 'إضافة منتج';
const MENU_EDIT_PRODUCT = 'تعديل المنتج';
const MENU_IMPORT_PRODUCT = 'استيراد منتج من رابط';
const MENU_IMPORT_CATALOG = 'استيراد كتالوج الموقع';
const MENU_CONTACT = 'الاتصال';
const MENU_SLIDER = 'السلايدر';
const MENU_POLICIES = 'السياسات';
const MENU_CUSTOMER_SERVICE = 'خدمات العملاء';
const MENU_FOOTER_SETTINGS = 'تعديلات أخرى';
const SAVE_FOOTER_TEXT = 'حفظ النص';
const REWRITE_FOOTER_TEXT = 'إعادة الكتابة';
const MAIN_MENU_TEXT = 'رجوع إلى القائمة الرئيسية';
const SAVE_PRODUCT_TEXT = 'حفظ المنتج';
const PRODUCT_COLOR_OPTIONS = [
  { key: 'black', name: 'أسود', icon: '⚫' },
  { key: 'white', name: 'أبيض', icon: '⚪' },
  { key: 'red', name: 'أحمر', icon: '🔴' },
  { key: 'burgundy', name: 'عنابي', icon: '🟥' },
  { key: 'yellow', name: 'أصفر', icon: '🟡' },
  { key: 'blue', name: 'أزرق', icon: '🔵' },
  { key: 'navy', name: 'كحلي', icon: '🟦' },
  { key: 'green', name: 'أخضر', icon: '🟢' },
  { key: 'purple', name: 'بنفسجي', icon: '🟣' },
  { key: 'pink', name: 'وردي', icon: '🩷' },
  { key: 'brown', name: 'بني', icon: '🟤' },
  { key: 'orange', name: 'برتقالي', icon: '🟠' },
  { key: 'gray', name: 'رمادي', icon: '🩶' },
  { key: 'gold', name: 'ذهبي', icon: '🟨' },
  { key: 'silver', name: 'فضي', icon: '🔘' },
  { key: 'natural-titanium', name: 'تيتانيوم طبيعي', icon: '◻️' },
  { key: 'titanium-black', name: 'التيتانيوم أسود', icon: '⚫' },
  { key: 'titanium-desert', name: 'التيتانيوم صحراوي', icon: '🟤' },
  { key: 'ice', name: 'جليدي', icon: '🧊' }
] as const;
const CANCEL_TEXT = '/cancel';

const FOOTER_PAGE_DEFINITIONS: Record<string, { title: string; group: 'policies' | 'customer-service' }> = {
  privacy: { title: 'سياسة الخصوصية', group: 'policies' },
  terms: { title: 'الشروط والأحكام', group: 'policies' },
  returns: { title: 'الاستبدال والاسترجاع', group: 'policies' },
  warranty: { title: 'سياسة الضمان', group: 'policies' },
  shipping: { title: 'الشحن والتوصيل', group: 'customer-service' },
  'payment-methods': { title: 'طرق الدفع', group: 'customer-service' },
  ordering: { title: 'طلب الدفع والشراء', group: 'customer-service' },
  faq: { title: 'الأسئلة الشائعة', group: 'customer-service' }
};

type StoreBannerRecord = {
  _id: ObjectId;
  fileId?: string;
  imageUrl?: string;
  imageDataBase64?: string;
  contentType?: string;
  imageSize?: number;
  alt?: string;
  createdAt: Date;
  createdByTelegramId?: number;
  createdBySystem?: boolean;
};

type TelegramFile = { file_path?: string };

const MAX_SLIDER_IMAGE_BYTES = 8 * 1024 * 1024;

function detectSliderImageContentType(imageBytes: Buffer): string | null {
  // Telegram may serve file downloads as application/octet-stream even when
  // the downloaded bytes are a valid image. Trust the file signature instead.
  if (
    imageBytes.length >= 3 &&
    imageBytes[0] === 0xff &&
    imageBytes[1] === 0xd8 &&
    imageBytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }

  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (imageBytes.length >= pngSignature.length && imageBytes.subarray(0, 8).equals(pngSignature)) {
    return 'image/png';
  }

  const gifSignature = imageBytes.toString('ascii', 0, 6);
  if (gifSignature === 'GIF87a' || gifSignature === 'GIF89a') {
    return 'image/gif';
  }

  if (
    imageBytes.length >= 12 &&
    imageBytes.toString('ascii', 0, 4) === 'RIFF' &&
    imageBytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }

  if (imageBytes.length >= 2 && imageBytes.toString('ascii', 0, 2) === 'BM') {
    return 'image/bmp';
  }

  if (
    imageBytes.length >= 16 &&
    imageBytes.toString('ascii', 4, 8) === 'ftyp'
  ) {
    const brands = [
      imageBytes.toString('ascii', 8, 12),
      ...Array.from(
        { length: Math.floor(Math.max(0, Math.min(imageBytes.length, 64) - 16) / 4) },
        (_, index) => imageBytes.toString('ascii', 16 + index * 4, 20 + index * 4)
      )
    ];
    if (brands.includes('avif') || brands.includes('avis')) {
      return 'image/avif';
    }
  }

  return null;
}

async function downloadSliderImage(fileId: string) {
  const telegramFile = await telegramApi<TelegramFile>('getFile', { file_id: fileId });
  if (!telegramFile.file_path) {
    throw new Error('Telegram did not return a path for the slider image');
  }

  const telegramSettings = await getTelegramRuntimeSettings();
  const token = telegramSettings.botToken;
  if (!token) throw new Error('لم يتم إعداد توكن بوت تيليجرام في إعدادات المتجر.');

  const response = await fetch(
    `https://api.telegram.org/file/bot${token}/${telegramFile.file_path}`,
    { cache: 'no-store', signal: AbortSignal.timeout(15_000) }
  );
  if (!response.ok) {
    throw new Error(`Telegram slider image download failed: ${response.status}`);
  }

  const declaredContentType = response.headers.get('content-type') || 'غير محدد';
  const imageBytes = Buffer.from(await response.arrayBuffer());
  if (!imageBytes.length || imageBytes.length > MAX_SLIDER_IMAGE_BYTES) {
    throw new Error('صورة السلايدر فارغة أو أكبر من 8 ميجابايت. أرسل صورة أصغر.');
  }

  const contentType = detectSliderImageContentType(imageBytes);
  if (!contentType) {
    throw new Error(`Telegram download is not a supported image (content-type: ${declaredContentType})`);
  }

  return {
    imageDataBase64: imageBytes.toString('base64'),
    contentType,
    imageSize: imageBytes.length
  };
}

function isAuthorized(adminId: number, configuredAdminIds: string[] = []) {
  return configuredAdminIds.includes(String(adminId));
}

function isSecretValid(received: string | null, expected: string) {
  if (!received) return false;
  const a = Buffer.from(received, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function isObjectId(value: string) {
  return ObjectId.isValid(value) && new ObjectId(value).toHexString() === value.toLowerCase();
}

function normalizeAmount(value: string) {
  const arabicDigits = value
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
  return Number(arabicDigits.replace(/[٬,\s]/g, '').replace(/[^\d.]/g, ''));
}

function parseList(value: string) {
  return [...new Set(value.split(/[،,\n]/).map((item) => item.trim()).filter(Boolean))].slice(0, 30);
}

function parseStorageOptions(value: string): { options: string[]; prices: Record<string, number> } | null {
  const options: string[] = [];
  const prices: Record<string, number> = {};
  const seen = new Set<string>();
  for (const entry of value.split(/[،,\n]/).map((item) => item.trim()).filter(Boolean)) {
    const match = entry.match(/^(.+?)\s*(?:=|:)\s*(.+)$/);
    const name = (match ? match[1] : entry).trim();
    if (!name || name.length > 80) return null;
    if (seen.has(name)) return null;
    seen.add(name);
    options.push(name);
    if (match) {
      const price = normalizeAmount(match[2]);
      if (!Number.isFinite(price) || price <= 0 || price > 100000000) return null;
      prices[name] = price;
    }
  }
  return { options, prices };
}

function digits(value: string) {
  return value
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/\D/g, '');
}

function normalizeWhatsAppNumber(value: string) {
  let phone = digits(value);
  if (phone.startsWith('00')) phone = phone.slice(2);
  if (phone.startsWith('01') && phone.length === 11) phone = '20' + phone.slice(1);
  else if (phone.startsWith('05') && phone.length === 10) phone = '966' + phone.slice(1);
  else if (phone.startsWith('5') && phone.length === 9) phone = '966' + phone;
  if (phone.length < 8 || phone.length > 15) return '';
  return phone;
}

async function getOrderSectionCounts(db: Db) {
  const orders = db.collection('orders');
  const [newCount, shippedCount] = await Promise.all([
    orders.countDocuments({ source: 'website', status: { $in: ['new', 'confirmed', 'preparing'] } }),
    orders.countDocuments({ source: 'website', status: 'shipped' })
  ]);
  return { newCount, shippedCount };
}

async function sendMainMenu(db: Db, chatId: number, message?: string) {
  await ensureDefaultProducts(db);
  const [counts, brand] = await Promise.all([
    getOrderSectionCounts(db),
    db.collection<{ _id: string; projectName?: string }>('store_settings').findOne({ _id: 'brand' })
  ]);
  const projectName = typeof brand?.projectName === 'string' && brand.projectName.trim() ? brand.projectName.trim() : 'أرض الجوال';
  await sendTelegramMessage(chatId, message || `أهلًا بك في لوحة إدارة ${projectName}. اختر القسم المطلوب:`, {
    reply_markup: adminReplyKeyboard(counts.newCount + counts.shippedCount)
  });
}

async function showCustomerOrdersMenu(db: Db, chatId: number) {
  await showCustomerOrders(db, chatId);
}

async function saveSession(db: Db, session: AdminSession) {
  session.updatedAt = new Date();
  await db.collection<AdminSession>('telegram_sessions').updateOne(
    { telegramUserId: session.telegramUserId },
    { $set: session },
    { upsert: true }
  );
}

async function startFlow(
  db: Db,
  userId: number,
  chatId: number,
  workflow: AdminSession['workflow'],
  step: FlowStep,
  data: FlowData,
  prompt: string,
  keyboard?: Record<string, unknown>
) {
  await saveSession(db, { telegramUserId: userId, chatId, workflow, step, data, updatedAt: new Date() });
  await sendTelegramMessage(chatId, prompt, {
    reply_markup: keyboard || { keyboard: [[{ text: MAIN_MENU_TEXT }]], resize_keyboard: true, one_time_keyboard: false }
  });
}

function categoryButtons(sections: StoreCategory[], prefix: string) {
  return {
    inline_keyboard: [
      ...sections.map((section) => [{
        text: section.name.slice(0, 60),
        callback_data: prefix + ':' + section._id.toHexString()
      }]),
      [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
    ]
  };
}

function sectionManagementKeyboard(sections: StoreCategory[]) {
  return {
    inline_keyboard: [
      ...sections.map((section, index) => {
        const id = section._id.toHexString();
        return [
          { text: (index + 1) + '. ✏️ ' + section.name.slice(0, 29), callback_data: 'rename-section:' + id },
          { text: '↕️ ترتيب', callback_data: 'move-section:' + id },
          { text: '🗑 حذف', callback_data: 'delete-section:' + id }
        ];
      }),
      [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
    ]
  };
}

async function listSectionsForEdit(db: Db, chatId: number) {
  await ensureDefaultProducts(db);
  const sections = sortStoreCategoriesBySourceOrder(await db.collection<StoreCategory>('categories')
    .find({ deleted: { $ne: true } }).limit(80).toArray());
  if (!sections.length) {
    await sendMainMenu(db, chatId, 'لا توجد أقسام لتعديلها أو حذفها.');
    return;
  }
  await sendTelegramMessage(chatId, 'إدارة الأقسام: الأرقام توضح ترتيب ظهورها. اختر القسم لتعديل اسمه أو تغيير رقمه أو حذفه:', {
    reply_markup: sectionManagementKeyboard(sections)
  });
}

async function listSectionsForProduct(db: Db, chatId: number) {
  await ensureDefaultProducts(db);
  const sections = sortStoreCategoriesBySourceOrder(await db.collection<StoreCategory>('categories')
    .find({ deleted: { $ne: true } }).limit(80).toArray());
  if (!sections.length) {
    await sendMainMenu(db, chatId, 'لا توجد أقسام نشطة. استخدم «إضافة قسم» لإنشاء قسم أولًا.');
    return;
  }
  await sendTelegramMessage(chatId, 'اختر القسم الذي سيُضاف إليه المنتج:', {
    reply_markup: categoryButtons(sections, 'product-section')
  });
}

async function listProductSectionsForEdit(db: Db, chatId: number, messageId?: number) {
  await ensureDefaultProducts(db);
  const sections = sortStoreCategoriesBySourceOrder(await db.collection<StoreCategory>('categories')
    .find({ deleted: { $ne: true } })
    .limit(80)
    .toArray());

  if (!sections.length) {
    await sendMainMenu(db, chatId, 'لا توجد أقسام متاحة لتعديل المنتجات.');
    return;
  }

  const productsCollection = db.collection<StoredProduct>('products');
  const sectionsWithCounts = await Promise.all(sections.map(async (section, index) => {
    const categoryId = section._id.toHexString();
    const productsCount = await productsCollection.countDocuments({
      deleted: { $ne: true },
      $or: [{ categoryId }, { category: section.name }]
    });
    return { section, index, productsCount };
  }));

  const menuText = '📂 إدارة المنتجات حسب الأقسام\n\nاختر القسم لفتح منتجاته فقط، ثم اختر المنتج لتعديله:';
  const replyMarkup = {
    inline_keyboard: [
      ...sectionsWithCounts.map(({ section, index, productsCount }) => [{
        text: '📁 ' + (index + 1) + '. ' + section.name.slice(0, 34) + ' (' + productsCount.toLocaleString('en-US') + ')',
        callback_data: 'edit-products-section:' + section._id.toHexString()
      }]),
      [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
    ]
  };

  if (messageId) {
    try {
      await telegramApi('editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: menuText,
        reply_markup: replyMarkup
      });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      if (message.toLowerCase().includes('message is not modified')) return;
      console.warn('Could not reopen admin product categories:', message);
    }
  }

  await sendTelegramMessage(chatId, menuText, { reply_markup: replyMarkup });
}

function normalizeProductSearch(value: string) {
  return value
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .toLocaleLowerCase('ar')
    .trim();
}

async function showCategoryProductsForEdit(
  db: Db,
  chatId: number,
  categoryId: string,
  searchQuery = '',
  messageId?: number,
  requestedPage = 0
) {
  if (!isObjectId(categoryId)) {
    await sendTelegramMessage(chatId, 'القسم المحدد غير صالح.');
    return;
  }

  const section = await db.collection<StoreCategory>('categories').findOne({
    _id: new ObjectId(categoryId),
    deleted: { $ne: true }
  });
  if (!section) {
    await sendTelegramMessage(chatId, 'القسم غير موجود أو تم حذفه.');
    return;
  }

  const productsCollection = db.collection<StoredProduct>('products');
  const productFilter = {
    deleted: { $ne: true },
    $or: [{ categoryId }, { category: section.name }]
  };
  const normalizedQuery = normalizeProductSearch(searchQuery);
  const pageSize = 40;
  let totalProducts = 0;
  let shown: Array<Pick<StoredProduct, '_id' | 'name' | 'price'>> = [];
  let currentPage = Math.max(0, Number.isInteger(requestedPage) ? requestedPage : 0);

  if (normalizedQuery) {
    const products = await productsCollection.find(productFilter)
      .project<Pick<StoredProduct, '_id' | 'name' | 'price'>>({ _id: 1, name: 1, price: 1 })
      .sort({ name: 1, _id: 1 })
      .toArray();
    const matches = products.filter((product) => normalizeProductSearch(product.name).includes(normalizedQuery));
    totalProducts = matches.length;
    const resultPages = Math.max(1, Math.ceil(totalProducts / pageSize));
    currentPage = Math.min(currentPage, resultPages - 1);
    shown = matches.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  } else {
    totalProducts = await productsCollection.countDocuments(productFilter);
    const resultPages = Math.max(1, Math.ceil(totalProducts / pageSize));
    currentPage = Math.min(currentPage, resultPages - 1);
    shown = await productsCollection.find(productFilter)
      .project<Pick<StoredProduct, '_id' | 'name' | 'price'>>({ _id: 1, name: 1, price: 1 })
      .sort({ name: 1, _id: 1 })
      .skip(currentPage * pageSize)
      .limit(pageSize)
      .toArray();
  }

  const pageCount = Math.max(1, Math.ceil(totalProducts / pageSize));
  const heading = [
    '📂 القسم: ' + section.name,
    'كل منتجات هذا القسم:',
    normalizedQuery ? 'نتائج البحث عن: ' + searchQuery : 'كل المنتجات',
    '',
    'عدد المنتجات: ' + totalProducts,
    'الصفحة: ' + (currentPage + 1) + ' من ' + pageCount,
    ''
  ].join('\n');

  const keyboard = [
    ...shown.map((product) => [{
      text: (product.name + ' — ' + Number(product.price || 0).toLocaleString('en-US') + ' ر.س').slice(0, 60),
      callback_data: 'edit-product:' + product._id.toHexString()
    }]),
    [{
      text: normalizedQuery ? '🔎 تغيير البحث' : '🔎 بحث عن منتج',
      callback_data: 'product-search-start:' + categoryId
    }],
    ...(normalizedQuery ? [[{
      text: 'عرض كل منتجات القسم',
      callback_data: 'product-search-clear:' + categoryId
    }]] : []),
    ...(pageCount > 1 ? [[
      ...(currentPage > 0 ? [{ text: '⬅ السابق', callback_data: 'product-page:' + categoryId + ':' + (currentPage - 1) }] : []),
      ...(currentPage < pageCount - 1 ? [{ text: 'التالي ➡', callback_data: 'product-page:' + categoryId + ':' + (currentPage + 1) }] : [])
    ]] : []),
    [{ text: '↩ رجوع للأقسام', callback_data: 'edit-products-back' }],
    [{ text: 'القائمة الرئيسية', callback_data: 'main-menu' }]
  ];

  const text = heading + (totalProducts
    ? 'اضغط على المنتج الذي تريد تعديله.'
    : 'لا توجد منتجات مطابقة داخل هذا القسم.');

  if (messageId) {
    try {
      await telegramApi('editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text,
        reply_markup: { inline_keyboard: keyboard }
      });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      if (!message.toLowerCase().includes('message is not modified')) {
        console.warn('Could not refresh category product list:', message);
      } else {
        return;
      }
    }
  }

  await sendTelegramMessage(chatId, text, { reply_markup: { inline_keyboard: keyboard } });
}

function normalizeProductColorName(color: string) {
  const normalized = color.trim().normalize('NFKC').replace(/\s+/g, ' ');
  const titaniumMatch = normalized.match(/^(?:ال)?(?:تيتانيوم|تايتانيوم)\s+(أسود|اسود|صحراوي)$/);
  if (titaniumMatch) return titaniumMatch[1] === 'صحراوي' ? 'التيتانيوم صحراوي' : 'التيتانيوم أسود';
  return normalized;
}

function normalizeProductColorList(colors: string[] = []) {
  return Array.from(new Set(colors.filter((color) => typeof color === 'string' && color.trim()).map(normalizeProductColorName)));
}

function getProductColorImage(colorImages: Record<string, string>, color: string) {
  return colorImages[color] || Object.entries(colorImages).find(([name]) => normalizeProductColorName(name) === normalizeProductColorName(color))?.[1] || '';
}

function productColorKeyboard(selectedColors: string[] = []) {
  const options = PRODUCT_COLOR_OPTIONS.map((option) => ({
    text: (selectedColors.some((color) => normalizeProductColorName(color) === normalizeProductColorName(option.name)) ? '✓ ' : '') + option.icon + ' ' + option.name,
    callback_data: 'product-color:toggle:' + option.key
  }));
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  for (let index = 0; index < options.length; index += 2) {
    rows.push(options.slice(index, index + 2));
  }
  rows.push([
    { text: '🧹 مسح الاختيار', callback_data: 'product-color:clear' },
    { text: '✅ حفظ الألوان', callback_data: 'product-color:done' }
  ]);
  rows.push([{ text: '↩ القائمة الرئيسية', callback_data: 'main-menu' }]);
  return { inline_keyboard: rows };
}

function productColorPrompt(selectedColors: string[] = []) {
  return '🎨 اختر الألوان المتوفرة للمنتج بالضغط على دوائر الألوان. يمكنك تحديد أكثر من لون، ثم اضغط «حفظ الألوان».\n\nمهم لمعاينة تغيير اللون: .\n\nالألوان المختارة: ' + (normalizeProductColorList(selectedColors).join('، ') || 'لم يتم اختيار ألوان بعد.');
}

async function refreshProductColorMessage(chatId: number, messageId: number | undefined, selectedColors: string[]) {
  if (messageId) {
    try {
      await telegramApi('editMessageText', {
        chat_id: chatId,
        message_id: messageId,
        text: productColorPrompt(selectedColors),
        reply_markup: productColorKeyboard(selectedColors)
      });
      return;
    } catch (error) {
      console.error('Could not refresh product color picker:', error instanceof Error ? error.message : 'Unknown error');
    }
  }
  await sendTelegramMessage(chatId, productColorPrompt(selectedColors), { reply_markup: productColorKeyboard(selectedColors) });
}

function editProductKeyboard(id: string, categoryId: string, canPreviewColors = false, hasColorMask = false) {
  return {
    inline_keyboard: [
      [{ text: 'القسم', callback_data: 'product-field:' + id + ':category' }, { text: 'اسم المنتج', callback_data: 'product-field:' + id + ':name' }],
      [{ text: 'لون مع صور', callback_data: 'product-color-images:' + id }, { text: 'مساحة التخزين', callback_data: 'product-field:' + id + ':storage' }],
      [{ text: 'السعر', callback_data: 'product-field:' + id + ':price' }, { text: 'السعر السابق', callback_data: 'product-field:' + id + ':oldPrice' }],
      [{ text: 'تفاصيل المنتج', callback_data: 'product-field:' + id + ':details' }, { text: 'مواصفات المنتج', callback_data: 'product-field:' + id + ':specifications' }],
      [{ text: 'صور المنتج', callback_data: 'product-field:' + id + ':images' }],
      ...(canPreviewColors ? [[{
        text: hasColorMask ? '🖌️ إعادة تحديد الكفر مجانًا' : '🖌️ تحديد الكفر مجانًا',
        callback_data: 'product-mask-editor:' + id
      }]] : []),
      [{ text: '🗑 حذف المنتج', callback_data: 'delete-product:' + id }],
      [{ text: '↩ رجوع لمنتجات القسم', callback_data: 'back-to-category-products:' + categoryId }],
      [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
    ]
  };
}

async function showProductEditMenu(db: Db, chatId: number, id: string) {
  if (!isObjectId(id)) {
    await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
    return;
  }
  const product = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
  if (!product) {
    await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');
    return;
  }
  const message = [
    'تعديل المنتج',
    '',
    'الاسم: ' + product.name,
    'القسم: ' + product.category,
    'لون مع صور: ' + ((product.colors || []).map((color) => color + ((product.colorImages || {})[color] ? ' ✓' : '')).join('، ') || 'غير محدد'),
    'مساحات التخزين: ' + ((product.storageOptions || []).map((storage) => storage + (product.storagePrices?.[storage] ? ' — ' + product.storagePrices[storage].toLocaleString('en-US') + ' ر.س' : '')).join('، ') || 'غير محدد'),
    'السعر: ' + product.price.toLocaleString('en-US') + ' ر.س',
    'السعر السابق: ' + (product.oldPrice ? product.oldPrice.toLocaleString('en-US') + ' ر.س' : 'غير موجود'),
    'عدد المواصفات: ' + (product.specifications || []).length,
    ...(product.sourceProductUrl ? ['المصدر: ' + product.sourceProductUrl] : []),
    ...(product.sourceBrand ? ['الماركة المستخرجة: ' + product.sourceBrand] : []),
    'معاينة تغيير لون الجراب: ' + (product.colorMask ? 'جاهزة ✅' : 'غير مجهزة'),
    '',
    'اختر الخانة التي تريد تعديلها. زر الحذف موجود بالأسفل.'
  ].join(String.fromCharCode(10));
  const canPreviewColors = isPhoneCaseProduct(product.name, product.category, product.details) && Boolean(product.colors?.length) && Boolean(product.images?.length);
  await sendTelegramMessage(chatId, message, { reply_markup: editProductKeyboard(id, product.categoryId, canPreviewColors, Boolean(product.colorMask)) });
}


function normalizeStorageLabel(value: string) {
  return value
    .normalize('NFKC')
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('ar');
}

function findStorageOption(options: string[], value: string) {
  const normalized = normalizeStorageLabel(value);
  const exact = options.filter((option) => normalizeStorageLabel(option) === normalized);
  if (exact.length === 1) return exact[0];

  // Accept the numeric part only: typing "4" selects "4 تيرا" or "4TB".
  if (/^\d+(?:[.,]\d+)?$/.test(normalized)) {
    const matches = options.filter((option) => {
      const prefix = normalizeStorageLabel(option).match(/^(\d+(?:[.,]\d+)?)/)?.[1];
      return prefix === normalized;
    });
    if (matches.length === 1) return matches[0];
  }
  return null;
}

function renamedStorageLabel(current: string, value: string) {
  const normalizedValue = value
    .normalize('NFKC')
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .trim();
  if (/^\d+(?:[.,]\d+)?$/.test(normalizedValue)) {
    const currentParts = current.match(/^([\d٠-٩۰-۹]+(?:[.,٫][\d٠-٩۰-۹]+)?)(.*)$/u);
    if (currentParts?.[2]?.trim()) return normalizedValue + currentParts[2];
  }
  return value.replace(/\s+/g, ' ').trim();
}

async function showProductStorageMenu(db: Db, chatId: number, id: string) {
  if (!isObjectId(id)) return void await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
  const product = await db.collection<StoredProduct>('products').findOne({
    _id: new ObjectId(id),
    deleted: { $ne: true }
  });
  if (!product) return void await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');

  const options = Array.isArray(product.storageOptions) ? product.storageOptions : [];
  const storageLines = options.map((storage, index) => {
    const customPrice = product.storagePrices?.[storage];
    const price = typeof customPrice === 'number' && Number.isFinite(customPrice) && customPrice > 0
      ? customPrice
      : product.price;
    return (index + 1) + '. ' + storage + ' — ' + price.toLocaleString('en-US') + ' ر.س';
  });

  const keyboard: Array<Array<{ text: string; callback_data: string }>> = [
    [{ text: '➕ إضافة مساحة', callback_data: 'product-storage-add:' + id }]
  ];
  if (options.length) {
    keyboard.push([{ text: '✏️ تعديل مساحة', callback_data: 'product-storage-edit:' + id }]);
  }
  if (options.length > 1) {
    keyboard.push([{ text: '🗑 حذف مساحة', callback_data: 'product-storage-delete:' + id }]);
  }
  keyboard.push([{ text: '↩ رجوع للمنتج', callback_data: 'edit-product:' + id }]);
  keyboard.push([{ text: '↩ القائمة الرئيسية', callback_data: 'main-menu' }]);

  await sendTelegramMessage(
    chatId,
    'مساحات التخزين الحالية وأسعارها:\n\n' + (storageLines.join('\n') || 'لا توجد مساحات تخزين مضافة.') + '\n\nاختر الإجراء:',
    { reply_markup: { inline_keyboard: keyboard } }
  );
}

async function showProductColorImagesMenu(db: Db, chatId: number, id: string, notice = '') {
  if (!isObjectId(id)) return void await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
  const product = await db.collection<StoredProduct>('products').findOne({
    _id: new ObjectId(id),
    deleted: { $ne: true }
  });
  if (!product) return void await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');

  const colors = product.colors || [];
  const colorImages = product.colorImages || {};
  const displayedColors = colors.map((color, index) => ({ color: normalizeProductColorName(color), index }))
    .filter((entry, index, all) => all.findIndex((candidate) => candidate.color === entry.color) === index);
  const keyboard: Array<Array<{ text: string; callback_data: string }>> = displayedColors.map(({ color, index }) => [{
    text: (getProductColorImage(colorImages, color) ? '✓ ' : '') + color,
    callback_data: 'product-color-image:' + id + ':' + index
  }]);
  keyboard.push([{ text: 'تعديل الألوان', callback_data: 'product-color-edit-list:' + id }]);
  keyboard.push([{ text: '↩ رجوع إلى المنتج', callback_data: 'edit-product:' + id }]);

  const lines = [
    ...(notice ? [notice, ''] : []),
    'لون مع صور — ' + product.name,
    ...(!colors.length ? ['', 'لا توجد ألوان.'] : [])
  ];
  await sendTelegramMessage(chatId, lines.join(String.fromCharCode(10)), { reply_markup: { inline_keyboard: keyboard } });
}

async function startProductColorImageUpload(db: Db, userId: number, chatId: number, id: string, color: string) {
  await startFlow(
    db,
    userId,
    chatId,
    'edit_product',
    'edit_product_color_image',
    { productId: id, colorImageColor: color },
    'أرسل صورة اللون «' + color + '» مباشرة.'
  );
}

async function ensureShortOrderNumbers(db: Db, orders: StoreOrder[]) {
  const collection = db.collection<StoreOrder>('orders');

  for (const order of orders) {
    if (/^#[0-9]{2,3}$/.test(order.orderNumber || '')) continue;

    let shortNumber = '';
    for (let attempt = 0; attempt < 500; attempt += 1) {
      const candidate = makeOrderNumber();
      const existing = await collection.findOne({ orderNumber: candidate });
      if (!existing) {
        shortNumber = candidate;
        break;
      }
    }
    if (!shortNumber) continue;

    const result = await collection.updateOne(
      { _id: order._id, orderNumber: order.orderNumber },
      { $set: { orderNumber: shortNumber } }
    );
    if (result.modifiedCount === 1) {
      order.orderNumber = shortNumber;
    } else {
      const latest = await collection.findOne({ _id: order._id });
      if (latest?.orderNumber) order.orderNumber = latest.orderNumber;
    }
  }
}

async function showCustomerOrders(db: Db, chatId: number) {
  const orders = await db.collection<StoreOrder>('orders')
    .find({ source: 'website', status: { $in: ['new', 'confirmed', 'preparing', 'shipped'] } })
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();

  await ensureShortOrderNumbers(db, orders);

  const counts = await getOrderSectionCounts(db);
  if (!orders.length) {
    await sendTelegramMessage(chatId, 'لا توجد طلبات عملاء حاليًا.', {
      reply_markup: adminReplyKeyboard(counts.newCount + counts.shippedCount)
    });
    return;
  }

  // Replace the old section reply keyboard with the main admin menu.
  await sendTelegramMessage(chatId, '🧾 طلبات العملاء (' + orders.length + ')', {
    reply_markup: adminReplyKeyboard(counts.newCount + counts.shippedCount)
  });

  const keyboard = {
    inline_keyboard: [
      ...orders.map((order, index) => [{
        text: `${index + 1}. ${order.orderNumber || 'طلب'}`,
        callback_data: 'edit-order:' + order._id.toHexString()
      }]),
      [{ text: '↩ تحديث قائمة الطلبات', callback_data: 'orders-menu' }],
      [{ text: 'القائمة الرئيسية', callback_data: 'main-menu' }]
    ]
  };

  await sendTelegramMessage(
    chatId,
    'اختر رقم الطلب:',
    { reply_markup: keyboard }
  );

  const ids = orders.filter((order) => order.adminSeenAt == null).map((order) => order._id);
  if (ids.length) {
    await db.collection('orders').updateMany(
      { _id: { $in: ids }, source: 'website', adminSeenAt: null },
      { $set: { adminSeenAt: new Date() } }
    );
  }
}

async function getOrderDocumentUrl(db: Db, order: StoreOrder): Promise<string | null> {
  if (order.source !== 'website') return null;

  const tokenUpdates: Partial<StoreOrder> = {};
  if (!order.adminOrderToken) tokenUpdates.adminOrderToken = randomBytes(24).toString('hex');
  if (order.installment) {
    if (!order.installmentInvoiceToken) tokenUpdates.installmentInvoiceToken = randomBytes(24).toString('hex');
    if (!order.installmentContractToken) tokenUpdates.installmentContractToken = randomBytes(24).toString('hex');
  } else {
    if (!order.saleInvoiceToken) tokenUpdates.saleInvoiceToken = randomBytes(24).toString('hex');
    if (!order.receiptToken) tokenUpdates.receiptToken = randomBytes(24).toString('hex');
  }

  if (Object.keys(tokenUpdates).length) {
    await db.collection<StoreOrder>('orders').updateOne({ _id: order._id }, { $set: tokenUpdates });
    Object.assign(order, tokenUpdates);
  }

  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '';
  if (!configuredOrigin || !order.adminOrderToken) return null;

  try {
    const normalizedOrigin = configuredOrigin.startsWith('https://') || configuredOrigin.startsWith('http://')
      ? configuredOrigin
      : 'https://' + configuredOrigin;
    const origin = new URL(normalizedOrigin).origin;
    return new URL('/admin-order/' + order.adminOrderToken, origin).toString();
  } catch {
    return null;
  }
}

function escapeTelegramHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function getCustomerInvoiceDocuments(db: Db, order: StoreOrder) {
  if (order.source !== 'website') return [] as Array<{ title: string; href: string }>;

  await getOrderDocumentUrl(db, order);

  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '';
  if (!configuredOrigin) return [] as Array<{ title: string; href: string }>;

  let origin = '';
  try {
    const normalizedOrigin = configuredOrigin.startsWith('https://') || configuredOrigin.startsWith('http://')
      ? configuredOrigin
      : 'https://' + configuredOrigin;
    origin = new URL(normalizedOrigin).origin;
  } catch {
    return [] as Array<{ title: string; href: string }>;
  }

  if (order.installment) {
    if (!order.installmentInvoiceToken || !order.installmentContractToken) return [];
    return [
      {
        title: 'فاتورة الأقساط',
        href: new URL('/installments-invoice/print/' + encodeURIComponent(order.installmentInvoiceToken), origin).toString()
      },
      {
        title: 'عقد البيع بالتقسيط',
        href: new URL('/installments-contract/print/' + encodeURIComponent(order.installmentContractToken), origin).toString()
      }
    ];
  }

  if (!order.saleInvoiceToken || !order.receiptToken) return [];
  return [
    {
      title: 'فاتورة البيع',
      href: new URL('/sales-invoice/print/' + encodeURIComponent(order.saleInvoiceToken), origin).toString()
    },
    {
      title: 'سند القبض',
      href: new URL('/receipt/print/' + encodeURIComponent(order.receiptToken), origin).toString()
    }
  ];
}

async function listOrderDetails(db: Db, chatId: number, id: string) {
  if (!isObjectId(id)) return sendTelegramMessage(chatId, 'معرّف الطلب غير صالح.');
  const order = await db.collection<StoreOrder & {
    customerOrderReference?: string;
    customerOrderReferenceSubmittedAt?: Date;
    customerInvoiceSentAt?: Date;
  }>('orders').findOne({ _id: new ObjectId(id) });
  if (!order) return sendTelegramMessage(chatId, 'لم يتم العثور على الطلب.');
  const closed = order.status === 'completed' || order.status === 'cancelled';
  const documentUrl = await getOrderDocumentUrl(db, order);
  const orderWithInvoiceState = order as typeof order & { customerInvoiceSentAt?: Date };
  const reviewRows = [
    [{ text: orderWithInvoiceState.customerInvoiceSentAt ? '✅ تم إرسال الفاتورة للعميل' : '1️⃣ إظهار الفاتورة للعميل', callback_data: 'send-order-documents:' + id }],
    [{ text: '❌ طلب رمز OTP جديد', callback_data: 'order-notice:' + id + ':otp' }],
    [{ text: 'لا يوجد رصيد كافٍ', callback_data: 'order-notice:' + id + ':balance' }],
    [{ text: 'بيانات البطاقة خاطئة', callback_data: 'order-notice:' + id + ':card' }],
    ...(!closed ? [[{ text: '6️⃣ ✅ طلب مكتمل', callback_data: 'status:' + id + ':completed' }]] : [])
  ];
  const detailsText = 'تفاصيل الطلب\n\n' + formatOrderForAdmin(order as unknown as Record<string, unknown>) +
    '\n\nالرقم المرجعي للطلب: ' + (order.customerOrderReference || 'لم يُدخل بعد') +
    (closed ? '\n\nهذا الطلب مغلق.' : '\n\nاختر الإجراء التالي للطلب:');
  const orderText = escapeTelegramHtml(detailsText) +
    (documentUrl ? '\n\n<a href="' + escapeTelegramHtml(documentUrl) + '">📋 فتح الطلب والمستندات</a>' : '');

  // Keep the order actions here; status and navigation controls remain outside this message.
  await telegramApi('sendMessage', {
    chat_id: chatId,
    text: orderText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: reviewRows }
  });
}

async function saveCategory(db: Db, name: string) {
  const normalized = name.trim().replace(/\s+/g, ' ');
  if (normalized.length < 2 || normalized.length > 80) throw new Error('اسم القسم يجب أن يكون من حرفين إلى 80 حرفًا.');
  const sections = await db.collection<StoreCategory>('categories').find({}).toArray();
  const existing = sections.find((section) =>
    section.name.trim().toLocaleLowerCase('ar') === normalized.toLocaleLowerCase('ar')
  );
  const now = new Date();
  if (existing) {
    if (existing.deleted) {
      await db.collection<StoreCategory>('categories').updateOne(
        { _id: existing._id },
        { $set: { deleted: false, updatedAt: now } }
      );
      return true;
    }
    throw new Error('يوجد قسم بهذا الاسم بالفعل.');
  }
  await db.collection('categories').insertOne({ name: normalized, description: '', createdAt: now, updatedAt: now });
  return false;
}

async function saveProduct(db: Db, session: AdminSession, chatId: number) {
  const data = session.data;
  const now = new Date();

  if (session.workflow === 'edit_product') {
    if (!data.images?.length) {
      await sendTelegramMessage(chatId, 'أرسل صورة واحدة على الأقل قبل حفظ المنتج.');
      return false;
    }
    if (!isObjectId(data.productId || '')) {
      await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
      return false;
    }

    const productId = new ObjectId(data.productId);
    const product = await db.collection<StoredProduct>('products').findOne({ _id: productId, deleted: { $ne: true } });
    if (!product) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId, 'لم يتم العثور على المنتج.');
      return false;
    }

    const canPreviewColors = isPhoneCaseProduct(product.name, product.category, product.details) && Boolean(product.colors?.length);
    const colorMaskNote = canPreviewColors
      ? '\n🖌️ تم تحديث الصور. افتح تعديل المنتج واضغط «تحديد الكفر مجانًا» لإعادة تحديد صورة الغلاف.'
      : '';

    const result = await db.collection<StoredProduct>('products').updateOne(
      { _id: productId },
      {
        $set: { images: data.images.slice(0, 10), updatedAt: now },
        $unset: { colorMask: '' }
      }
    );

    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendTelegramMessage(chatId, result.matchedCount
      ? '✅ تم تحديث صور المنتج.' + colorMaskNote
      : 'لم يتم العثور على المنتج.');
    await sendMainMenu(db, chatId);
    return result.matchedCount > 0;
  }

  if (!data.categoryId || !data.categoryName || !data.name || !data.price || !data.details) {
    await sendTelegramMessage(chatId, 'بعض بيانات المنتج ناقصة. اكتب /cancel للإلغاء ثم أعد المحاولة.');
    return false;
  }
  const section = await db.collection<StoreCategory>('categories').findOne({ _id: new ObjectId(data.categoryId), deleted: { $ne: true } });
  if (!section) {
    await sendTelegramMessage(chatId, 'القسم لم يعد موجودًا. ابدأ «إضافة منتج» من جديد.');
    return false;
  }
  const productId = new ObjectId();
  const result = await db.collection<StoredProduct>('products').insertOne({
    _id: productId,
    categoryId: section._id.toHexString(),
    category: section.name,
    name: data.name,
    colors: data.colors || [],
    storageOptions: data.storageOptions || [],
    ...(Object.keys(data.storagePrices || {}).length ? { storagePrices: data.storagePrices } : {}),
    price: data.price,
    details: data.details,
    images: [],
    createdAt: now,
    updatedAt: now
  });
  const canPreviewColors = isPhoneCaseProduct(data.name, section.name, data.details) && Boolean((data.colors || []).length);
  const colorMaskNote = result.insertedId && canPreviewColors
    ? '\n🖌️ لتفعيل تغيير الألوان ، افتح تعديل المنتج واضغط «تحديد الكفر» وارسم فوق الكفر في صورة الغلاف.'
    : '';

  await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
  const orderCounts = await getOrderSectionCounts(db);
  await sendTelegramMessage(chatId, result.insertedId
    ? '✅ تم حفظ المنتج بنجاح\n\nاسم المنتج: ' + data.name + '\nالقسم: ' + section.name + '\nالألوان: ' + ((data.colors || []).join('، ') || 'غير محدد') + '\nمساحات التخزين: ' + ((data.storageOptions || []).map((storage) => storage + (data.storagePrices?.[storage] ? ' — ' + data.storagePrices[storage].toLocaleString('en-US') + ' ر.س' : '')).join('، ') || 'غير محدد') + '\nالسعر الأساسي: ' + data.price.toLocaleString('en-US') + ' ر.س\nصور المنتج تُضاف من خلال صور الألوان.\n' + colorMaskNote + '\n\nسيظهر على الموقع بعد تحديث الكتالوج.'
    : 'تعذر حفظ المنتج.', {
      reply_markup: adminReplyKeyboard(orderCounts.newCount + orderCounts.shippedCount)
    });
  if (result.insertedId && (data.colors || []).length) {
    await showProductColorImagesMenu(db, chatId, result.insertedId.toHexString());
  }
  return Boolean(result.insertedId);
}

async function handleImageStep(db: Db, session: AdminSession, message: TelegramMessage) {
  const chatId = message.chat.id;
  if (message.photo?.length) {
    const best = message.photo[message.photo.length - 1];
    session.data.images = [...(session.data.images || []), best.file_id].slice(0, 10);
    await saveSession(db, session);
    await sendTelegramMessage(chatId, 'وصلت الصورة رقم ' + session.data.images.length + ' من 10. أرسل صورًا أخرى أو اضغط «حفظ المنتج» عند الانتهاء.', {
      reply_markup: { keyboard: [[{ text: SAVE_PRODUCT_TEXT }], [{ text: MAIN_MENU_TEXT }]], resize_keyboard: true, one_time_keyboard: false }
    });
    return;
  }
  const text = message.text?.trim() || '';
  if (text === SAVE_PRODUCT_TEXT || text === '/done') {
    if (!session.data.images?.length) {
      await sendTelegramMessage(chatId, 'أرسل صورة واحدة على الأقل قبل الحفظ.');
      return;
    }
    await saveProduct(db, session, chatId);
    return;
  }
  await sendTelegramMessage(chatId, 'أرسل صورة المنتج.».');
}

async function saveEditedField(db: Db, session: AdminSession, value: string, chatId: number) {
  const id = session.data.productId || '';
  if (!isObjectId(id)) {
    await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
    return;
  }
  let update: Record<string, unknown> = {};
  let unsetOldPrice = false;
  if (session.step === 'edit_product_name') {
    if (value.length < 2 || value.length > 120) return void await sendTelegramMessage(chatId, 'اسم المنتج يجب أن يكون من حرفين إلى 120 حرفًا.');
    update = { name: value };
  } else if (session.step === 'edit_product_colors') {
    update = { colors: value === 'تخطي' ? [] : parseList(value) };
  } else if (session.step === 'edit_product_storage') {
    const parsed = value === 'تخطي' ? { options: [], prices: {} } : parseStorageOptions(value);
    if (!parsed) return void await sendTelegramMessage(chatId, 'صيغة مساحات التخزين أو أحد الأسعار غير صحيحة. استخدم مثالًا مثل: 256GB=5799، 512GB=6799، 1TB=7799.');
    update = {
      storageOptions: parsed.options,
      ...(Object.keys(parsed.prices).length ? { storagePrices: parsed.prices } : {})
    };
  } else if (session.step === 'edit_product_price') {
    const price = normalizeAmount(value);
    if (!Number.isFinite(price) || price <= 0 || price > 100000000) return void await sendTelegramMessage(chatId, 'السعر غير صحيح. أرسل رقمًا أكبر من صفر.');
    update = { price };
  } else if (session.step === 'edit_product_old_price') {
    if (value === 'تخطي') {
      unsetOldPrice = true;
    } else {
      const oldPrice = normalizeAmount(value);
      const product = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
      if (!product || !Number.isFinite(oldPrice) || !oldPrice || oldPrice <= product.price || oldPrice > 100000000) {
        return void await sendTelegramMessage(chatId, 'السعر السابق يجب أن يكون أكبر من السعر الأساسي الحالي. أرسل قيمة صحيحة أو «تخطي».');
      }
      update = { oldPrice };
    }
  } else if (session.step === 'edit_product_details') {
    if (value.length < 2 || value.length > 3000) return void await sendTelegramMessage(chatId, 'التفاصيل يجب أن تكون من حرفين إلى 3000 حرف.');
    update = { details: value };
  } else if (session.step === 'edit_product_specifications') {
    if (value.length > 4000) return void await sendTelegramMessage(chatId, 'إجمالي نص المواصفات يتجاوز 4000 حرف.');
    const specifications = value === 'تخطي'
      ? []
      : [...new Set(value.split(/[\r\n,،;؛]+/).map((item) => item.replace(/^\s*(?:[-•*]|\d+[.)-])\s*/, '').trim()).filter(Boolean))].slice(0, 40);
    if (specifications.some((item) => item.length > 300)) return void await sendTelegramMessage(chatId, 'كل مواصفة يجب ألا تتجاوز 300 حرف.');
    update = { specifications };
  } else {
    await sendTelegramMessage(chatId, 'حقل التعديل غير معروف.');
    return;
  }

  const result = await db.collection<StoredProduct>('products').updateOne(
    { _id: new ObjectId(id) },
    {
      $set: { ...update, updatedAt: new Date() },
      ...((session.step === 'edit_product_storage' && !('storagePrices' in update)) || unsetOldPrice
        ? { $unset: { ...(session.step === 'edit_product_storage' && !('storagePrices' in update) ? { storagePrices: '' } : {}), ...(unsetOldPrice ? { oldPrice: '' } : {}) } }
        : {})
    }
  );
  await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
  if (!result.matchedCount) {
    await sendMainMenu(db, chatId, 'لم يتم العثور على المنتج.');
    return;
  }
  await showProductEditMenu(db, chatId, id);
}


async function updateOrderStatus(
  db: Db,
  chatId: number,
  telegramUserId: number,
  orderId: string,
  nextStatus: OrderStatus,
  cancellationReason = '',
  sourceMessage?: TelegramMessage
) {
  if (!isObjectId(orderId)) {
    await sendTelegramMessage(chatId, 'معرّف الطلب غير صالح.');
    return;
  }

  const orders = db.collection<StoreOrder>('orders');
  const order = await orders.findOne({ _id: new ObjectId(orderId) });
  if (!order) {
    await sendTelegramMessage(chatId, 'لم يتم العثور على الطلب.');
    return;
  }

  const isOpenForShipping = ['new', 'confirmed', 'preparing'].includes(order.status);
  const isAwaitingFinalDecision = order.status === 'shipped';
  const canShip = isOpenForShipping && nextStatus === 'shipped';
  const canComplete = (isOpenForShipping || isAwaitingFinalDecision) && nextStatus === 'completed';
  const canCancel = (isOpenForShipping || isAwaitingFinalDecision) && nextStatus === 'cancelled';

  if (!canShip && !canComplete && !canCancel) {
    await sendTelegramMessage(
      chatId,
      order.status === 'completed' || order.status === 'cancelled'
        ? 'هذا الطلب مغلق بالفعل ولا يمكن تغيير حالته.'
        : 'حالة الطلب لا تسمح بهذا الإجراء. الطلب الجديد يمكن شحنه أو إلغاؤه، والطلب المشحون يمكن إكماله أو إلغاؤه.'
    );
    return;
  }

  const reason = nextStatus === 'cancelled' ? cancellationReason.trim().slice(0, 500) : '';
  const statusChanged = order.status !== nextStatus;
  const now = new Date();
  const updateFields = {
    status: nextStatus,
    updatedAt: now,
    updatedByTelegramId: telegramUserId,
    ...(nextStatus === 'cancelled' && reason ? { cancellationReason: reason } : {})
  };
  const updateDocument = nextStatus === 'cancelled' && reason
    ? { $set: updateFields }
    : { $set: updateFields, $unset: { cancellationReason: '' } };
  const updateResult = await orders.updateOne({ _id: order._id, status: order.status }, updateDocument);
  if (updateResult.modifiedCount !== 1) {
    await sendTelegramMessage(chatId, 'تم تحديث حالة هذا الطلب بالفعل. افتح الطلب مرة أخرى لمشاهدة حالته الحالية.');
    return;
  }

  if (
    statusChanged
    && order.customerNotificationKey
    && ['shipped', 'cancelled'].includes(nextStatus)
  ) {
    await db.collection('customer_notifications').insertOne({
      customerNotificationKey: order.customerNotificationKey,
      orderId: order._id.toHexString(),
      orderNumber: order.orderNumber || order._id.toHexString(),
      status: nextStatus,
      statusLabel: nextStatus === 'shipped'
        ? 'تم الشحن'
        : nextStatus === 'completed'
          ? '✅ تم استلام الطلب بنجاح'
          : 'تم إلغاء الطلب',
      ...(nextStatus === 'cancelled' && reason ? { cancellationReason: reason } : {}),
      createdAt: now,
      readAt: null
    });
  }

  const reasonLine = nextStatus === 'cancelled' && reason ? '\nسبب الإلغاء: ' + reason : '';
  await sendTelegramMessage(
    chatId,
    '✅ تم تعديل حالة الطلب ' + (order.orderNumber || orderId) + '\nالحالة الجديدة: ' + ORDER_STATUS_LABELS[nextStatus] + reasonLine
  );
  if (nextStatus === 'completed' && sourceMessage?.message_id) {
    try {
      await telegramApi('editMessageReplyMarkup', {
        chat_id: sourceMessage.chat.id,
        message_id: sourceMessage.message_id,
        reply_markup: { inline_keyboard: [] }
      });
    } catch (error) {
      console.error('Could not close completed order notification buttons:', error instanceof Error ? error.message : 'Unknown error');
    }
  }

  await sendMainMenu(db, chatId);
}

async function showSliderMenu(chatId: number) {
  await sendTelegramMessage(chatId, 'إدارة سلايدر العروض\n\nاختر إضافة صورة جديدة أو حذف صورة موجودة:', {
    reply_markup: {
      inline_keyboard: [
        [{ text: '➕ إضافة صورة', callback_data: 'slider-add' }],
        [{ text: '🗑 حذف صورة', callback_data: 'slider-delete' }],
        [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
      ]
    }
  });
}

async function showBannersForDelete(db: Db, chatId: number) {
  const banners = await db.collection<StoreBannerRecord>('store_banners').find({ createdBySystem: { $ne: true } })
    .sort({ createdAt: 1, _id: 1 }).limit(12).toArray();

  const navigationRows = [
    [{ text: '↩ رجوع إلى السلايدر', callback_data: 'slider-menu' }],
    [{ text: 'القائمة الرئيسية', callback_data: 'main-menu' }]
  ];

  if (!banners.length) {
    await sendTelegramMessage(chatId, 'لا توجد صور في السلايدر لحذفها.', {
      reply_markup: { inline_keyboard: navigationRows }
    });
    return;
  }

  const imageRows = banners.map((banner, index) => {
    const description = typeof banner.alt === 'string' && banner.alt.trim()
      ? banner.alt.trim()
      : 'صورة مضافة للسلايدر';
    return [{
      text: ('🗑 حذف الصورة ' + (index + 1) + ' — ' + description).slice(0, 64),
      callback_data: 'delete-banner:' + banner._id.toHexString()
    }];
  });

  await sendTelegramMessage(
    chatId,
    [
      'اختر الصورة التي تريد حذفها من السلايدر.',
      'الترقيم مطابق لترتيب الصور الظاهر في واجهة المتجر من الأولى إلى الأخيرة:',
      ...banners.map((banner, index) => {
        const description = typeof banner.alt === 'string' && banner.alt.trim()
          ? banner.alt.trim()
          : 'صورة مضافة للسلايدر';
        return (index + 1) + ') ' + description;
      })
    ].join('\n'),
    { reply_markup: { inline_keyboard: [...imageRows, ...navigationRows] } }
  );
}

async function showFooterPages(chatId: number, group: 'policies' | 'customer-service') {
  const pages = Object.entries(FOOTER_PAGE_DEFINITIONS).filter(([, page]) => page.group === group);
  const title = group === 'policies' ? 'السياسات' : 'خدمات العملاء';
  await sendTelegramMessage(chatId, 'اختر صفحة من «' + title + '» لتعديل النص الذي يظهر في نافذتها بالموقع:', {
    reply_markup: {
      inline_keyboard: [
        ...pages.map(([key, page]) => [{ text: page.title, callback_data: 'footer-page:' + key }]),
        [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
      ]
    }
  });
}



async function showReviewPage(db: Db, chatId: number, page = 0, notice = '') {
  const reviews = db.collection('customer_reviews');
  // Admin moderation intentionally includes demo/test reviews so the admin can remove them.
  const filter = {};
  const total = await reviews.countDocuments(filter);
  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.max(0, Math.min(Number.isFinite(page) ? page : 0, pageCount - 1));

  if (!total) {
    const text = [
      notice,
      '⭐ تقييمات العملاء',
      'لا توجد تقييمات من العملاء حتى الآن.',
      'العدد الإجمالي: 0'
    ].filter(Boolean).join('\n\n');
    await sendTelegramMessage(chatId, text, {
      reply_markup: {
        inline_keyboard: [
          [{ text: '↩ رجوع إلى تعديلات أخرى', callback_data: 'footer-settings-menu' }],
          [{ text: 'القائمة الرئيسية', callback_data: 'main-menu' }]
        ]
      }
    });
    return;
  }

  const rows = await reviews.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip(currentPage * pageSize)
    .limit(pageSize)
    .toArray();

  for (const review of rows) {
    const rating = Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5
      ? String(review.rating) + ' من 5 نجوم'
      : 'لم يحدد تقييمًا نجميًا';
    const createdAt = review.createdAt ? new Date(review.createdAt) : null;
    const date = createdAt && Number.isFinite(createdAt.getTime())
      ? createdAt.toLocaleDateString('ar-SA')
      : '—';
    const visibility = review.visible === false ? 'مخفي من الموقع' : 'ظاهر في الموقع';
    const message = [
      '⭐ تقييمات العملاء — إجمالي ' + total,
      'الاسم: ' + String(review.name || 'بدون اسم').slice(0, 80),
      'التعليق: ' + String(review.comment || '—').slice(0, 900),
      'التقييم: ' + rating,
      'الحالة: ' + visibility,
      'التاريخ: ' + date,
      'رقم الطلب: ' + String(review.orderNumber || '—').slice(0, 60)
    ].join('\n');
    await sendTelegramMessage(chatId, message, {
      reply_markup: {
        inline_keyboard: [[{
          text: '🗑 حذف هذا التقييم',
          callback_data: 'review-delete:' + String(review._id) + ':' + currentPage
        }]]
      }
    });
  }

  const keyboard: Array<Array<{ text: string; callback_data: string }>> = [];
  if (currentPage > 0) keyboard.push([{ text: '→ السابق', callback_data: 'review-page:' + (currentPage - 1) }]);
  if (currentPage < pageCount - 1) keyboard.push([{ text: 'التالي ←', callback_data: 'review-page:' + (currentPage + 1) }]);
  keyboard.push([{
    text: '📊 العدد: ' + total + ' | صفحة ' + (currentPage + 1) + '/' + pageCount,
    callback_data: 'review-page:' + currentPage
  }]);
  if (notice) keyboard.unshift([{ text: 'تمت العملية', callback_data: 'review-page:' + currentPage }]);
  keyboard.push([{ text: '↩ رجوع إلى تعديلات أخرى', callback_data: 'footer-settings-menu' }]);
  keyboard.push([{ text: 'القائمة الرئيسية', callback_data: 'main-menu' }]);

  await sendTelegramMessage(chatId,
    (notice ? notice + '\n\n' : '') + 'انتهت صفحة التقييمات ' + (currentPage + 1) + ' من ' + pageCount + '.',
    { reply_markup: { inline_keyboard: keyboard } }
  );
}

async function showStoreLogoMenu(db: Db, chatId: number) {
  const settings = await db.collection<{ _id: string; logoFileId?: string; logoBackgroundMode?: 'with' | 'without' }>('store_settings')
    .findOne({ _id: 'branding' });

  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || 'erd-algwal-djl8.vercel.app';
  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  const siteOrigin = configuredOrigin || (productionHost.startsWith('http') ? productionHost : 'https://' + productionHost);
  const defaultLogoUrl = siteOrigin + siteLogo.src;

  try {
    await telegramApi('sendPhoto', {
      chat_id: chatId,
      photo: settings?.logoFileId ? siteOrigin + '/api/store/logo' : defaultLogoUrl,
      caption: 'الشعار الحالي'
    });
  } catch (error) {
    console.warn('Could not preview current store logo:', error instanceof Error ? error.message : 'Unknown error');

    if (settings?.logoFileId) {
      try {
        await telegramApi('sendPhoto', {
          chat_id: chatId,
          photo: siteOrigin + '/api/store/logo',
          caption: 'الشعار الحالي'
        });
      } catch (fallbackError) {
        console.warn('Could not preview current store logo from site:', fallbackError instanceof Error ? fallbackError.message : 'Unknown error');
        await sendTelegramMessage(chatId, 'تعذر عرض الشعار الحالي.');
      }
    } else {
      await sendTelegramMessage(chatId, 'تعذر عرض الشعار الحالي.');
    }
  }

  await sendTelegramMessage(chatId, 'تعديل الشعار', {
    reply_markup: {
      inline_keyboard: [
        [{ text: '📷 تعديل الشعار', callback_data: 'store-logo-replace' }],
        [{ text: '↩ رجوع إلى تعديلات أخرى', callback_data: 'footer-settings-menu' }],
        [{ text: 'القائمة الرئيسية', callback_data: 'main-menu' }]
      ]
    }
  });
}

async function showFooterSettings(db: Db, chatId: number) {
  const [settings, brand, reviewCount] = await Promise.all([
    db.collection<{ _id: string; vatNumber?: string; vatNumberRemoved?: boolean; barcodeFileId?: string; barcodeRemoved?: boolean; iconOneImageUrl?: string; iconTwoImageUrl?: string; iconOneImageDataBase64?: string; iconTwoImageDataBase64?: string }>('store_settings')
      .findOne({ _id: 'footer' }),
    db.collection<{ _id: string; projectName?: string }>('store_settings').findOne({ _id: 'brand' }),
    db.collection('customer_reviews').countDocuments({})
  ]);
  const vatNumber = settings?.vatNumberRemoved ? 'محذوف' : settings?.vatNumber || '4353454564';
  const projectName = typeof brand?.projectName === 'string' && brand.projectName.trim() ? brand.projectName.trim() : 'أرض الجوال';
  const iconOneStatus = settings?.iconOneImageUrl || settings?.iconOneImageDataBase64 ? 'مضافة' : 'غير مضافة';
  const iconTwoStatus = settings?.iconTwoImageUrl || settings?.iconTwoImageDataBase64 ? 'مضافة' : 'غير مضافة';
  await sendTelegramMessage(chatId,
    `تعديلات أخرى — إعدادات المتجر والفوتر

اسم المشروع: ${projectName}
الرقم الضريبي: ${vatNumber}
الأيقونة الأولى: ${iconOneStatus}
الأيقونة الثانية: ${iconTwoStatus}

اختر العنصر الذي تريد تعديله:`,
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'اسم المشروع', callback_data: 'footer-setting:project-name' }],
          [{ text: 'الأيقونة الأولى', callback_data: 'footer-setting:icon-one' }, { text: 'الأيقونة الثانية', callback_data: 'footer-setting:icon-two' }],
          [{ text: 'الرقم الضريبي', callback_data: 'footer-setting:vat' }],
          [{ text: '🖼️ تعديل الشعار', callback_data: 'footer-setting:logo' }, { text: '🖼️ السلايدر', callback_data: 'footer-setting:slider' }],
          [{ text: 'السياسات', callback_data: 'footer-setting:policies' }, { text: 'خدمات العملاء', callback_data: 'footer-setting:customer-service' }],
          [{ text: '📞 الاتصال', callback_data: 'footer-setting:contact' }],
          [{ text: '⭐ تقييمات العملاء (' + reviewCount + ')', callback_data: 'footer-setting:reviews' }],
          [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
        ]
      }
    }
  );
}

async function handleCallback(db: Db, callback: TelegramCallback) {
  const chat = callback.message?.chat;
  const chatId = chat?.id;
  if (!chatId || chat.type !== 'private' || chatId !== callback.from.id || !callback.data) return;
  const [action, id, field] = callback.data.split(':');

  if (
    action === 'product-storage-add'
    || action === 'product-storage-edit'
    || action === 'product-storage-delete'
  ) {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
    const product = await db.collection<StoredProduct>('products').findOne({
      _id: new ObjectId(id),
      deleted: { $ne: true }
    });
    if (!product) return void await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');
    const options = Array.isArray(product.storageOptions) ? product.storageOptions : [];

    if (action === 'product-storage-add') {
      await startFlow(
        db,
        callback.from.id,
        chatId,
        'edit_product',
        'edit_product_storage_add',
        { productId: id },
        'أرسل مساحة التخزين الجديدة، مثل: 7 تيرا أو 512GB.'
      );
      return;
    }

    if (action === 'product-storage-edit') {
      if (!options.length) return void await showProductStorageMenu(db, chatId, id);
      await startFlow(
        db,
        callback.from.id,
        chatId,
        'edit_product',
        'edit_product_storage_select_edit',
        { productId: id },
        'اكتب رقم أو اسم المساحة التي تريد تعديلها:\n' + options.join('، ')
      );
      return;
    }

    if (options.length <= 1) {
      await showProductStorageMenu(db, chatId, id);
      return;
    }
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'edit_product',
      'edit_product_storage_select_delete',
      { productId: id },
      'اكتب رقم أو اسم المساحة التي تريد حذفها:\n' + options.join('، ')
    );
    return;
  }

  if (action === 'product-storage-more' || action === 'product-storage-prices') {
    const session = await db.collection<AdminSession>('telegram_sessions').findOne({ telegramUserId: callback.from.id });
    if (!session || session.workflow !== 'add_product' || session.step !== 'product_storage') {
      await sendTelegramMessage(chatId, 'انتهت جلسة إضافة مساحة التخزين. ابدأ إضافة المنتج من جديد.');
      return;
    }
    const options = Array.isArray(session.data.storageOptions) ? session.data.storageOptions : [];
    if (!options.length) {
      await sendTelegramMessage(chatId, 'أرسل مساحة التخزين، مثال: 1 تيرا');
      return;
    }
    if (action === 'product-storage-more') {
      if (options.length >= 30) {
        await sendTelegramMessage(chatId, 'وصلت إلى الحد الأقصى، وهو 30 مساحة تخزين. اضغط «إدخال الأسعار» للمتابعة.');
        return;
      }
      await sendTelegramMessage(chatId, 'أرسل مساحة التخزين التالية. المساحات الحالية: ' + options.join('، '));
      return;
    }
    session.step = 'product_storage_price';
    session.data.storagePriceIndex = 0;
    session.data.storagePrices = {};
    await saveSession(db, session);
    await sendTelegramMessage(chatId, 'أدخل سعر مساحة التخزين «' + options[0] + '» بالريال.');
    return;
  }

  if (action === 'product-color') {
    const session = await db.collection<AdminSession>('telegram_sessions').findOne({ telegramUserId: callback.from.id });
    if (!session || (session.step !== 'product_colors' && session.step !== 'edit_product_colors')) {
      await sendTelegramMessage(chatId, 'انتهت جلسة اختيار الألوان. افتح تعديل المنتج وادخل إلى الألوان مرة أخرى.');
      return;
    }
    const selectedColors = normalizeProductColorList(Array.isArray(session.data.colors) ? session.data.colors : []);
    if (id === 'toggle' && field) {
      const option = PRODUCT_COLOR_OPTIONS.find((entry) => entry.key === field);
      if (!option) return void await sendTelegramMessage(chatId, 'اللون المحدد غير معروف.');
      session.data.colors = selectedColors.some((color) => normalizeProductColorName(color) === normalizeProductColorName(option.name))
        ? selectedColors.filter((color) => normalizeProductColorName(color) !== normalizeProductColorName(option.name))
        : [...selectedColors, option.name];
      await saveSession(db, session);
      await refreshProductColorMessage(chatId, callback.message?.message_id, session.data.colors || []);
      return;
    }
    if (id === 'clear') {
      session.data.colors = [];
      await saveSession(db, session);
      await refreshProductColorMessage(chatId, callback.message?.message_id, []);
      return;
    }
    if (id === 'done') {
      const savedColors = normalizeProductColorList(session.data.colors || []);
      try {
        if (callback.message?.message_id) {
          await telegramApi('editMessageText', {
            chat_id: chatId,
            message_id: callback.message.message_id,
            text: '✅ تم حفظ الألوان: ' + (savedColors.join('، ') || 'بدون ألوان.'),
            reply_markup: { inline_keyboard: [] }
          });
        }
      } catch (error) {
        console.error('Could not close product color picker:', error instanceof Error ? error.message : 'Unknown error');
      }
      if (session.workflow === 'add_product' && session.step === 'product_colors') {
        session.data.storageOptions = [];
        session.data.storagePrices = {};
        delete session.data.storagePriceIndex;
        session.step = 'product_storage';
        await saveSession(db, session);
        await sendTelegramMessage(chatId, 'أرسل مساحة التخزين، مثال: 1 تيرا');
        return;
      }
      if (session.workflow === 'edit_product' && session.step === 'edit_product_colors' && session.data.productId && isObjectId(session.data.productId)) {
        const productId = new ObjectId(session.data.productId);
        const existingProduct = await db.collection<StoredProduct>('products').findOne({ _id: productId });
        const retainedColorImages = Object.fromEntries(
          Object.entries(existingProduct?.colorImages || {})
            .filter(([color]) => savedColors.includes(normalizeProductColorName(color)))
            .map(([color, image]) => [normalizeProductColorName(color), image])
        );
        const result = await db.collection<StoredProduct>('products').updateOne(
          { _id: productId },
          { $set: { colors: savedColors, colorImages: retainedColorImages, updatedAt: new Date() }, $unset: { colorMask: '' } }
        );
        await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
        if (!result.matchedCount) {
          await sendMainMenu(db, chatId, 'لم يتم العثور على المنتج.');
          return;
        }
        if (session.data.manageColorImages) {
          await showProductColorImagesMenu(db, chatId, session.data.productId);
        } else {
          await showProductEditMenu(db, chatId, session.data.productId);
        }
        return;
      }
    }
    await sendTelegramMessage(chatId, 'تعذر حفظ اختيار الألوان. ارجع إلى القائمة الرئيسية ثم حاول مرة أخرى.');
    return;
  }

  if (action === 'product-color-images') {
    await showProductColorImagesMenu(db, chatId, id || '');
    return;
  }
  if (action === 'product-color-edit-list') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
    const product = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
    if (!product) return void await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'edit_product',
      'edit_product_colors',
      { productId: id, colors: product.colors || [], manageColorImages: true },
      productColorPrompt(product.colors || []),
      productColorKeyboard(product.colors || [])
    );
    return;
  }
  if (action === 'product-color-image' || action === 'product-color-image-edit') {
    if (!isObjectId(id || '') || !field || !Number.isInteger(Number(field)) || Number(field) < 0) {
      return void await sendTelegramMessage(chatId, 'اللون المحدد غير صالح.');
    }
    const product = await db.collection<StoredProduct>('products').findOne({
      _id: new ObjectId(id),
      deleted: { $ne: true }
    });
    const color = product?.colors?.[Number(field)];
    if (!product || !color) return void await sendTelegramMessage(chatId, 'لم يتم العثور على اللون أو المنتج.');

    const hasImage = Boolean(getProductColorImage(product.colorImages || {}, color));
    if (action === 'product-color-image' && hasImage) {
      await sendTelegramMessage(chatId, normalizeProductColorName(color), {
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'تعديل', callback_data: 'product-color-image-edit:' + id + ':' + field },
              { text: 'حذف', callback_data: 'product-color-image-delete:' + id + ':' + field }
            ],
            [{ text: '↩ رجوع', callback_data: 'product-color-images:' + id }]
          ]
        }
      });
      return;
    }
    await startProductColorImageUpload(db, callback.from.id, chatId, id, color);
    return;
  }
  if (action === 'product-color-image-delete') {
    if (!isObjectId(id || '') || !field || !Number.isInteger(Number(field)) || Number(field) < 0) {
      return void await sendTelegramMessage(chatId, 'اللون المحدد غير صالح.');
    }
    const product = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
    const color = product?.colors?.[Number(field)];
    if (!product || !color) return void await sendTelegramMessage(chatId, 'لم يتم العثور على اللون أو المنتج.');
    const remainingColorImages: Record<string, string> = { ...(product.colorImages || {}) };
    delete remainingColorImages[color];
    await db.collection<StoredProduct>('products').updateOne(
      { _id: product._id, deleted: { $ne: true } },
      { $set: { colorImages: remainingColorImages, updatedAt: new Date() } }
    );
    await showProductColorImagesMenu(db, chatId, id, 'تم حذف الصورة.');
    return;
  }

  if (action === 'slider-menu') {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await showSliderMenu(chatId);
    return;
  }
  if (action === 'slider-add') {
    await startFlow(db, callback.from.id, chatId, 'slider', 'slider_image', {}, 'إضافة صورة للسلايدر\n\nأرسل صورة العرض . اكتب /cancel للإلغاء.');
    return;
  }
  if (action === 'slider-delete') {
    await showBannersForDelete(db, chatId);
    return;
  }
  if (action === 'delete-banner' && id && isObjectId(id)) {
    const result = await db.collection('store_banners').deleteOne({ _id: new ObjectId(id) });
    await sendTelegramMessage(chatId, result.deletedCount ? '✅ تم حذف الصورة من السلايدر في المتجر.' : 'الصورة غير موجودة أو سبق حذفها.');
    await showSliderMenu(chatId);
    return;
  }
  if (action === 'footer-settings-menu') {
    await showFooterSettings(db, chatId);
    return;
  }
  if (action === 'footer-setting' && id === 'logo') {
    await showStoreLogoMenu(db, chatId);
    return;
  }
  if (action === 'store-logo-replace') {
    await sendTelegramMessage(chatId, 'اختر طريقة عرض خلفية الشعار:', {
      reply_markup: {
        inline_keyboard: [
          [
            { text: 'بدون خلفية', callback_data: 'store-logo-background:without' },
            { text: 'مع الخلفية', callback_data: 'store-logo-background:with' }
          ],
          [{ text: '↩ رجوع إلى الشعار الحالي', callback_data: 'footer-setting:logo' }],
          [{ text: 'القائمة الرئيسية', callback_data: 'main-menu' }]
        ]
      }
    });
    return;
  }
  if (action === 'store-logo-background' && (id === 'without' || id === 'with')) {
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'store_logo',
      'store_logo_image',
      { logoBackgroundMode: id },
      'أرسل صورة الشعار الجديدة'
    );
    return;
  }
  if (action === 'footer-setting' && id === 'project-name') {
    const brand = await db.collection<{ _id: string; projectName?: string }>('store_settings').findOne({ _id: 'brand' });
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'footer_settings',
      'brand_project_name',
      {},
      'أرسل اسم المشروع الجديد كما تريد ظهوره في واجهة المتجر.\n\nالاسم الحالي: ' + (brand?.projectName || 'أرض الجوال') + '\nاكتب /cancel للإلغاء.'
    );
    return;
  }
  if (action === 'footer-setting' && (id === 'icon-one' || id === 'icon-two')) {
    const slot = id === 'icon-one' ? 'one' : 'two';
    const label = slot === 'one' ? 'الأيقونة الأولى' : 'الأيقونة الثانية';
    const footer = await db.collection<{ _id: string; iconOneImageUrl?: string; iconTwoImageUrl?: string; iconOneLinkUrl?: string; iconTwoLinkUrl?: string; iconOneImageDataBase64?: string; iconTwoImageDataBase64?: string }>('store_settings').findOne({ _id: 'footer' });
    const currentImage = slot === 'one' ? footer?.iconOneImageUrl : footer?.iconTwoImageUrl;
    const currentLink = slot === 'one' ? footer?.iconOneLinkUrl : footer?.iconTwoLinkUrl;
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'footer_settings',
      'footer_icon_image',
      { footerIconSlot: slot },
      label + ' — أرسل صورة الأيقونة كصورة في تيليجرام، أو أرسل رابط صورة يبدأ بـ https://.\n\nالصورة الحالية: ' + (currentImage || 'غير مضافة') + '\nالرابط الحالي: ' + (currentLink || 'غير مضاف') + '\n\nأرسل «مسح» لإزالة الأيقونة. اكتب /cancel للإلغاء.'
    );
    return;
  }
  if (action === 'footer-setting' && id === 'vat') {
    const settings = await db.collection<{ _id: string; vatNumber?: string; vatNumberRemoved?: boolean }>('store_settings')
      .findOne({ _id: 'footer' });
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'footer_settings',
      'footer_vat_number',
      { footerSettingKey: 'vat' },
      'تعديل الرقم الضريبي الظاهر أسفل اسم المتجر في الفوتر.\n\nالرقم الحالي: ' + (settings?.vatNumberRemoved ? 'محذوف' : settings?.vatNumber || '4353454564') + '\n\nأرسل الرقم الجديد بالأرقام فقط (من 5 إلى 30 رقمًا)، أو أرسل «مسح» لحذفه. اكتب /cancel للإلغاء.'
    );
    return;
  }
  if (action === 'footer-setting' && id === 'reviews') {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await showReviewPage(db, chatId, 0);
    return;
  }
  if (action === 'review-page') {
    await showReviewPage(db, chatId, Number(id || 0));
    return;
  }
  if (action === 'review-delete') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف التقييم غير صالح.');
    const page = Number(field || 0);
    const review = await db.collection('customer_reviews').findOne({
      _id: new ObjectId(id)
    });
    if (!review) {
      await showReviewPage(db, chatId, page, 'التقييم غير موجود أو سبق حذفه.');
      return;
    }
    await sendTelegramMessage(chatId,
      'تأكيد حذف تقييم العميل؟\n\nالاسم: ' + String(review.name || 'بدون اسم').slice(0, 80) +
      '\nالتعليق: ' + String(review.comment || '—').slice(0, 900) +
      '\n\nسيُحذف من قاعدة البيانات ولن يظهر في الموقع.',
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '🗑 تأكيد الحذف', callback_data: 'review-confirm-delete:' + id + ':' + page }],
            [{ text: 'إلغاء والعودة للتقييمات', callback_data: 'review-page:' + page }],
            [{ text: '↩ رجوع إلى تعديلات أخرى', callback_data: 'footer-settings-menu' }]
          ]
        }
      }
    );
    return;
  }
  if (action === 'review-confirm-delete') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف التقييم غير صالح.');
    const page = Number(field || 0);
    const result = await db.collection('customer_reviews').deleteOne({
      _id: new ObjectId(id)
    });
    await showReviewPage(
      db,
      chatId,
      page,
      result.deletedCount ? '✅ تم حذف التقييم من قاعدة البيانات.' : 'التقييم غير موجود أو سبق حذفه.'
    );
    return;
  }
  if (action === 'footer-setting' && id === 'slider') {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await showSliderMenu(chatId);
    return;
  }
  if (action === 'footer-setting' && id === 'policies') {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await showFooterPages(chatId, 'policies');
    return;
  }
  if (action === 'footer-setting' && id === 'customer-service') {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await showFooterPages(chatId, 'customer-service');
    return;
  }
  if (action === 'footer-setting' && id === 'contact') {
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'contact',
      'contact_whatsapp',
      {},
      'الاتصال والدعم\n\nأرسل رقم الواتسا الجديد.'
    );
    return;
  }
  if (action === 'footer-page' && id && FOOTER_PAGE_DEFINITIONS[id]) {
    const definition = FOOTER_PAGE_DEFINITIONS[id];
    const saved = await db.collection<{ _id: string; content?: string; title?: string; group?: string; updatedAt?: Date; updatedByTelegramId?: number }>('store_pages').findOne({ _id: id });
    const current = typeof saved?.content === 'string' && saved.content.trim()
      ? saved.content
      : 'لم تتم إضافة نص لهذه الصفحة بعد.';
    const preview = current.length > 2000 ? current.slice(0, 2000) + '\n… (تم اختصار النص المعروض)' : current;
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'footer_content',
      'footer_edit_text',
      { footerKey: id },
      'تعديل صفحة: ' + definition.title + '\n\nالمحتوى الحالي:\n' + preview + '\n\nأرسل النص الجديد ».'
    );
    return;
  }
  if (action === 'main-menu') {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await sendMainMenu(db, chatId);
    return;
  }
  if (action === 'edit-products-section') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'القسم المحدد غير صالح.');
    const section = await db.collection<StoreCategory>('categories').findOne({
      _id: new ObjectId(id),
      deleted: { $ne: true }
    });
    if (!section) return void await sendTelegramMessage(chatId, 'القسم غير موجود أو تم حذفه.');

    const session: AdminSession = {
      telegramUserId: callback.from.id,
      chatId,
      workflow: 'edit_product_search',
      step: 'search_products',
      data: {
        categoryId: section._id.toHexString(),
        categoryName: section.name,
        searchQuery: '',
        searchMessageId: callback.message?.message_id,
        productPage: 0
      },
      updatedAt: new Date()
    };
    await saveSession(db, session);
    await showCategoryProductsForEdit(db, chatId, section._id.toHexString(), '', callback.message?.message_id);
    return;
  }
  if (action === 'edit-products-back') {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await listProductSectionsForEdit(db, chatId, callback.message?.message_id);
    return;
  }
  if (action === 'product-page') {
    if (!isObjectId(id || '') || !/^\d+$/.test(field || '')) {
      return void await sendTelegramMessage(chatId, 'تعذر تحديد صفحة المنتجات المطلوبة.');
    }
    const session = await db.collection<AdminSession>('telegram_sessions').findOne({
      telegramUserId: callback.from.id,
      workflow: 'edit_product_search',
      step: 'search_products',
      'data.categoryId': id
    });
    if (!session) {
      return void await sendTelegramMessage(chatId, 'انتهت جلسة عرض المنتجات. اختر القسم مرة أخرى.');
    }
    const page = Number(field);
    if (!Number.isSafeInteger(page) || page < 0) {
      return void await sendTelegramMessage(chatId, 'رقم الصفحة غير صحيح.');
    }
    session.data.productPage = page;
    session.data.searchMessageId = callback.message?.message_id;
    await saveSession(db, session);
    await showCategoryProductsForEdit(
      db, chatId, id, session.data.searchQuery || '', callback.message?.message_id, page
    );
    return;
  }
  if (action === 'product-search-start') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'القسم المحدد غير صالح.');
    const session = await db.collection<AdminSession>('telegram_sessions').findOne({
      telegramUserId: callback.from.id,
      workflow: 'edit_product_search',
      step: 'search_products'
    });
    if (!session || session.data.categoryId !== id) {
      await sendTelegramMessage(chatId, 'افتح «تعديل المنتج» واختر القسم مرة أخرى.');
      return;
    }
    session.data.searchMessageId = callback.message?.message_id;
    await saveSession(db, session);

    // Clear any custom Telegram reply keyboard left over from the admin menu or an older search flow.
    await sendTelegramMessage(
      chatId,
      'تم إخفاء أزرار البوت. اكتب اسم المنتج من كيبورد جهازك العادي؛ا.',
      { reply_markup: { remove_keyboard: true } }
    );
    await sendTelegramMessage(
      chatId,
      'اكتب اسم المنتج أو جزءًا من اسمه للبحث داخل قسم «' + (session.data.categoryName || '') + '» فقط.',
      {
        reply_markup: {
          force_reply: true,
          input_field_placeholder: 'اسم المنتج...'
        }
      }
    );
    return;
  }
  if (action === 'product-search-clear') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'القسم المحدد غير صالح.');
    const session = await db.collection<AdminSession>('telegram_sessions').findOne({
      telegramUserId: callback.from.id,
      workflow: 'edit_product_search',
      step: 'search_products'
    });
    if (!session || session.data.categoryId !== id) {
      await sendTelegramMessage(chatId, 'انتهت جلسة عرض المنتجات. اختر القسم مرة أخرى.');
      return;
    }
    session.data.searchQuery = '';
    session.data.productPage = 0;
    await saveSession(db, session);
    await showCategoryProductsForEdit(db, chatId, id, '', callback.message?.message_id, 0);
    return;
  }
  if (action === 'import-product-cancel') {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await sendMainMenu(db, chatId, 'تم إلغاء استيراد المنتج، ولم يتم حفظ أي بيانات.');
    return;
  }
  if (action === 'import-catalog-start' || action === 'import-catalog-next') {
    if (action === 'import-catalog-start') {
      const session = await db.collection<AdminSession>('telegram_sessions').findOne({
        telegramUserId: callback.from.id,
        workflow: 'import_catalog',
        step: 'import_catalog_confirm'
      });
      if (!session || !Array.isArray(session.data.productUrls) || !session.data.productUrls.length) {
        await sendTelegramMessage(chatId, 'انتهت جلسة اكتشاف الكتالوج. ابدأ الفحص مرة أخرى.');
        return;
      }
      await startCatalogImportJob(db, session.data.productUrls, {}, 'telegram:' + callback.from.id);
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    }

    const result = await processNextCatalogImportBatch(db, 3);
    if (result.busy) {
      await sendTelegramMessage(chatId, 'هناك دفعة استيراد قيد التنفيذ من لوحة أخرى. انتظر قليلًا ثم اضغط استكمال.');
      return;
    }
    const job = result.job;
    if (!job) {
      await sendTelegramMessage(chatId, 'لا توجد عملية استيراد محفوظة. ابدأ اكتشاف الكتالوج من جديد.');
      return;
    }

    const done = job.status === 'completed' || job.status === 'stopped' || job.status === 'failed';
    const report = [
      done ? '✅ انتهت عملية استيراد الكتالوج.' : 'تمت معالجة دفعة من الكتالوج.',
      'تم فحص: ' + job.cursor + ' من ' + job.urls.length,
      'تم استيراده: ' + job.imported,
      'مكرر وتم تخطيه: ' + job.skipped,
      'فشل: ' + job.failed,
      '',
      ...(result.outcomes || []).map((item) =>
        (item.state === 'imported' ? '✅ ' : item.state === 'skipped' ? '↪️ ' : '❌ ')
        + item.name.slice(0, 110)
        + (item.state === 'failed' ? ' — ' + (item.error || '').slice(0, 180) : '')
      )
    ];
    if (done) {
      if (job.errors?.length) report.push('', 'آخر الأخطاء:', ...job.errors.slice(-5).map((item) => '• ' + item.slice(0, 220)));
      await sendMainMenu(db, chatId, report.join('\n'));
      return;
    }
    await sendTelegramMessage(chatId, report.join('\n') + '\n\nيمكنك استكمال الدفعة التالية من البوت أو لوحة الويب:', {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'استكمال استيراد الكتالوج', callback_data: 'import-catalog-next' }],
          [{ text: 'إيقاف الاستيراد', callback_data: 'import-catalog-stop' }]
        ]
      }
    });
    return;
  }
  if (action === 'import-catalog-stop') {
    await stopCatalogImportJob(db);
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await sendMainMenu(db, chatId, 'تم إيقاف الاستيراد من قاعدة البيانات المشتركة. المنتجات التي تم حفظها بالفعل ما زالت موجودة.');
    return;
  }
  if (action === 'import-product-confirm') {
    const session = await db.collection<AdminSession>('telegram_sessions').findOne({
      telegramUserId: callback.from.id,
      workflow: 'import_product',
      step: 'import_product_preview'
    });
    if (!session) {
      await sendTelegramMessage(chatId, 'انتهت معاينة الاستيراد. ابدأ العملية من القائمة مرة أخرى.');
      return;
    }

    const data = session.data;
    if (!data.sourceProductUrl || !data.name || !Number.isFinite(data.price) || !data.price || !data.details) {
      await sendTelegramMessage(chatId, 'بيانات المنتج المستورد غير مكتملة. لم يتم حفظ المنتج.');
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
      return;
    }

    const existing = await db.collection<StoredProduct>('products').findOne({
      sourceProductUrl: data.sourceProductUrl,
      deleted: { $ne: true }
    });
    if (existing) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
      await sendMainMenu(db, chatId, 'هذا الرابط مستورد بالفعل ضمن المنتج «' + existing.name + '». لم يتم إنشاء نسخة مكررة.');
      return;
    }

    const now = new Date();
    const categoryName = (data.sourceCategory || 'منتجات مستوردة').trim().slice(0, 120) || 'منتجات مستوردة';
    let section = await db.collection<StoreCategory>('categories').findOne({
      name: categoryName,
      deleted: { $ne: true }
    });
    if (!section) {
      const categoryId = new ObjectId();
      const description = 'قسم أُنشئ تلقائيًا عند استيراد منتج من ' + (data.sourceStore || 'مصدر خارجي');
      await db.collection<StoreCategory>('categories').insertOne({
        _id: categoryId,
        name: categoryName,
        description,
        createdAt: now,
        updatedAt: now,
        deleted: false
      });
      section = {
        _id: categoryId,
        name: categoryName,
        description,
        createdAt: now,
        updatedAt: now,
        deleted: false
      } as StoreCategory;
    }

    const storedImages: string[] = [];
    for (const imageUrl of (data.images || []).slice(0, 10)) {
      try {
        // Copy public source images into the bot's Telegram media storage so
        // imported products do not depend on the source host remaining online.
        const uploaded = await telegramApi<{ message_id: number; photo?: TelegramPhoto[] }>('sendPhoto', {
          chat_id: chatId,
          photo: imageUrl
        });
        const bestPhoto = uploaded.photo?.[uploaded.photo.length - 1];
        if (bestPhoto?.file_id) {
          storedImages.push(bestPhoto.file_id);
          await telegramApi('deleteMessage', {
            chat_id: chatId,
            message_id: uploaded.message_id
          }).catch((error) => {
            console.error('Imported image cleanup failed:', error instanceof Error ? error.message : 'Unknown error');
          });
          continue;
        }
      } catch (error) {
        console.warn('Could not copy imported image to Telegram; retaining source URL:', error instanceof Error ? error.message : 'Unknown error');
      }
      // Keep a working proxy URL as a fallback for images Telegram cannot copy.
      storedImages.push(imageUrl);
    }

    const productId = new ObjectId();
    await db.collection<StoredProduct>('products').insertOne({
      _id: productId,
      categoryId: section._id.toHexString(),
      category: section.name,
      name: data.name.slice(0, 120),
      price: data.price,
      ...(data.oldPrice && data.oldPrice > data.price ? { oldPrice: data.oldPrice } : {}),
      shortDescription: (data.shortDescription || data.details).slice(0, 300),
      details: data.details.slice(0, 3000),
      specifications: (data.specifications || []).slice(0, 40),
      colors: (data.colors || []).slice(0, 30),
      storageOptions: (data.storageOptions || []).slice(0, 30),
      ...(data.storagePrices && Object.keys(data.storagePrices).length ? { storagePrices: data.storagePrices } : {}),
      images: storedImages,
      sourceImageUrls: (data.images || []).slice(0, 10),
      sourceStore: data.sourceStore || 'al-brag-ksa.store',
      sourceProductUrl: data.sourceProductUrl,
      sourceBrand: data.sourceBrand,
      sourceSku: data.sourceSku,
      sourceBarcode: data.sourceBarcode,
      sourceImportedAt: now,
      createdByTelegramId: callback.from.id,
      createdAt: now,
      updatedAt: now
    });

    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await sendMainMenu(
      db,
      chatId,
      '✅ تم استيراد المنتج وحفظ نسخة منه في قاعدة بيانات المتجر.\n\n'
      + 'المنتج: ' + data.name + '\n'
      + 'القسم: ' + section.name + '\n'
      + 'السعر: ' + data.price.toLocaleString('en-US') + ' ر.س\n'
      + 'الصور: ' + (data.images || []).length + '\n'
      + 'يمكنك الآن فتح «تعديل المنتج» للتحكم في بياناته وصوره وخياراته.'
    );
    return;
  }
  if (action === 'product-section') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'القسم المحدد غير صالح.');
    const section = await db.collection<StoreCategory>('categories').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
    if (!section) return void await sendTelegramMessage(chatId, 'لم يتم العثور على القسم.');
    await startFlow(db, callback.from.id, chatId, 'add_product', 'product_name', {
      categoryId: section._id.toHexString(), categoryName: section.name, images: []
    }, 'القسم: ' + section.name + '\n\nاكتب اسم المنتج.');
    return;
  }
  if (action === 'rename-section') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'القسم المحدد غير صالح.');
    const section = await db.collection<StoreCategory>('categories').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
    if (!section) return void await sendTelegramMessage(chatId, 'لم يتم العثور على القسم.');
    await startFlow(db, callback.from.id, chatId, 'rename_section', 'rename_section', {
      categoryId: section._id.toHexString(), categoryName: section.name
    }, 'القسم الحالي: ' + section.name + '\n\nاكتب الاسم الجديد فقط.');
    return;
  }
  if (action === 'move-section') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف القسم غير صالح.');
    const section = await db.collection<StoreCategory>('categories').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
    if (!section) return void await sendTelegramMessage(chatId, 'القسم غير موجود أو سبق حذفه.');
    const sections = sortStoreCategoriesBySourceOrder(await db.collection<StoreCategory>('categories').find({ deleted: { $ne: true } }).toArray());
    await startFlow(db, callback.from.id, chatId, 'move_section', 'move_section_position', {
      categoryId: section._id.toHexString(), categoryName: section.name
    }, 'تغيير ترتيب القسم: ' + section.name + '\n\nالرقم الحالي: ' + (sections.findIndex((item) => item._id.equals(section._id)) + 1) + '\nعدد الأقسام: ' + sections.length + '\n\nاكتب الرقم الجديد من 1 إلى ' + sections.length + '. مثال: إذا كان القسم رقم 19 واكتب 4، سينتقل إلى المركز الرابع وتتحرك الأقسام الأخرى تلقائيًا.');
    return;
  }
  if (action === 'delete-section') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف القسم غير صالح.');
    const section = await db.collection<StoreCategory>('categories').findOne({
      _id: new ObjectId(id),
      deleted: { $ne: true }
    });
    if (!section) return void await sendTelegramMessage(chatId, 'القسم غير موجود أو سبق حذفه.');
    const linkedProducts = await db.collection<StoredProduct>('products').countDocuments({
      $or: [{ categoryId: id }, { category: section.name }],
      deleted: { $ne: true }
    });
    await sendTelegramMessage(
      chatId,
      'هل تؤكد حذف القسم «' + section.name + '»؟ سيتم إخفاء ' + linkedProducts +
        ' منتج تابع له من المتجر.',
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: 'تأكيد حذف القسم', callback_data: 'confirm-delete-section:' + id }],
            [{ text: 'إلغاء والعودة للأقسام', callback_data: 'section-list' }],
            [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
          ]
        }
      }
    );
    return;
  }
  if (action === 'confirm-delete-section') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف القسم غير صالح.');
    const section = await db.collection<StoreCategory>('categories').findOne({
      _id: new ObjectId(id),
      deleted: { $ne: true }
    });
    if (!section) return void await sendTelegramMessage(chatId, 'القسم غير موجود أو سبق حذفه.');
    const now = new Date();
    const hiddenProducts = await db.collection<StoredProduct>('products').updateMany(
      {
        $or: [{ categoryId: id }, { category: section.name }],
        deleted: { $ne: true }
      },
      { $set: { deleted: true, updatedAt: now } }
    );
    await db.collection<StoreCategory>('categories').updateOne(
      { _id: section._id, deleted: { $ne: true } },
      { $set: { deleted: true, updatedAt: now } }
    );
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await sendMainMenu(
      db,
      chatId,
      '🗑 تم حذف القسم «' + section.name + '» وإخفاء ' + hiddenProducts.modifiedCount + ' منتج تابع له من المتجر.'
    );
    return;
  }
  if (action === 'section-list') {
    await listSectionsForEdit(db, chatId);
    return;
  }
  if (action === 'back-to-category-products') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'القسم المحدد غير صالح.');
    const session = await db.collection<AdminSession>('telegram_sessions').findOne({
      telegramUserId: callback.from.id,
      workflow: 'edit_product_search',
      'data.categoryId': id
    });
    await showCategoryProductsForEdit(
      db,
      chatId,
      id,
      session?.data.searchQuery || '',
      callback.message?.message_id,
      session?.data.productPage || 0
    );
    return;
  }
  if (action === 'edit-product') {
    await showProductEditMenu(db, chatId, id || '');
    return;
  }
  if (action === 'product-mask-editor') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
    const product = await db.collection<StoredProduct>('products').findOne({
      _id: new ObjectId(id),
      deleted: { $ne: true }
    });
    if (!product) return void await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');
    if (!isPhoneCaseProduct(product.name, product.category, product.details)) {
      return void await sendTelegramMessage(chatId, 'تحديد اللون.');
    }
    if (!product.images?.[0]) {
      return void await sendTelegramMessage(chatId, 'لا توجد صورة . أضف صورة الغلاف أولًا.');
    }
    if (!product.colors?.length) {
      return void await sendTelegramMessage(chatId, 'أضف ألوان المنتج أولًا صورة الغلاف.');
    }

    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const editorSessions = db.collection<{
      _id: string;
      productId: string;
      telegramUserId: number;
      createdAt: Date;
      expiresAt: Date;
    }>('case_mask_editor_sessions');
    await editorSessions.insertOne({
      _id: tokenHash,
      productId: id,
      telegramUserId: callback.from.id,
      createdAt: new Date(),
      expiresAt
    });

    const telegramSettings = await getTelegramRuntimeSettings(db);
    const webhookUrl = telegramSettings.webhookUrl;
    let baseUrl = '';
    if (webhookUrl) {
      try { baseUrl = new URL(webhookUrl).origin; } catch { baseUrl = ''; }
    }
    if (!baseUrl) {
      const configuredBaseUrl = process.env.NEXT_PUBLIC_SITE_URL
        || process.env.VERCEL_PROJECT_PRODUCTION_URL
        || process.env.VERCEL_URL;
      baseUrl = configuredBaseUrl
        ? (configuredBaseUrl.startsWith('http') ? configuredBaseUrl : 'https://' + configuredBaseUrl)
        : '';
    }
    if (!baseUrl) {
      await editorSessions.deleteOne({ _id: tokenHash });
      return void await sendTelegramMessage(chatId, 'تعذر إنشاء رابط الأداة. تأكد من إعداد رابط الموقع في Vercel ثم حاول مرة أخرى.');
    }

    const editorUrl = new URL('/admin/case-mask', baseUrl);
    editorUrl.searchParams.set('product', id);
    editorUrl.searchParams.set('token', token);
    await sendTelegramMessage(chatId,
      'هناك خطأ.',
      { reply_markup: { inline_keyboard: [[{ text: 'فتح أداة تحديد الكفر', url: editorUrl.toString() }]] } }
    );
    return;
  }
  if (action === 'product-field') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
    const product = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id), deleted: { $ne: true } });
    if (!product) return void await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');
    const fieldToStep: Record<string, FlowStep> = {
      name: 'edit_product_name', colors: 'edit_product_colors', storage: 'edit_product_storage',
      price: 'edit_product_price', oldPrice: 'edit_product_old_price', details: 'edit_product_details', specifications: 'edit_product_specifications', images: 'edit_product_images'
    };
    if (field === 'storage') {
      await showProductStorageMenu(db, chatId, id);
      return;
    }
    if (field === 'category') {
      await ensureDefaultCategories(db);
      const sections = await db.collection<StoreCategory>('categories').find({ deleted: { $ne: true } }).sort({ name: 1 }).limit(80).toArray();
      await sendTelegramMessage(chatId, 'اختر القسم الجديد للمنتج:', {
        reply_markup: {
          inline_keyboard: [
            ...sections.map((section) => [{
              text: section.name.slice(0, 50),
              callback_data: 'move-product:' + id + ':' + section._id.toHexString()
            }]),
            [{ text: '↩ رجوع إلى المنتج', callback_data: 'edit-product:' + id }],
            [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
          ]
        }
      });
      return;
    }
    const step = fieldToStep[field || ''];
    if (!step) return void await sendTelegramMessage(chatId, 'الخانة غير معروفة.');
    if (step === 'edit_product_colors') {
      await startFlow(
        db, callback.from.id, chatId, 'edit_product', step,
        { productId: id, colors: product.colors || [] },
        productColorPrompt(product.colors || []),
        productColorKeyboard(product.colors || [])
      );
      return;
    }
    if (step === 'edit_product_images') {
      await startFlow(db, callback.from.id, chatId, 'edit_product', step, { productId: id, images: [] },
        'أرسل الصور الجديدة للمنتج. ثم اضغط «حفظ المنتج».',
        { keyboard: [[{ text: SAVE_PRODUCT_TEXT }], [{ text: MAIN_MENU_TEXT }]], resize_keyboard: true, one_time_keyboard: false });
      return;
    }
    const prompts: Record<string, string> = {
      name: 'الاسم الحالي: ' + product.name + '\n\nأرسل الاسم الجديد.',
      colors: 'الألوان الحالية: ' + (product.colors || []).join('، ') + '\n\nأرسل الألوان الجديدة مفصولة بفاصلة، أو «تخطي» لمسحها.',
      storage: 'مساحات التخزين الحالية: ' + (product.storageOptions || []).map((storage) => storage + (product.storagePrices?.[storage] ? '=' + product.storagePrices[storage] : '')).join('، ') + '\n\nأرسل المساحات الجديدة بالأسماء التي تريدها، ويمكنك إضافة أي عدد مثل: 500GB، 1 تيرا، 2 تيرا. لتحديد سعر خاص لكل مساحة اكتب الاسم ثم = ثم السعر، مثل: 500GB=5799، 1 تيرا=6799، 2 تيرا=9299. الاسم بدون سعر يستخدم السعر الأساسي. اكتب «تخطي» لمسح الخيارات.',
      price: 'السعر الحالي: ' + product.price + ' ر.س\n\nأرسل السعر الجديد بالريال.',
      details: 'التفاصيل الحالية:\n' + product.details + '\n\nأرسل التفاصيل الجديدة.',

      specifications: 'المواصفات الحالية:\n' + ((product.specifications || []).map((item, index) => (index + 1) + '. ' + item).join('\n') || 'لا توجد مواصفات مسجلة.') + '\n\nأرسل المواصفات الجديدة، كل مواصفة في سطر أو افصل بينها بفاصلة. اكتب «تخطي» لمسح المواصفات.',
      oldPrice: 'السعر السابق الحالي: ' + (product.oldPrice || 'غير موجود') + ' ر.س\n\nأرسل سعرًا أعلى من السعر الأساسي، أو اكتب «تخطي» لإزالة السعر السابق.'
    };
    await startFlow(db, callback.from.id, chatId, 'edit_product', step, { productId: id }, prompts[field || 'name'] || 'أرسل القيمة الجديدة.');
    return;
  }
  if (action === 'move-product') {
    if (!isObjectId(id || '') || !isObjectId(field || '')) {
      await sendTelegramMessage(chatId, 'معرّف المنتج أو القسم غير صالح.');
      return;
    }
    const [product, section] = await Promise.all([
      db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id) }),
      db.collection<StoreCategory>('categories').findOne({ _id: new ObjectId(field), deleted: { $ne: true } })
    ]);
    if (!product || !section) {
      await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج أو القسم.');
      return;
    }
    await db.collection<StoredProduct>('products').updateOne(
      { _id: product._id },
      { $set: { categoryId: section._id.toHexString(), category: section.name, updatedAt: new Date() } }
    );
    await showProductEditMenu(db, chatId, id);
    return;
  }
  if (action === 'delete-product') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
    const product = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id) });
    if (!product) return void await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');
    await sendTelegramMessage(chatId, 'هل تؤكد حذف المنتج «' + product.name + '»؟ لا يمكن التراجع عن الحذف.', {
      reply_markup: { inline_keyboard: [
        [{ text: 'تأكيد حذف المنتج', callback_data: 'confirm-delete-product:' + id }],
        [{ text: 'إلغاء والعودة للمنتج', callback_data: 'edit-product:' + id }],
        [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
      ] }
    });
    return;
  }
  if (action === 'confirm-delete-product') {
    if (!isObjectId(id || '')) return void await sendTelegramMessage(chatId, 'معرّف المنتج غير صالح.');
    const existing = await db.collection<StoredProduct>('products').findOne({ _id: new ObjectId(id) });
    let removed = false;
    if (existing?.seedId) {
      const result = await db.collection('products').updateOne({ _id: existing._id }, { $set: { deleted: true, updatedAt: new Date() } });
      removed = result.matchedCount > 0;
    } else {
      const result = await db.collection('products').deleteOne({ _id: new ObjectId(id) });
      removed = result.deletedCount > 0;
    }
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await sendMainMenu(db, chatId, removed ? '🗑 تم حذف المنتج من المتجر.' : 'المنتج غير موجود أو سبق حذفه.');
    return;
  }
  if (action === 'send-order-documents' && id && isObjectId(id)) {
    const orderCollection = db.collection<StoreOrder & {
      customerInvoiceSentAt?: Date;
      customerInvoiceNotificationId?: string;
      customerInvoiceSendingAt?: Date;
    }>('orders');
    const order = await orderCollection.findOne({ _id: new ObjectId(id), source: 'website' });
    if (!order) {
      await sendTelegramMessage(chatId, 'لم يتم العثور على الطلب.');
      return;
    }
    if (!order.customerNotificationKey) {
      await sendTelegramMessage(chatId, 'لا يوجد مفتاح إشعارات مرتبط بهذا الطلب.');
      return;
    }
    if (order.customerInvoiceSentAt) {
      await sendTelegramMessage(chatId, 'تم إرسال مستندات هذا الطلب للعميل بالفعل.');
      await listOrderDetails(db, chatId, id);
      return;
    }

    const documents = await getCustomerInvoiceDocuments(db, order);
    if (documents.length !== 2) {
      await sendTelegramMessage(chatId, 'تعذر تجهيز رابطَي مستندات الطلب. تأكد من إعداد رابط الموقع ووجود رموز المستندات.');
      return;
    }

    const claim = await orderCollection.updateOne(
      {
        _id: order._id,
        customerInvoiceSentAt: { $exists: false },
        customerInvoiceSendingAt: { $exists: false }
      },
      { $set: { customerInvoiceSendingAt: new Date() } }
    );
    if (!claim.modifiedCount) {
      const latest = await orderCollection.findOne({ _id: order._id });
      await sendTelegramMessage(chatId, latest?.customerInvoiceSentAt
        ? 'تم إرسال مستندات هذا الطلب للعميل بالفعل.'
        : 'يتم تجهيز إشعار مستندات هذا الطلب حاليًا. حاول مرة أخرى بعد لحظات.');
      await listOrderDetails(db, chatId, id);
      return;
    }

    let notificationId = '';
    try {
      const notification = await db.collection('customer_notifications').insertOne({
        customerNotificationKey: order.customerNotificationKey,
        orderId: order._id.toHexString(),
        orderNumber: order.orderNumber || '#' + order._id.toString().slice(-6),
        status: 'completed',
        statusLabel: order.installment ? 'تم اعتماد طلب التقسيط وإرسال مستنداته' : 'تم اعتماد الطلب وإرسال مستنداته',
        documents,
        createdAt: new Date(),
        readAt: null
      });
      notificationId = notification.insertedId.toHexString();

      await orderCollection.updateOne(
        { _id: order._id, customerInvoiceSendingAt: { $exists: true } },
        {
          $set: {
            customerInvoiceSentAt: new Date(),
            customerInvoiceNotificationId: notificationId,
            updatedAt: new Date()
          },
          $unset: { customerInvoiceSendingAt: '' }
        }
      );
    } catch (error) {
      await orderCollection.updateOne(
        { _id: order._id },
        { $unset: { customerInvoiceSendingAt: '' } }
      ).catch(() => undefined);
      throw error;
    }

    await sendTelegramMessage(
      chatId,
      '✅ تم إرسال مستندَي الطلب إلى جرس إشعارات العميل (' +
        (order.installment ? 'فاتورة الأقساط وعقد التقسيط' : 'فاتورة البيع وسند القبض') +
        '). أصبح الطلب معتمدًا من الإدارة.'
    );
    await listOrderDetails(db, chatId, id);
    return;
  }

  if (action === 'order-notice' && id && field && isObjectId(id)) {
    const order = await db.collection<StoreOrder>('orders').findOne({
      _id: new ObjectId(id),
      source: 'website'
    });
    if (!order) {
      await sendTelegramMessage(chatId, 'لم يتم العثور على الطلب.');
      return;
    }
    if (!order.customerNotificationKey) {
      await sendTelegramMessage(chatId, 'لا يوجد مفتاح إشعارات مرتبط بهذا الطلب.');
      return;
    }

    const noticeMap: Record<string, { status: string; statusLabel: string }> = {
      otp: { status: 'otp_requested', statusLabel: 'طلب رمز OTP جديد' },
      balance: { status: 'insufficient_balance', statusLabel: 'لا يوجد رصيد كافٍ' },
      card: { status: 'card_details_incorrect', statusLabel: 'بيانات البطاقة خاطئة' }
    };
    const notice = noticeMap[field];
    if (!notice) {
      await sendTelegramMessage(chatId, 'نوع الإشعار غير معروف.');
      return;
    }

    await db.collection('customer_notifications').insertOne({
      customerNotificationKey: order.customerNotificationKey,
      orderId: order._id.toHexString(),
      orderNumber: order.orderNumber || '#' + order._id.toString().slice(-6),
      status: notice.status,
      statusLabel: notice.statusLabel,
      createdAt: new Date(),
      readAt: null
    });
    await sendTelegramMessage(chatId, '✅ تم إرسال إشعار «' + notice.statusLabel + '» للعميل في جرس إشعارات المتصفح. لم تتغير حالة الطلب.');
    return;
  }

  if (action === 'orders-menu') {
    await showCustomerOrdersMenu(db, chatId);
    return;
  }
  if (action === 'edit-order') {
    await listOrderDetails(db, chatId, id || '');
    return;
  }
  if (action === 'skip-cancel-reason' && id && isObjectId(id)) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: callback.from.id });
    await updateOrderStatus(db, chatId, callback.from.id, id, 'cancelled', '');
    return;
  }
  if (action === 'status' && field === 'preparing') {
    await sendTelegramMessage(chatId, 'حالة «قيد التجهيز» لم تعد متاحة. اختر حالة أخرى من تفاصيل الطلب.');
    return;
  }
  if (action === 'status' && id && field === 'cancelled' && isObjectId(id)) {
    const order = await db.collection<StoreOrder>('orders').findOne({ _id: new ObjectId(id) });
    if (!order) return void await sendTelegramMessage(chatId, 'لم يتم العثور على الطلب.');
    await startFlow(
      db,
      callback.from.id,
      chatId,
      'cancel_order',
      'cancel_reason',
      { orderId: id },
      'إلغاء الطلب ' + (order.orderNumber || id) + '\n\nاكتب سبب الإلغاء (اختياري)، . أو اضغط «إلغاء بدون تعليق».',
      {
        inline_keyboard: [
          [{ text: 'إلغاء بدون تعليق', callback_data: 'skip-cancel-reason:' + id }],
          [{ text: '↩ رجوع إلى القائمة الرئيسية', callback_data: 'main-menu' }]
        ]
      }
    );
    return;
  }
  if (action === 'status' && id && field && field in ORDER_STATUS_LABELS && field !== 'preparing' && isObjectId(id)) {
    await updateOrderStatus(db, chatId, callback.from.id, id, field as OrderStatus, '', callback.message);
    return;
  }
  await sendTelegramMessage(chatId, 'الأمر غير معروف. ارجع إلى القائمة الرئيسية.');
}

async function handleFlowMessage(db: Db, session: AdminSession, message: TelegramMessage) {
  const chatId = message.chat.id;
  const value = message.text?.trim() || '';

  if (session.workflow === 'import_product' && session.step === 'import_product_url') {
    if (!value) {
      await sendTelegramMessage(chatId, 'أرسل رابط المنتج من al-brag-ksa.store.');
      return;
    }

    try {
      const imported = await importAlBragProduct(value);
      const existing = await db.collection<StoredProduct>('products').findOne({
        sourceProductUrl: imported.sourceProductUrl,
        deleted: { $ne: true }
      });
      if (existing) {
        await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
        await sendMainMenu(db, chatId, 'هذا المنتج موجود بالفعل في المتجر باسم «' + existing.name + '». لم يتم إنشاء نسخة مكررة.');
        return;
      }

      session.data = {
        ...session.data,
        name: imported.name,
        price: imported.price,
        oldPrice: imported.oldPrice,
        shortDescription: imported.shortDescription,
        details: imported.details,
        specifications: imported.specifications,
        images: imported.images,
        colors: imported.colors,
        storageOptions: imported.storageOptions,
        storagePrices: imported.storagePrices,
        sourceProductUrl: imported.sourceProductUrl,
        sourceStore: imported.sourceStore,
        sourceCategory: imported.sourceCategory,
        sourceBrand: imported.sourceBrand,
        sourceSku: imported.sourceSku,
        sourceBarcode: imported.sourceBarcode
      };
      session.step = 'import_product_preview';
      await saveSession(db, session);

      const preview = [
        '🔎 معاينة المنتج قبل الاستيراد',
        '',
        'الاسم: ' + imported.name,
        'السعر: ' + imported.price.toLocaleString('en-US') + ' ر.س',
        'القسم من المصدر: ' + imported.sourceCategory,
        'الماركة: ' + (imported.sourceBrand || 'غير محددة'),
        'الألوان: ' + (imported.colors.join('، ') || 'غير مستخرجة'),
        'السعات: ' + (imported.storageOptions.join('، ') || 'غير مستخرجة'),
        'الصور: ' + imported.images.length,
        '',
        'الوصف: ' + imported.shortDescription.slice(0, 450),
        '',
        'اختر تأكيد الاستيراد لحفظ نسخة في قاعدة بياناتنا. لن يتم تعديل المنتج في الموقع الأصلي.'
      ].join('\n');

      await sendTelegramMessage(chatId, preview, {
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ تأكيد الاستيراد', callback_data: 'import-product-confirm' }],
            [{ text: 'إلغاء', callback_data: 'import-product-cancel' }]
          ]
        }
      });
    } catch (error) {
      const messageText = error instanceof Error ? error.message : 'تعذر قراءة صفحة المنتج.';
      await sendTelegramMessage(chatId, '❌ تعذر استيراد المنتج.\n' + messageText + '\n\nراجع الرابط وأرسله مرة أخرى، أو اكتب /cancel للإلغاء.');
    }
    return;
  }

  if (session.workflow === 'store_logo' && session.step === 'store_logo_image') {
    const photo = message.photo?.[message.photo.length - 1];
    if (!photo) {
      await sendTelegramMessage(chatId, 'أرسل صورة الشعار الجديدة');
      return;
    }

    await db.collection<{ _id: string; logoFileId?: string; logoBackgroundMode?: 'with' | 'without'; updatedAt?: Date; updatedByTelegramId?: number }>('store_settings').updateOne(
      { _id: 'branding' },
      {
        $set: {
          logoFileId: photo.file_id,
          logoBackgroundMode: session.data.logoBackgroundMode === 'without' ? 'without' : 'with',
          updatedAt: new Date(),
          updatedByTelegramId: session.telegramUserId
        }
      },
      { upsert: true }
    );
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تم استبدال الشعار الحالي. سيظهر الشعار الجديد في رأس الموقع بعد تحديث الصفحة.');
    return;
  }

  if (session.workflow === 'edit_product_search' && session.step === 'search_products') {
    if (!session.data.categoryId || !value) {
      await sendTelegramMessage(chatId, 'اكتب اسم المنتج أو جزءًا من اسمه للبحث.');
      return;
    }
    session.data.searchQuery = value.slice(0, 80);
    session.data.productPage = 0;
    await saveSession(db, session);
    await showCategoryProductsForEdit(
      db,
      chatId,
      session.data.categoryId,
      session.data.searchQuery,
      session.data.searchMessageId,
      0
    );
    return;
  }

  if (
    session.workflow === 'edit_product'
    && (
      session.step === 'edit_product_storage_add'
      || session.step === 'edit_product_storage_select_edit'
      || session.step === 'edit_product_storage_edit_value'
      || session.step === 'edit_product_storage_select_delete'
    )
  ) {
    const productId = session.data.productId || '';
    if (!isObjectId(productId)) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendTelegramMessage(chatId, 'تعذر تحديد المنتج.');
      return;
    }
    if (!value) {
      await sendTelegramMessage(chatId, 'اكتب قيمة مساحة التخزين.');
      return;
    }

    const product = await db.collection<StoredProduct>('products').findOne({
      _id: new ObjectId(productId),
      deleted: { $ne: true }
    });
    if (!product) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendTelegramMessage(chatId, 'لم يتم العثور على المنتج.');
      return;
    }

    const options = Array.isArray(product.storageOptions) ? [...product.storageOptions] : [];

    if (session.step === 'edit_product_storage_add') {
      const newStorage = value.replace(/\s+/g, ' ').trim();
      if (newStorage.length < 1 || newStorage.length > 80) {
        await sendTelegramMessage(chatId, 'اسم مساحة التخزين يجب أن يكون من حرف إلى 80 حرفًا.');
        return;
      }
      if (options.length >= 30) {
        await sendTelegramMessage(chatId, 'وصلت إلى الحد الأقصى، وهو 30 مساحة تخزين.');
        return;
      }
      if (options.some((storage) => normalizeStorageLabel(storage) === normalizeStorageLabel(newStorage))) {
        await sendTelegramMessage(chatId, 'مساحة التخزين موجودة بالفعل.');
        return;
      }
      await db.collection<StoredProduct>('products').updateOne(
        { _id: product._id, deleted: { $ne: true } },
        { $set: { storageOptions: [...options, newStorage], updatedAt: new Date() } }
      );
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await showProductStorageMenu(db, chatId, productId);
      return;
    }

    if (
      session.step === 'edit_product_storage_select_edit'
      || session.step === 'edit_product_storage_select_delete'
    ) {
      const target = findStorageOption(options, value);
      if (!target) {
        await sendTelegramMessage(
          chatId,
          'المساحة غير محددة. اكتب الرقم فقط إذا كان فريدًا، أو اكتب الاسم كاملًا:\n' + options.join('، ')
        );
        return;
      }

      if (session.step === 'edit_product_storage_select_edit') {
        session.data.storageTarget = target;
        session.step = 'edit_product_storage_edit_value';
        await saveSession(db, session);
        await sendTelegramMessage(
          chatId,
          'اكتب المساحة الجديدة بدل «' + target + '». يمكنك كتابة الرقم فقط وسأحتفظ بنفس الوحدة.'
        );
        return;
      }

      if (options.length <= 1) {
        await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
        await showProductStorageMenu(db, chatId, productId);
        return;
      }
      const nextOptions = options.filter((storage) => storage !== target);
      const nextPrices = { ...(product.storagePrices || {}) };
      delete nextPrices[target];
      await db.collection<StoredProduct>('products').updateOne(
        { _id: product._id, deleted: { $ne: true } },
        { $set: { storageOptions: nextOptions, storagePrices: nextPrices, updatedAt: new Date() } }
      );
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await showProductStorageMenu(db, chatId, productId);
      return;
    }

    if (session.step === 'edit_product_storage_edit_value') {
      const target = session.data.storageTarget || '';
      if (!target || !options.includes(target)) {
        await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
        await showProductStorageMenu(db, chatId, productId);
        return;
      }
      const newStorage = renamedStorageLabel(target, value);
      if (newStorage.length < 1 || newStorage.length > 80) {
        await sendTelegramMessage(chatId, 'اسم مساحة التخزين يجب أن يكون من حرف إلى 80 حرفًا.');
        return;
      }
      if (options.some((storage) =>
        storage !== target && normalizeStorageLabel(storage) === normalizeStorageLabel(newStorage)
      )) {
        await sendTelegramMessage(chatId, 'مساحة التخزين الجديدة موجودة بالفعل.');
        return;
      }

      const nextOptions = options.map((storage) => storage === target ? newStorage : storage);
      const nextPrices = { ...(product.storagePrices || {}) };
      const previousPrice = nextPrices[target];
      delete nextPrices[target];
      if (typeof previousPrice === 'number' && Number.isFinite(previousPrice) && previousPrice > 0) {
        nextPrices[newStorage] = previousPrice;
      }
      await db.collection<StoredProduct>('products').updateOne(
        { _id: product._id, deleted: { $ne: true } },
        { $set: { storageOptions: nextOptions, storagePrices: nextPrices, updatedAt: new Date() } }
      );
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await showProductStorageMenu(db, chatId, productId);
      return;
    }
  }

  if (session.workflow === 'slider' && session.step === 'slider_image') {
    if (!message.photo?.length) {
      await sendTelegramMessage(chatId, 'أرسل الصورة كصورة في تيليجرام، وليس كرابط نصي. اكتب /cancel للإلغاء.');
      return;
    }
    const bannerCount = await db.collection<StoreBannerRecord>('store_banners').countDocuments({ createdBySystem: { $ne: true } });
    if (bannerCount >= 12) {
      await sendTelegramMessage(chatId, 'السلايدر ممتلئ بـ12 صورة. احذف صورة   ← حذف صورة» ثم أضف صورة جديدة.');
      return;
    }
    const photo = message.photo[message.photo.length - 1];
    let savedImage: Awaited<ReturnType<typeof downloadSliderImage>>;
    try {
      savedImage = await downloadSliderImage(photo.file_id);
    } catch (error) {
      console.error('Slider image upload failed:', error instanceof Error ? error.message : 'Unknown error');
      await sendTelegramMessage(chatId, 'تعذر تحميل صورة السلايدر من تيليجرام. أعد إرسال الصورة مرة أخرى، أو أرسل صورة أصغر من 8 ميجابايت.');
      return;
    }

    await db.collection<StoreBannerRecord>('store_banners').insertOne({
      _id: new ObjectId(),
      fileId: photo.file_id,
      ...savedImage,
      createdAt: new Date(),
      createdByTelegramId: session.telegramUserId
    });
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تمت إضافة صورة السلايدر وحفظها في المتجر.');
    return;
  }

  if (session.workflow === 'footer_settings' && session.step === 'brand_project_name') {
    const projectName = value.trim();
    if (!projectName || projectName.length > 60) {
      await sendTelegramMessage(chatId, 'اسم المشروع غير صالح. أرسل اسمًا من حرف واحد إلى 60 حرفًا.');
      return;
    }
    await db.collection<{ _id: string; projectName?: string; updatedAt?: Date; updatedByTelegramId?: number }>('store_settings').updateOne(
      { _id: 'brand' },
      { $set: { projectName, updatedAt: new Date(), updatedByTelegramId: session.telegramUserId } },
      { upsert: true }
    );
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تم حفظ اسم المشروع الجديد: ' + projectName + '\nسيظهر الاسم الجديد في واجهة المتجر.');
    return;
  }

  if (session.workflow === 'footer_settings' && session.step === 'footer_icon_image') {
    const slot = session.data.footerIconSlot;
    if (slot !== 'one' && slot !== 'two') {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId, 'انتهت جلسة تعديل الأيقونة. ابدأ من «تعديلات أخرى».');
      return;
    }
    const imageField = slot === 'one' ? 'iconOneImageUrl' : 'iconTwoImageUrl';
    const dataField = slot === 'one' ? 'iconOneImageDataBase64' : 'iconTwoImageDataBase64';
    const contentTypeField = slot === 'one' ? 'iconOneContentType' : 'iconTwoContentType';
    const sizeField = slot === 'one' ? 'iconOneImageSize' : 'iconTwoImageSize';
    const linkField = slot === 'one' ? 'iconOneLinkUrl' : 'iconTwoLinkUrl';
    if (value === 'مسح' || value === 'حذف') {
      await db.collection<{ _id: string; updatedAt?: Date; updatedByTelegramId?: number }>('store_settings').updateOne(
        { _id: 'footer' },
        {
          $unset: { [imageField]: '', [dataField]: '', [contentTypeField]: '', [sizeField]: '', [linkField]: '' },
          $set: { updatedAt: new Date(), updatedByTelegramId: session.telegramUserId }
        }
      );
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId, '✅ تم حذف الأيقونة من الفوتر.');
      return;
    }

    let imageUrl = '';
    let imageDataBase64 = '';
    let contentType = '';
    let imageSize = 0;
    if (message.photo?.length) {
      const photo = message.photo[message.photo.length - 1];
      try {
        const savedImage = await downloadSliderImage(photo.file_id);
        if (savedImage.imageSize > 1024 * 1024) {
          await sendTelegramMessage(chatId, 'حجم أيقونة الفوتر يجب ألا يتجاوز 1 ميجابايت حتى لا تتضخم إعدادات المتجر. أرسل صورة أصغر.');
          return;
        }
        imageDataBase64 = savedImage.imageDataBase64;
        contentType = savedImage.contentType;
        imageSize = savedImage.imageSize;
      } catch (error) {
        console.error('Footer icon image download failed:', error instanceof Error ? error.message : 'Unknown error');
        await sendTelegramMessage(chatId, 'تعذر حفظ صورة الأيقونة. أرسل صورة أصغر من 8 ميجابايت أو أرسل رابط صورة يبدأ بـ https://.');
        return;
      }
    } else {
      let parsedUrl: URL | null = null;
      try { parsedUrl = new URL(value.trim()); } catch { /* Invalid URL is handled below. */ }
      if (!parsedUrl || parsedUrl.protocol !== 'https:' || value.trim().length > 1500) {
        await sendTelegramMessage(chatId, 'أرسل صورة الأيقونة كصورة في تيليجرام أو رابط صورة يبدأ بـ https://. أو أرسل «مسح».');
        return;
      }
      imageUrl = parsedUrl.toString();
    }

    session.step = 'footer_icon_link';
    session.data = {
      ...session.data,
      footerIconImageUrl: imageUrl,
      footerIconImageDataBase64: imageDataBase64,
      footerIconContentType: contentType,
      footerIconImageSize: imageSize
    };
    await saveSession(db, session);
    await sendTelegramMessage(chatId, 'تم استلام صورة الأيقونة. أرسل الآن رابط الصفحة أو الموقع الذي يفتح عند الضغط عليها (يجب أن يبدأ بـ https://).');
    return;
  }

  if (session.workflow === 'footer_settings' && session.step === 'footer_icon_link') {
    const slot = session.data.footerIconSlot;
    const imageUrl = session.data.footerIconImageUrl || '';
    const imageDataBase64 = session.data.footerIconImageDataBase64 || '';
    if ((slot !== 'one' && slot !== 'two') || (!imageUrl && !imageDataBase64)) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId, 'تعذر إكمال إعداد الأيقونة. ابدأ مرة أخرى من «تعديلات أخرى».');
      return;
    }
    let linkUrl: URL | null = null;
    try { linkUrl = new URL(value.trim()); } catch { /* Invalid URL is handled below. */ }
    if (!linkUrl || linkUrl.protocol !== 'https:' || value.trim().length > 1500) {
      await sendTelegramMessage(chatId, 'رابط الوجهة غير صالح. أرسل رابطًا يبدأ بـ https://.');
      return;
    }
    const imageField = slot === 'one' ? 'iconOneImageUrl' : 'iconTwoImageUrl';
    const dataField = slot === 'one' ? 'iconOneImageDataBase64' : 'iconTwoImageDataBase64';
    const contentTypeField = slot === 'one' ? 'iconOneContentType' : 'iconTwoContentType';
    const sizeField = slot === 'one' ? 'iconOneImageSize' : 'iconTwoImageSize';
    const linkField = slot === 'one' ? 'iconOneLinkUrl' : 'iconTwoLinkUrl';
    const setFields: Record<string, unknown> = {
      [linkField]: linkUrl.toString(),
      updatedAt: new Date(),
      updatedByTelegramId: session.telegramUserId
    };
    const unsetFields: Record<string, ''> = {};
    if (imageDataBase64) {
      setFields[dataField] = imageDataBase64;
      setFields[contentTypeField] = session.data.footerIconContentType || 'image/jpeg';
      setFields[sizeField] = session.data.footerIconImageSize || 0;
      unsetFields[imageField] = '';
    } else {
      setFields[imageField] = imageUrl;
      unsetFields[dataField] = '';
      unsetFields[contentTypeField] = '';
      unsetFields[sizeField] = '';
    }
    await db.collection<{ _id: string; updatedAt?: Date; updatedByTelegramId?: number }>('store_settings').updateOne(
      { _id: 'footer' },
      { $set: setFields, $unset: unsetFields },
      { upsert: true }
    );
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تم حفظ الأيقونة ورابطها، وستظهر بجوار الباركود في الفوتر.');
    return;
  }

  if (session.workflow === 'footer_settings' && session.step === 'footer_vat_number') {
    if (value === 'مسح' || value === 'حذف') {
      const result = await db.collection<{ _id: string; vatNumber?: string; updatedAt?: Date; updatedByTelegramId?: number }>('store_settings').updateOne(
        { _id: 'footer' },
        { $set: { vatNumber: '', vatNumberRemoved: true, updatedAt: new Date(), updatedByTelegramId: session.telegramUserId } }
      );
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId, result.modifiedCount ? '✅ تم حذف الرقم الضريبي .' : 'لا يوجد رقم ضريبي محفوظ لحذفه.');
      return;
    }
    const vatNumber = value
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[\s-]/g, '');
    if (!/^\d{5,30}$/.test(vatNumber)) {
      await sendTelegramMessage(chatId, 'الرقم غير صالح. أرسل من 5 إلى 30 رقمًا فقط، ويمكن فصل الأرقام بمسافات أو شرطات.');
      return;
    }
    await db.collection<{ _id: string; vatNumber?: string; updatedAt?: Date; updatedByTelegramId?: number }>('store_settings').updateOne(
      { _id: 'footer' },
      { $set: { vatNumber, vatNumberRemoved: false, updatedAt: new Date(), updatedByTelegramId: session.telegramUserId } },
      { upsert: true }
    );
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تم حفظ الرقم الضريبي وسيظهر أسفل اسم المتجر في الفوتر.');
    return;
  }

  if (session.workflow === 'footer_content' && session.step === 'footer_edit_text') {
    const footerKey = session.data.footerKey || '';
    if (!FOOTER_PAGE_DEFINITIONS[footerKey]) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId, 'تعذر تحديد صفحة الفوتر.');
      return;
    }
    if (!value) {
      await sendTelegramMessage(chatId, 'أرسل نص الصفحة، أو اكتب /cancel للإلغاء.');
      return;
    }
    if (value.length > 3500) {
      await sendTelegramMessage(chatId, 'النص طويل جدًا. الحد الأقصى 3500 حرف حتى يظهر بشكل صحيح. اختصر النص وأرسله مرة أخرى.');
      return;
    }
    session.data.content = value;
    session.step = 'footer_confirm_save';
    await saveSession(db, session);
    const preview = value.length > 2200 ? value.slice(0, 2200) + '\n… (معاينة مختصرة للنص)' : value;
    await sendTelegramMessage(chatId, 'معاينة صفحة «' + FOOTER_PAGE_DEFINITIONS[footerKey].title + '» قبل الحفظ:\n\n' + preview + '\n\nاضغط «حفظ النص» لنشره في نافذة الصفحة بالفوتر.', {
      reply_markup: {
        keyboard: [[{ text: SAVE_FOOTER_TEXT }], [{ text: REWRITE_FOOTER_TEXT }], [{ text: MAIN_MENU_TEXT }]],
        resize_keyboard: true,
        one_time_keyboard: false
      }
    });
    return;
  }

  if (session.workflow === 'footer_content' && session.step === 'footer_confirm_save') {
    if (value === REWRITE_FOOTER_TEXT) {
      session.step = 'footer_edit_text';
      delete session.data.content;
      await saveSession(db, session);
      await sendTelegramMessage(chatId, 'أرسل النص الجديد بالكامل لصفحة «' + (FOOTER_PAGE_DEFINITIONS[session.data.footerKey || '']?.title || '') + '».');
      return;
    }
    if (value !== SAVE_FOOTER_TEXT) {
      await sendTelegramMessage(chatId, 'اضغط «حفظ النص» لنشر المحتوى، أو «إعادة الكتابة» لتعديله.');
      return;
    }
    const footerKey = session.data.footerKey || '';
    const definition = FOOTER_PAGE_DEFINITIONS[footerKey];
    const content = session.data.content || '';
    if (!definition || !content.trim()) {
      await sendTelegramMessage(chatId, 'النص أو الصفحة غير صالح. اختر الصفحة من جديد.');
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId);
      return;
    }
    await db.collection<{ _id: string; title?: string; group?: string; content?: string; updatedAt?: Date; updatedByTelegramId?: number }>('store_pages').updateOne(
      { _id: footerKey },
      { $set: { title: definition.title, group: definition.group, content, updatedAt: new Date(), updatedByTelegramId: session.telegramUserId } },
      { upsert: true }
    );
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تم حفظ صفحة «' + definition.title + '» وتحديث محتواها في فوتر المتجر.');
    return;
  }

  if (session.step === 'edit_product_color_image') {
    const productId = session.data.productId || '';
    const color = session.data.colorImageColor || '';
    if (!isObjectId(productId) || !color) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId);
      return;
    }

    if (!message.photo?.length) {
      await sendTelegramMessage(chatId, 'أرسل صورة اللون «' + color + '» مباشرة.');
      return;
    }

    const photo = message.photo[message.photo.length - 1];
    const product = await db.collection<StoredProduct>('products').findOne({
      _id: new ObjectId(productId),
      deleted: { $ne: true },
      colors: color
    });
    if (!product) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await showProductColorImagesMenu(db, chatId, productId);
      return;
    }

    const colorImages = { ...(product.colorImages || {}), [color]: photo.file_id };
    await db.collection<StoredProduct>('products').updateOne(
      { _id: product._id, deleted: { $ne: true } },
      {
        $set: {
          colorImages,
          ...(!product.images?.length ? { images: [photo.file_id] } : {}),
          updatedAt: new Date()
        }
      }
    );
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await showProductColorImagesMenu(db, chatId, productId, '✅ تم حفظ صورة اللون «' + color + '». اختر اللون التالي لإرسال صورته.');
    return;
  }

  if (session.step === 'product_images' || session.step === 'edit_product_images') {
    await handleImageStep(db, session, message);
    return;
  }
  if (session.workflow === 'edit_product') {
    if (!value) return void await sendTelegramMessage(chatId, 'أرسل القيمة المطلوبة نصًا.');
    await saveEditedField(db, session, value, chatId);
    return;
  }
  if (session.workflow === 'contact' && session.step === 'contact_whatsapp') {
    const phone = normalizeWhatsAppNumber(value);
    if (!phone) return void await sendTelegramMessage(chatId, 'رقم واتساب غير صالح. أرسله مع مفتاح الدولة، أو اكتب رقمًا سعوديًا مثل 05XXXXXXXX.');
    await db.collection<{ _id: string; whatsappNumber?: string; updatedAt?: Date; updatedByTelegramId?: number }>('store_settings').updateOne(
      { _id: 'contact' },
      { $set: { whatsappNumber: phone, whatsappNumberRemoved: false, updatedAt: new Date(), updatedByTelegramId: session.telegramUserId } },
      { upsert: true }
    );
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تم حفظ رقم واتساب الدعم. رابط التواصل: https://wa.me/' + phone);
    return;
  }
  if (session.workflow === 'cancel_order' && session.step === 'cancel_reason') {
    const orderId = session.data.orderId || '';
    if (!isObjectId(orderId)) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId, 'تعذر تحديد الطلب المراد إلغاؤه.');
      return;
    }
    if (value.length > 500) {
      await sendTelegramMessage(chatId, 'سبب الإلغاء طويل جدًا. اكتب تعليقًا لا يتجاوز 500 حرف، أو اضغط «إلغاء بدون تعليق».');
      return;
    }
    const reason = value === 'بدون تعليق' ? '' : value;
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await updateOrderStatus(db, chatId, session.telegramUserId, orderId, 'cancelled', reason);
    return;
  }

  if (!value) return void await sendTelegramMessage(chatId, 'أرسل النص المطلوب أو /cancel للإلغاء.');

  if (session.workflow === 'add_section' && session.step === 'section_name') {
    try {
      const restored = await saveCategory(db, value);
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      await sendMainMenu(db, chatId, restored
        ? '✅ تمت استعادة القسم «' + value + '». يمكنك إضافة منتجات جديدة إليه.'
        : '✅ تم حفظ القسم «' + value + '» بالاسم فقط. سيظهر ضمن أقسام المنتجات.');
    } catch (error) {
      await sendTelegramMessage(chatId, error instanceof Error ? error.message : 'تعذر حفظ القسم.');
    }
    return;
  }
  if (session.workflow === 'move_section' && session.step === 'move_section_position') {
    const categoryId = session.data.categoryId || '';
    if (!isObjectId(categoryId)) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      return void await sendMainMenu(db, chatId, 'تعذر تحديد القسم المطلوب تحريكه.');
    }
    const normalizedPosition = value.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
    const position = Number(normalizedPosition);
    const sections = sortStoreCategoriesBySourceOrder(await db.collection<StoreCategory>('categories')
      .find({ deleted: { $ne: true } }).toArray());
    if (!Number.isInteger(position) || position < 1 || position > sections.length) {
      return void await sendTelegramMessage(chatId, 'رقم غير صالح. اكتب رقمًا من 1 إلى ' + sections.length + '.');
    }
    const currentIndex = sections.findIndex((section) => section._id.toHexString() === categoryId);
    if (currentIndex < 0) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
      return void await sendMainMenu(db, chatId, 'القسم لم يعد موجودًا ضمن الأقسام النشطة.');
    }
    const [movedSection] = sections.splice(currentIndex, 1);
    sections.splice(position - 1, 0, movedSection);
    const now = new Date();
    await db.collection<StoreCategory>('categories').bulkWrite(sections.map((section, index) => ({
      updateOne: {
        filter: { _id: section._id },
        update: { $set: { displayOrder: index + 1, updatedAt: now } }
      }
    })));
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تم تحريك القسم «' + movedSection.name + '» إلى الترتيب رقم ' + position + '.\nتم تحديث ترتيب العرض فقط، دون تغيير معرّفات الأقسام أو المنتجات التابعة لها.');
    return;
  }

  if (session.workflow === 'rename_section' && session.step === 'rename_section') {
    const categoryId = session.data.categoryId || '';
    if (!isObjectId(categoryId)) return void await sendTelegramMessage(chatId, 'تعذر تحديد القسم. ارجع إلى القائمة وحاول مجددًا.');
    const normalized = value.replace(/\s+/g, ' ');
    if (normalized.length < 2 || normalized.length > 80) return void await sendTelegramMessage(chatId, 'الاسم يجب أن يكون من حرفين إلى 80 حرفًا.');
    const otherSections = await db.collection<StoreCategory>('categories').find({ _id: { $ne: new ObjectId(categoryId) } }).toArray();
    if (otherSections.some((section) => section.name.trim().toLocaleLowerCase('ar') === normalized.toLocaleLowerCase('ar'))) {
      return void await sendTelegramMessage(chatId, 'يوجد قسم آخر بهذا الاسم. اكتب اسمًا مختلفًا.');
    }
    const result = await db.collection<StoreCategory>('categories').findOneAndUpdate(
      { _id: new ObjectId(categoryId), deleted: { $ne: true } }, { $set: { name: normalized, updatedAt: new Date() } }, { returnDocument: 'after' }
    );
    if (!result) return void await sendTelegramMessage(chatId, 'لم يتم العثور على القسم.');
    await db.collection('products').updateMany({ categoryId, deleted: { $ne: true } }, { $set: { category: normalized, updatedAt: new Date() } });
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: session.telegramUserId });
    await sendMainMenu(db, chatId, '✅ تم تعديل اسم القسم إلى «' + normalized + '».');
    return;
  }

  if (session.workflow === 'add_product') {
    if (session.step === 'product_name') {
      if (value.length < 2 || value.length > 120) return void await sendTelegramMessage(chatId, 'اسم المنتج يجب أن يكون من حرفين إلى 120 حرفًا.');
      session.data.name = value; session.data.colors = []; session.step = 'product_colors'; await saveSession(db, session);
      await sendTelegramMessage(chatId, productColorPrompt([]), { reply_markup: productColorKeyboard([]) });
      return;
    }
    if (session.step === 'product_colors') {
      session.data.colors = value === 'تخطي' ? [] : parseList(value);
      session.data.storageOptions = [];
      session.data.storagePrices = {};
      delete session.data.storagePriceIndex;
      session.step = 'product_storage';
      await saveSession(db, session);
      await sendTelegramMessage(chatId, 'أرسل مساحة التخزين، مثال: 1 تيرا');
      return;
    }
    if (session.step === 'product_storage') {
      if (value === 'تخطي') {
        session.data.storageOptions = [];
        session.data.storagePrices = {};
        session.step = 'product_price';
        await saveSession(db, session);
        await sendTelegramMessage(chatId, 'أدخل السعر الأساسي للمنتج بالريال.');
        return;
      }
      const storageName = value.trim();
      const options = Array.isArray(session.data.storageOptions) ? session.data.storageOptions : [];
      if (!storageName || storageName.length > 80) {
        return void await sendTelegramMessage(chatId, 'اسم مساحة التخزين غير صحيح. أرسل اسمًا من حرف إلى 80 حرفًا.');
      }
      if (options.length >= 30) {
        return void await sendTelegramMessage(chatId, 'وصلت إلى الحد الأقصى، وهو 30 مساحة تخزين. اضغط «إدخال الأسعار» للمتابعة.');
      }
      if (options.some((item) => item.toLocaleLowerCase() === storageName.toLocaleLowerCase())) {
        return void await sendTelegramMessage(chatId, 'مساحة التخزين موجودة بالفعل. أرسل مساحة مختلفة.');
      }
      session.data.storageOptions = [...options, storageName];
      session.data.storagePrices = {};
      await saveSession(db, session);
      await sendTelegramMessage(
        chatId,
        'تمت إضافة مساحة التخزين: ' + storageName + '\n\nهل تريد إضافة مساحة أخرى أم الانتقال لإدخال الأسعار؟',
        {
          reply_markup: {
            inline_keyboard: [[
              { text: '➕ إضافة مساحة أخرى', callback_data: 'product-storage-more' },
              { text: '💰 إدخال الأسعار', callback_data: 'product-storage-prices' }
            ]]
          }
        }
      );
      return;
    }
    if (session.step === 'product_storage_price') {
      const options = Array.isArray(session.data.storageOptions) ? session.data.storageOptions : [];
      const index = Number(session.data.storagePriceIndex ?? 0);
      const storageName = options[index];
      if (!storageName) {
        return void await sendTelegramMessage(chatId, 'تعذر تحديد مساحة التخزين. أعد بدء خطوة المساحات.');
      }
      const price = normalizeAmount(value);
      if (!Number.isFinite(price) || price <= 0 || price > 100000000) {
        return void await sendTelegramMessage(chatId, 'السعر غير صحيح. أدخل سعر مساحة التخزين «' + storageName + '» كرقم أكبر من صفر.');
      }
      session.data.storagePrices = { ...(session.data.storagePrices || {}), [storageName]: price };
      if (index + 1 < options.length) {
        session.data.storagePriceIndex = index + 1;
        await saveSession(db, session);
        await sendTelegramMessage(chatId, 'أدخل سعر مساحة التخزين «' + options[index + 1] + '» بالريال.');
        return;
      }
      session.data.price = session.data.storagePrices[options[0]];
      delete session.data.storagePriceIndex;
      session.step = 'product_details';
      await saveSession(db, session);
      await sendTelegramMessage(chatId, 'اكتب وصف وتفاصيل المنتج.');
      return;
    }
    if (session.step === 'product_price') {
      const price = normalizeAmount(value);
      if (!Number.isFinite(price) || price <= 0 || price > 100000000) return void await sendTelegramMessage(chatId, 'السعر غير صحيح. اكتب مبلغًا أكبر من صفر.');
      session.data.price = price; session.step = 'product_details'; await saveSession(db, session);
      await sendTelegramMessage(chatId, 'اكتب وصف وتفاصيل المنتج.');
      return;
    }
    if (session.step === 'product_details') {
      if (value.length < 2 || value.length > 3000) return void await sendTelegramMessage(chatId, 'التفاصيل يجب أن تكون من حرفين إلى 3000 حرف.');
      session.data.details = value;
      session.data.images = [];
      await saveSession(db, session);
      await saveProduct(db, session, chatId);
      return;
    }
  }
}

async function handleUpdate(db: Db, update: TelegramUpdate, configuredAdminIds: string[]) {
  const message = update.message;
  const from = message?.from;
  const chat = message?.chat;

  // Telegram messages may omit the sender; capture and validate it once before
  // using the sender ID throughout the private-chat linking flow.
  if (message && from && chat?.type === 'private' && chat.id === from.id) {
    const linkMatch = (message.text || '').trim().match(/^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{10,64})$/);
    if (linkMatch) {
      const payload = linkMatch[1];
      const tokenHash = createHash('sha256').update(payload).digest('hex');
      const now = new Date();
      const telegramSettings = db.collection<{
        _id: string;
        adminLinkTokenHash?: string;
        adminLinkExpiresAt?: Date;
        adminIds?: string[];
        adminLinkedAt?: Date;
      }>('store_settings');
      const linked = await telegramSettings.updateOne(
        { _id: 'telegram', adminLinkTokenHash: tokenHash, adminLinkExpiresAt: { $gt: now } },
        {
          $set: {
            adminIds: [String(from.id)],
            adminLinkedAt: now
          },
          $unset: { adminLinkTokenHash: '', adminLinkExpiresAt: '' }
        }
      );
      if (linked.modifiedCount === 1) {
        await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
        await sendMainMenu(db, chat.id, 'تم ربط حسابك كمشرف بنجاح بهذا البوت. ستصلك إشعارات الطلبات هنا.');
        return;
      }
      await sendTelegramMessage(chat.id, 'رابط الربط غير صالح أو انتهت صلاحيته. أنشئ رابطًا جديدًا من لوحة الإدارة.');
      return;
    }
    if (!isAuthorized(from.id, configuredAdminIds) && (message.text || '').trim() === '/start') {
      await sendTelegramMessage(chat.id, 'لربط حسابك كمشرف، افتح رابط الربط الذي أنشأته لوحة الإدارة.');
      return;
    }
  }

  if (update.callback_query) {
    if (!isAuthorized(update.callback_query.from.id, configuredAdminIds)) return;
    await handleCallback(db, update.callback_query);
    return;
  }

  const chatId = chat?.id;
  const value = message?.text?.trim() || '';
  if (!message || !from || !chatId || chat.type !== 'private' || chatId !== from.id || !isAuthorized(from.id, configuredAdminIds)) return;

  if (value === '/start' || value === '/menu' || value === MAIN_MENU_TEXT) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
    await sendMainMenu(db, chatId);
    return;
  }
  if (value === CANCEL_TEXT) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
    await sendMainMenu(db, chatId, 'تم إلغاء العملية الحالية.');
    return;
  }
  const normalizedText = value.replace(/^🔔\s*/, '').replace(/\s*\(\d+\+?\)$/, '');
  if (normalizedText === MENU_ORDERS) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
    await showCustomerOrdersMenu(db, chatId);
    return;
  }
  if (value === MENU_ADD_SECTION) {
    await startFlow(db, from.id, chatId, 'add_section', 'section_name', {}, 'إضافة قسم جديد\n\nأرسل الاسم فقط. اكتب /cancel للإلغاء.');
    return;
  }
  if (value === MENU_EDIT_SECTION) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
    await listSectionsForEdit(db, chatId);
    return;
  }
  if (value === MENU_ADD_PRODUCT) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
    await listSectionsForProduct(db, chatId);
    return;
  }
  if (value === MENU_EDIT_PRODUCT) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
    await listProductSectionsForEdit(db, chatId);
    return;
  }
  if (value === MENU_IMPORT_CATALOG) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
    const activeJob = await getCatalogImportJob(db);
    if (activeJob && ['ready', 'running'].includes(activeJob.status)) {
      await sendTelegramMessage(
        chatId,
        'توجد عملية استيراد مشتركة بدأها البوت أو لوحة الويب.\\n'
        + 'التقدم: ' + activeJob.cursor + ' من ' + activeJob.urls.length + '\\n'
        + 'تم استيراده: ' + activeJob.imported + ' | مكرر: ' + activeJob.skipped + ' | فشل: ' + activeJob.failed,
        { reply_markup: { inline_keyboard: [
          [{ text: 'استكمال الدفعة التالية', callback_data: 'import-catalog-next' }],
          [{ text: 'إيقاف الاستيراد', callback_data: 'import-catalog-stop' }]
        ] } }
      );
      return;
    }
    await sendTelegramMessage(chatId, 'أفحص الآن خرائط الموقع والروابط العامة لاكتشاف المنتجات. لن يتم حفظ أي منتج قبل ظهور نتيجة الاكتشاف.');
    try {
      const discovery = await discoverAlBragProductUrls();
      const urls = [...new Set(discovery.urls)].slice(0, 2000);
      if (!urls.length) {
        await sendTelegramMessage(
          chatId,
          'لم أجد روابط منتجات قابلة للاستيراد تلقائيًا.\\n'
          + 'خرائط الموقع التي فُحصت: ' + discovery.scannedSitemaps + '\\n'
          + 'الصفحات العامة التي فُحصت: ' + discovery.scannedPages + '\\n'
          + (discovery.warnings.slice(0, 5).join('\\n') || 'الموقع قد يحتاج إلى طريقة تصفح أخرى أو قائمة روابط المنتجات.')
        );
        return;
      }

      const session: AdminSession = {
        telegramUserId: from.id,
        chatId,
        workflow: 'import_catalog',
        step: 'import_catalog_confirm',
        data: {
          productUrls: urls,
          batchCursor: 0,
          batchImported: 0,
          batchSkipped: 0,
          batchFailed: 0,
          batchErrors: []
        },
        updatedAt: new Date()
      };
      await saveSession(db, session);
      await sendTelegramMessage(
        chatId,
        'تم اكتشاف روابط المنتجات.\\n\\n'
        + 'عدد الروابط الفريدة: ' + urls.length + '\\n'
        + 'خرائط الموقع التي فُحصت: ' + discovery.scannedSitemaps + '\\n'
        + 'الصفحات العامة التي فُحصت: ' + discovery.scannedPages + '\\n\\n'
        + 'سيتم الاستيراد على دفعات من 3 منتجات، مع تخطي أي منتج مستورد سابقًا. هل تبدأ؟',
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: '✅ ابدأ استيراد المنتجات', callback_data: 'import-catalog-start' }],
              [{ text: 'إلغاء', callback_data: 'import-catalog-stop' }]
            ]
          }
        }
      );
    } catch (error) {
      await sendTelegramMessage(chatId, 'تعذر اكتشاف كتالوج الموقع: ' + (error instanceof Error ? error.message : 'خطأ غير معروف'));
    }
    return;
  }
  if (value === MENU_IMPORT_PRODUCT) {
    await startFlow(
      db,
      from.id,
      chatId,
      'import_product',
      'import_product_url',
      {},
      'أرسل رابط المنتج من موقع البرق المضيء، مثال:\nhttps://www.al-brag-ksa.store/product2/1901\n\nسيعرض البوت معاينة قبل الحفظ. اكتب /cancel للإلغاء.'
    );
    return;
  }
  if (value === MENU_SLIDER) {
    await showSliderMenu(chatId);
    return;
  }
  if (value === MENU_POLICIES) {
    await showFooterPages(chatId, 'policies');
    return;
  }
  if (value === MENU_CUSTOMER_SERVICE) {
    await showFooterPages(chatId, 'customer-service');
    return;
  }
  if (value === MENU_FOOTER_SETTINGS) {
    await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
    await showFooterSettings(db, chatId);
    return;
  }
  if (value === MENU_CONTACT) {
    await startFlow(db, from.id, chatId, 'contact', 'contact_whatsapp', {}, 'الاتصال والدعم\n\nأرسل رقم واتساب مع مفتاح الدولة، مثال: . .');
    return;
  }

  const session = await db.collection<AdminSession>('telegram_sessions').findOne({ telegramUserId: from.id });
  if (session) {
    if (Date.now() - new Date(session.updatedAt).getTime() > 30 * 60 * 1000) {
      await db.collection('telegram_sessions').deleteOne({ telegramUserId: from.id });
      await sendMainMenu(db, chatId, 'انتهت المهلة. ابدأ العملية مرة أخرى من القائمة.');
      return;
    }
    await handleFlowMessage(db, session, message);
    return;
  }
  await sendMainMenu(db, chatId, 'استخدم أزرار القائمة لإدارة المتجر.');
}

export async function POST(request: NextRequest) {
  let db: Db;
  let telegramSettings;
  try {
    db = await getDb();
    telegramSettings = await getTelegramRuntimeSettings(db);
  } catch (error) {
    console.error('Telegram webhook settings unavailable:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ ok: false, error: 'Telegram settings are temporarily unavailable' }, { status: 503 });
  }

  const webhookSecret = telegramSettings.webhookSecret;
  if (!webhookSecret || !isSecretValid(request.headers.get('x-telegram-bot-api-secret-token'), webhookSecret)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized webhook request' }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = await request.json() as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid Telegram update' }, { status: 400 });
  }
  if (!Number.isSafeInteger(update.update_id)) {
    return NextResponse.json({ ok: false, error: 'Invalid Telegram update' }, { status: 400 });
  }

  // Complete the one-time admin-link flow inside the webhook request itself.
  // It must not depend on catalog initialization or deferred background work.
  const startLinkMatch = update.message?.text?.trim().match(/^\\/start(?:@\\w+)?\\s+([A-Za-z0-9_-]{1,64})$/);
  const startMessage = update.message;
  const startUser = startMessage?.from;
  if (
    startLinkMatch &&
    startMessage &&
    startUser &&
    startMessage.chat.type === 'private' &&
    startMessage.chat.id === startUser.id
  ) {
    const payloadHash = createHash('sha256').update(startLinkMatch[1]).digest('hex');
    const now = new Date();
    const settingsCollection = db.collection<{
      _id: string;
      adminIds?: string[];
      adminLinkTokenHash?: string;
      adminLinkExpiresAt?: Date;
      adminLinkedAt?: Date;
    }>('store_settings');
    const linked = await settingsCollection.updateOne(
      { _id: 'telegram', adminLinkTokenHash: payloadHash, adminLinkExpiresAt: { $gt: now } },
      {
        $set: { adminIds: [String(startUser.id)], adminLinkedAt: now },
        $unset: { adminLinkTokenHash: '', adminLinkExpiresAt: '' }
      }
    );

    const alreadyLinked = linked.modifiedCount !== 1
      && (await settingsCollection.findOne(
        { _id: 'telegram', adminIds: String(startUser.id) },
        { projection: { _id: 1 } }
      )) !== null;

    await telegramApi('sendMessage', {
      chat_id: startMessage.chat.id,
      text: linked.modifiedCount === 1
        ? 'تم ربط حسابك كمشرف بنجاح بهذا البوت. ستصلك إشعارات الطلبات هنا.'
        : alreadyLinked
          ? 'حسابك مرتبط بالفعل كمشرف بهذا البوت.'
          : 'رابط الربط غير صالح أو انتهت صلاحيته. أنشئ رابطًا جديدًا من لوحة الإدارة.'
    }, telegramSettings.botToken);

    return NextResponse.json({ ok: true, adminLinkProcessed: true });
  }

  // Acknowledge inline-button clicks immediately so Telegram does not keep
  // the button spinner open while database work is running.
  if (update.callback_query) {
    try {
      await telegramApi('answerCallbackQuery', {
        callback_query_id: update.callback_query.id,
        ...(!isAuthorized(update.callback_query.from.id, telegramSettings.adminIds)
          ? { text: 'غير مصرح لك بالإدارة.', show_alert: true }
          : {})
      });
    } catch (error) {
      console.warn('Telegram callback acknowledgement failed:', error instanceof Error ? error.message : 'Unknown error');
    }
  }

  // Keep Telegram's webhook request short. The saved update is processed after
  // the HTTP 200 response, while the Vercel Function remains alive.
  after(async () => {
    try {
      await ensureTelegramIndexesOnce(db);
      await ensureDefaultProducts(db);
      const updates = db.collection('telegram_updates');

      try {
        await updates.insertOne({ updateId: update.update_id, status: 'processing', receivedAt: new Date() });
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
          return;
        }
        throw error;
      }

      await handleUpdate(db, update, telegramSettings.adminIds);
      await updates.updateOne(
        { updateId: update.update_id },
        { $set: { status: 'processed', processedAt: new Date() } }
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error('Telegram background update failed:', message);
      await db.collection('telegram_updates').updateOne(
        { updateId: update.update_id },
        { $set: { status: 'failed', error: message.slice(0, 500), failedAt: new Date() } }
      ).catch((statusError) => {
        console.error('Could not save Telegram update failure:', statusError);
      });
      const senderId = update.callback_query?.from.id ?? update.message?.from?.id;
      if (senderId && isAuthorized(senderId, telegramSettings.adminIds)) {
        await sendTelegramMessage(senderId, 'تعذر إكمال العملية. حاول مرة أخرى.').catch((notifyError) => {
          console.error('Could not notify Telegram admin:', notifyError);
        });
      }
    }
  });

  return NextResponse.json({ ok: true, queued: true });
}
