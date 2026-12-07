import { ObjectId, type Db, type Document } from 'mongodb';
import type { Product, ProductColorMask } from '@/lib/products';

export type StoreCategory = Document & {
  _id: ObjectId;
  name: string;
  description?: string;
  icon?: string;
  seedName?: string;
  createdAt: Date;
  updatedAt: Date;
  deleted?: boolean;
  displayOrder?: number;
};

// Cache the cleanup within each configured database/runtime. This is only
// for the existing broken-image reference cleanup, not catalogue seeding.
const blockedCatalogImageCleanup = new Map<string, Promise<void>>();

function initializationKey(db: Db) {
  return (process.env.MONGODB_URI || '') + ':' + db.databaseName;
}

export type StoredProduct = Document & {
  _id: ObjectId;
  categoryId: string;
  seedId?: string;
  deleted?: boolean;
  imageUrl?: string;
  oldPrice?: number;
  badge?: string;
  shortDescription?: string;
  specifications?: string[];
  category: string;
  name: string;
  colors: string[];
  colorImages?: Record<string, string>;
  storageOptions: string[];
  storagePrices?: Record<string, number>;
  price: number;
  details: string;
  images: string[];
  sourceStore?: string;
  sourceProductUrl?: string;
  sourceImageUrls?: string[];
  sourceBrand?: string;
  sourceSku?: string;
  sourceBarcode?: string;
  sourceImportedAt?: Date;
  createdByTelegramId?: number;
  createdByAdminEmail?: string;
  colorMask?: ProductColorMask;
  createdAt: Date;
  updatedAt: Date;
};

// These compatibility functions intentionally perform no writes. BB must never
// seed or replace MongoDB catalogue records from a local source file.
export async function ensureDefaultCategories(_db: Db): Promise<void> {}
export async function ensureDefaultProducts(_db: Db): Promise<void> {}

// This list is used only to sort categories already returned by MongoDB.
// It is never used to create or display categories when the database is empty.
const SOURCE_CATEGORY_ORDER = [
  'سلسلة آيفون 18 برو ماكس',
  'سلسلة آيفون 18 برو',
  'سلسلة آيفون 18 ديو',
  'سلسلة آيفون 17 برو ماكس',
  'سلسلة آيفون 17 برو',
  'سلسلة آيفون 17',
  'سلسلة آيفون 17 Air',
  'سلسلة آيفون 16',
  'سلسلة آيفون 16 برو',
  'سلسلة آيفون 16 بلس',
  'سلسلة آيفون 15',
  'سلسلة آيفون 15 بلس',
  'سلسلة آيفون 14',
  'سلسلة آيفون 13',
  'سلسلة سامسونج ألترا',
  'العاب بلايستيشن 5',
  'العاب نينتندو سويتش',
  'سامسونج S26',
  'سامسونج S25',
  'سامسونج S24'
] as const;

export function sortStoreCategoriesBySourceOrder<T extends { name: string; createdAt?: Date | string; displayOrder?: number }>(items: T[]): T[] {
  const sourceOrder = new Map<string, number>(
    SOURCE_CATEGORY_ORDER.map((name, index) => [name, index] as const)
  );

  const timestamp = (value: Date | string | undefined) => {
    if (!value) return 0;
    const parsed = value instanceof Date ? value.getTime() : new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  };

  return [...items].sort((left, right) => {
    const leftManual = Number.isFinite(left.displayOrder) ? left.displayOrder : undefined;
    const rightManual = Number.isFinite(right.displayOrder) ? right.displayOrder : undefined;

    // Once an administrator assigns positions, those saved positions take
    // precedence over the legacy source ordering.
    if (leftManual !== undefined && rightManual !== undefined) {
      return leftManual - rightManual || left.name.localeCompare(right.name, 'ar');
    }
    if (leftManual !== undefined) return -1;
    if (rightManual !== undefined) return 1;

    const leftOrder = sourceOrder.get(left.name);
    const rightOrder = sourceOrder.get(right.name);

    if (leftOrder !== undefined && rightOrder !== undefined) return leftOrder - rightOrder;
    if (leftOrder !== undefined) return -1;
    if (rightOrder !== undefined) return 1;

    return timestamp(left.createdAt) - timestamp(right.createdAt)
      || left.name.localeCompare(right.name, 'ar');
  });
}

export async function listCategories(db: Db) {
  const categories = await db.collection<StoreCategory>('categories')
    .find({ deleted: { $ne: true } })
    .sort({ createdAt: 1, name: 1 })
    .toArray();
  return sortStoreCategoriesBySourceOrder(categories);
}

const REMOVED_CATALOG_IMAGE_NAME = 'GjaaIMG_fbc54b6d-bf6a-49e0-83c1-8c3551b1036c.png';
const BLOCKED_CATALOG_IMAGE_NAMES = new Set([
  'mtc3img_6a7a1945-3a12-4fac-82cc-e207d76bdee8.png',
  '1793472237161236.png',
  REMOVED_CATALOG_IMAGE_NAME
]);

function catalogImageFilename(value: string) {
  const path = value.trim().replace(/\\/g, '/').split(/[?#]/, 1)[0];
  const filename = path.slice(path.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(filename).toLowerCase();
  } catch {
    return filename.toLowerCase();
  }
}

/** Exclude known broken source images from absolute URLs and relative paths. */
export function isBlockedCatalogImage(value: unknown): boolean {
  return typeof value === 'string'
    && BLOCKED_CATALOG_IMAGE_NAMES.has(catalogImageFilename(value));
}

function isRemovedCatalogImage(value: unknown) {
  return typeof value === 'string'
    && catalogImageFilename(value) === REMOVED_CATALOG_IMAGE_NAME.toLowerCase();
}

/**
 * Permanently remove the requested source image from product records once per
 * database/runtime. This cleans the stored gallery, cover image, and variants,
 * rather than relying only on presentation-time filtering.
 */
async function removeRequestedCatalogImageReferences(db: Db) {
  const key = initializationKey(db);
  let pending = blockedCatalogImageCleanup.get(key);

  if (!pending) {
    pending = (async () => {
      const collection = db.collection<StoredProduct>('products');
      const products = await collection.find({}, {
        projection: { _id: 1, imageUrl: 1, images: 1, colorImages: 1 }
      }).toArray();

      for (const product of products) {
        const originalImages = Array.isArray(product.images) ? product.images : [];
        const filteredImages = originalImages.filter((image) => !isRemovedCatalogImage(image));
        const originalColorImages = Object.entries(product.colorImages || {});
        const filteredColorImages = Object.fromEntries(
          originalColorImages.filter(([, image]) => !isRemovedCatalogImage(image))
        );
        const removeGalleryImage = filteredImages.length !== originalImages.length;
        const removeCoverImage = isRemovedCatalogImage(product.imageUrl);
        const removeVariantImage = Object.keys(filteredColorImages).length !== originalColorImages.length;

        if (!removeGalleryImage && !removeCoverImage && !removeVariantImage) continue;

        const setFields: Partial<StoredProduct> = { updatedAt: new Date() };
        if (removeGalleryImage) setFields.images = filteredImages;
        if (removeVariantImage) setFields.colorImages = filteredColorImages;

        const update: {
          $set: Partial<StoredProduct>;
          $unset?: { imageUrl: '' };
        } = { $set: setFields };
        if (removeCoverImage) update.$unset = { imageUrl: '' };
        await collection.updateOne({ _id: product._id }, update);
      }
    })();
    blockedCatalogImageCleanup.set(key, pending);
  }

  try {
    await pending;
  } catch (error) {
    if (blockedCatalogImageCleanup.get(key) === pending) {
      blockedCatalogImageCleanup.delete(key);
    }
    throw error;
  }
}

function isHttpImageUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function getStoredProductStorage(
  product: Pick<StoredProduct, 'storageOptions' | 'storagePrices'>
) {
  // The imported product document already stores its exact available choices
  // and per-capacity prices. Never reduce them based on the capacity in its name.
  return {
    storageOptions: product.storageOptions || [],
    storagePrices: product.storagePrices || {}
  };
}

export function serializeStoredProduct(product: StoredProduct, options: { includeColorMask?: boolean } = {}): Product & {
  categoryId: string;
  colors: string[];
  storageOptions: string[];
  storagePrices: Record<string, number>;
  images: string[];
} {
  const id = product._id.toHexString();
  const colorImageVersion = product.updatedAt instanceof Date ? product.updatedAt.getTime()
    : product.createdAt instanceof Date ? product.createdAt.getTime() : 0;
  const images = Array.isArray(product.images) ? product.images : [];
  // Filter the known broken source images, but retain original indices for
  // Telegram file IDs because the image API reads from the stored array.
  const storedImageUrls = images.flatMap((image, index) => (
    isBlockedCatalogImage(image)
      ? []
      : [`/api/products/${id}/image?index=${index}&v=${colorImageVersion}`]
  ));
  const fallbackImage = isBlockedCatalogImage(product.imageUrl)
    ? ''
    : isHttpImageUrl(product.imageUrl)
      ? `/api/products/${id}/image?source=cover&v=${colorImageVersion}`
      : product.imageUrl || '';
  const displayImages = storedImageUrls.length ? storedImageUrls : fallbackImage ? [fallbackImage] : [];
  const storage = getStoredProductStorage(product);
  const colorImages = Object.fromEntries(
    Object.entries(product.colorImages || {})
      .filter(([, image]) => !isBlockedCatalogImage(image))
      .map(([color, image]) => [
        color,
        isHttpImageUrl(image)
          ? `/api/products/${id}/image?color=${encodeURIComponent(color)}&v=${colorImageVersion}`
          : `/api/products/${id}/image?color=${encodeURIComponent(color)}&v=${colorImageVersion}`
      ] as const)
  );
  // Match the product-details page's initial color selection so the homepage
  // card uses the same variant image that customers see when opening the item.
  const normalizeColor = (value: string) => value.trim().normalize('NFKC').replace(/\s+/g, ' ');
  const defaultColor = normalizeColor(product.colorMask?.sourceColor || product.colors?.[0] || '');
  const defaultColorImage = defaultColor
    ? colorImages[defaultColor] || Object.entries(colorImages).find(
        ([color]) => normalizeColor(color) === defaultColor
      )?.[1] || ''
    : '';
  return {
    id: product.seedId || id,
    name: product.name,
    category: product.category,
    categoryId: product.categoryId,
    price: product.price,
    image: defaultColorImage || displayImages[0] || '',
    images: displayImages,
    ...(product.oldPrice !== undefined ? { oldPrice: product.oldPrice } : {}),
    ...(product.badge ? { badge: product.badge } : {}),
    colors: product.colors || [],
    ...(Object.keys(colorImages).length ? { colorImages } : {}),
    // Qauraa imports represent each source product URL as one sellable SKU.
    // Do not inherit capacities merged from similarly named sibling products.
    storageOptions: storage.storageOptions,
    storagePrices: storage.storagePrices,
    shortDescription: product.shortDescription || product.details,
    description: product.details,
    specifications: product.specifications || [],
    ...(options.includeColorMask && product.colorMask ? { colorMask: product.colorMask } : {})
  };
}

function isStorageNameSegment(value: string) {
  return /^(?:\d+(?:\.\d+)?\s*(?:gb|tb|جيجا(?:بايت)?|تيرا(?:بايت)?)|(?:\d+\s*جيجا)|(?:\d+\s*تيرا))$/i.test(value.trim());
}

function getProductBaseName(name: string) {
  const parts = name.split(/[،,]/).map((part) => part.trim()).filter(Boolean);
  const withoutStorage = parts.filter((part) => !isStorageNameSegment(part));
  const base = withoutStorage.length && withoutStorage.length !== parts.length
    ? withoutStorage.join('، ')
    : name.replace(/\b\d+(?:\.\d+)?\s*(?:gb|tb)\b|\d+(?:\.\d+)?\s*(?:جيجا(?:بايت)?|تيرا(?:بايت)?)/gi, ' ');
  return base.normalize('NFKC').replace(/\s+/g, ' ').replace(/[،,]\s*[،,]/g, '، ').trim().replace(/^[،,]\s*|[،,]\s*$/g, '');
}

function getProductGroupKey(product: StoredProduct) {
  return String(product.categoryId || product.category || '') + '::' + getProductBaseName(product.name).toLocaleLowerCase('ar');
}

function storageSortValue(value: string) {
  const match = value.match(/(\d+(?:\.\d+)?)\s*(tb|gb|تيرا(?:بايت)?|جيجا(?:بايت)?)/i);
  if (!match) return Number.MAX_SAFE_INTEGER;
  const amount = Number(match[1]);
  return /tb|تيرا/i.test(match[2]) ? amount * 1024 : amount;
}

function serializeStoredProductGroup(products: StoredProduct[], options: { includeColorMask?: boolean } = {}): Product & {
  categoryId: string;
  colors: string[];
  storageOptions: string[];
  storagePrices: Record<string, number>;
  storageProductIds: Record<string, string>;
  images: string[];
} {
  const ordered = [...products].sort((left, right) =>
    (left.createdAt instanceof Date ? left.createdAt.getTime() : 0)
    - (right.createdAt instanceof Date ? right.createdAt.getTime() : 0)
    || left._id.toHexString().localeCompare(right._id.toHexString())
  );
  const primary = ordered[0];
  const serialized = ordered.map((product) => serializeStoredProduct(product, options));
  const storagePrices: Record<string, number> = {};
  const storageProductIds: Record<string, string> = {};
  const colors = new Set<string>();
  const storageOptions = new Set<string>();
  const colorImages: Record<string, string> = {};
  const images = new Set<string>();

  ordered.forEach((product, index) => {
    const optionsForProduct = [...new Set([
      ...(Array.isArray(product.storageOptions) ? product.storageOptions.filter(Boolean) : []),
      ...Object.keys(product.storagePrices || {})
    ])];
    for (const storage of optionsForProduct) {
      storageOptions.add(storage);
      const savedPrice = product.storagePrices?.[storage];
      storagePrices[storage] = typeof savedPrice === 'number' && Number.isFinite(savedPrice) && savedPrice > 0
        ? savedPrice
        : product.price;
      storageProductIds[storage] = product.seedId || product._id.toHexString();
    }
    (product.colors || []).filter(Boolean).forEach((color) => colors.add(color));
    Object.assign(colorImages, serialized[index].colorImages || {});
    (serialized[index].images || []).forEach((image) => images.add(image));
  });

  const sortedStorageOptions = [...storageOptions].sort((left, right) =>
    storageSortValue(left) - storageSortValue(right) || left.localeCompare(right, 'ar')
  );
  const firstStorage = sortedStorageOptions[0];
  const mergedColorImages = Object.keys(colorImages).length ? colorImages : undefined;
  const mergedImages = [...images];

  return {
    ...serialized[0],
    name: getProductBaseName(primary.name),
    price: firstStorage ? storagePrices[firstStorage] : primary.price,
    image: mergedColorImages?.[colors.values().next().value as string] || serialized[0].image,
    images: mergedImages.length ? mergedImages : serialized[0].images,
    colors: [...colors],
    ...(mergedColorImages ? { colorImages: mergedColorImages } : {}),
    storageOptions: sortedStorageOptions,
    storagePrices,
    storageProductIds
  };
}

export async function listCatalogProducts(db: Db): Promise<Product[]> {
  await ensureDefaultProducts(db);
  await removeRequestedCatalogImageReferences(db);
  // The homepage catalogue never needs the large AI color mask payload.
  const saved = await db.collection<StoredProduct>('products')
    .find({ deleted: { $ne: true } }, { projection: { colorMask: 0 } })
    .sort({ createdAt: -1 })
    .toArray();

  // Merge only records with the same category, model, and color. Each storage
  // choice keeps its original MongoDB product ID for cart, discount, and order validation.
  const groups = new Map<string, StoredProduct[]>();
  for (const product of saved) {
    const key = getProductGroupKey(product);
    const group = groups.get(key) || [];
    group.push(product);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => serializeStoredProductGroup(group));
}

export async function findStoredProduct(db: Db, id: string) {
  const collection = db.collection<StoredProduct>('products');
  return ObjectId.isValid(id)
    ? collection.findOne({ _id: new ObjectId(id), deleted: { $ne: true } })
    : collection.findOne({ seedId: id, deleted: { $ne: true } });
}

export async function findStoredProductGroup(db: Db, id: string, options: { includeColorMask?: boolean } = {}) {
  const stored = await findStoredProduct(db, id);
  if (!stored) return null;
  const siblings = await db.collection<StoredProduct>('products')
    .find({ categoryId: stored.categoryId, deleted: { $ne: true } }, { projection: options.includeColorMask ? {} : { colorMask: 0 } })
    .toArray();
  const key = getProductGroupKey(stored);
  const group = siblings.filter((product) => getProductGroupKey(product) === key);
  return serializeStoredProductGroup(group.length ? group : [stored], options);
}
