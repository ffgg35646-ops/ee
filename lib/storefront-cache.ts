import { unstable_cache } from 'next/cache';
import { getDb } from '@/lib/mongodb';
import {
  ensureDefaultProducts, listCatalogProducts, listCategories, sortStoreCategoriesBySourceOrder,
  type StoreCategory as DatabaseStoreCategory
} from '@/lib/catalog';
import type { Product } from '@/lib/products';
import type { StoreCategory } from '@/components/CartProvider';
import { listStoreBanners, type StoreBanner } from '@/lib/store-banners';
import { listCategoryBanners, type CategoryBanner } from '@/lib/category-banners';
import { getStoreBrandSettings } from '@/lib/store-brand-settings';
import { DEFAULT_STORE_THEME, normalizeStoreTheme } from '@/lib/store-theme';
import { normalizeCustomerContactFields } from '@/lib/customer-contact-fields';

export type StorefrontCatalogSnapshot = {
  products: Product[];
  categories: StoreCategory[];
  redCategoryBarIds: string[] | null;
  categorySource: 'database' | 'database-direct' | 'unavailable';
};
export type StorefrontBannersSnapshot = { storeBanners: StoreBanner[]; categoryBanners: CategoryBanner[] };
export type StorefrontAppearanceSnapshot = {
  projectName: string;
  logoText: string;
  theme: ReturnType<typeof normalizeStoreTheme>;
  logoVersion: string;
  logo: {
    logoMediaId?: string;
    logoFileId?: string;
    logoImageUrl?: string;
    logoBackgroundMode?: 'with' | 'without';
  };
};
type StorefrontSettingsSnapshot = {
  projectName: string;
  logoText: string;
  theme: ReturnType<typeof normalizeStoreTheme>;
  customerContactFields: ReturnType<typeof normalizeCustomerContactFields>;
  whatsappNumber: string;
  vatNumber: string;
  footerIcons: Array<{ imageUrl: string; linkUrl: string; label: string }>;
};

const cacheKeySuffix = process.env.MONGODB_URI || 'mongodb-not-configured';

async function readCategories(db: Awaited<ReturnType<typeof getDb>>) {
  try {
    const categories = await listCategories(db);
    return {
      items: categories.map((category) => ({
        id: category._id.toHexString(),
        name: category.name,
        description: category.description || '',
        ...(category.icon ? { icon: category.icon } : {})
      })),
      source: 'database' as const
    };
  } catch (error) {
    console.error('Cached storefront category read failed; trying direct database read:', error instanceof Error ? error.message : 'Unknown error');
    try {
      const categories = sortStoreCategoriesBySourceOrder(
        await db.collection<DatabaseStoreCategory>('categories')
          .find({ deleted: { $ne: true } }).sort({ createdAt: 1, name: 1 }).toArray()
      );
      return {
        items: categories.filter((category) => typeof category.name === 'string' && category.name.trim())
          .map((category) => ({
            id: String(category._id),
            name: String(category.name),
            description: typeof category.description === 'string' ? category.description : '',
            ...(typeof category.icon === 'string' && category.icon ? { icon: category.icon } : {})
          })),
        source: 'database-direct' as const
      };
    } catch (directError) {
      console.error('Cached storefront direct category read failed:', directError instanceof Error ? directError.message : 'Unknown error');
      return { items: [] as StoreCategory[], source: 'unavailable' as const };
    }
  }
}

const cachedStorefrontCatalog = unstable_cache(
  async (): Promise<StorefrontCatalogSnapshot | null> => {
    if (!process.env.MONGODB_URI) return null;
    const db = await getDb();
    await ensureDefaultProducts(db);
    const [products, categoryResult, redBarSettings] = await Promise.all([
      listCatalogProducts(db),
      readCategories(db),
      db.collection<{ _id: string; categoryIds?: string[] }>('store_settings')
        .findOne({ _id: 'red-category-bar' })
        .catch((error) => {
          console.error('Red category bar settings read failed:', error instanceof Error ? error.message : 'Unknown error');
          return null;
        })
    ]);
    return {
      products,
      categories: categoryResult.items,
      categorySource: categoryResult.source,
      redCategoryBarIds: Array.isArray(redBarSettings?.categoryIds)
        ? redBarSettings.categoryIds.filter((id): id is string => typeof id === 'string')
        : null
    };
  },
  ['storefront-catalog-v1', cacheKeySuffix],
  { revalidate: 60, tags: ['storefront-catalog'] }
);

export async function getCachedStorefrontCatalog() {
  try { return await cachedStorefrontCatalog(); }
  catch (error) {
    console.error('Cached storefront catalogue unavailable:', error instanceof Error ? error.message : 'Unknown error');
    return null;
  }
}

const cachedStorefrontBanners = unstable_cache(
  async (): Promise<StorefrontBannersSnapshot | null> => {
    if (!process.env.MONGODB_URI) return { storeBanners: [], categoryBanners: [] };
    const db = await getDb();
    const [storeBanners, categoryBanners] = await Promise.all([listStoreBanners(db), listCategoryBanners(db)]);
    return { storeBanners, categoryBanners };
  },
  ['storefront-banners-v1', cacheKeySuffix],
  { revalidate: 60, tags: ['storefront-banners'] }
);

export async function getCachedStorefrontBanners() {
  try { return await cachedStorefrontBanners(); }
  catch (error) {
    console.error('Cached storefront banners unavailable:', error instanceof Error ? error.message : 'Unknown error');
    return null;
  }
}

const cachedStorefrontAppearance = unstable_cache(
  async (): Promise<StorefrontAppearanceSnapshot> => {
    if (!process.env.MONGODB_URI) {
      return { projectName: 'أرض الجوال', logoText: 'أرض الجوال', theme: DEFAULT_STORE_THEME, logoVersion: '0', logo: {} };
    }
    const db = await getDb();
    const [brand, savedTheme, branding] = await Promise.all([
      getStoreBrandSettings(db),
      db.collection<{ _id: string; colors?: unknown }>('store_settings').findOne({ _id: 'theme' }),
      db.collection<{
        _id: string; logoMediaId?: string; logoFileId?: string; logoImageUrl?: string;
        logoBackgroundMode?: 'with' | 'without'; updatedAt?: Date | string;
      }>('store_settings').findOne({ _id: 'branding' })
    ]);
    const updatedAt = branding?.updatedAt instanceof Date ? branding.updatedAt.getTime()
      : typeof branding?.updatedAt === 'string' && Number.isFinite(Date.parse(branding.updatedAt))
        ? Date.parse(branding.updatedAt) : 0;
    return {
      ...brand,
      theme: normalizeStoreTheme(savedTheme?.colors),
      logoVersion: String(updatedAt),
      logo: {
        ...(branding?.logoMediaId ? { logoMediaId: branding.logoMediaId } : {}),
        ...(branding?.logoFileId ? { logoFileId: branding.logoFileId } : {}),
        ...(branding?.logoImageUrl ? { logoImageUrl: branding.logoImageUrl } : {}),
        ...(branding?.logoBackgroundMode ? { logoBackgroundMode: branding.logoBackgroundMode } : {})
      }
    };
  },
  ['storefront-appearance-v1', cacheKeySuffix],
  { revalidate: 300, tags: ['storefront-appearance'] }
);

export async function getCachedStorefrontAppearance() {
  try { return await cachedStorefrontAppearance(); }
  catch (error) {
    console.error('Cached storefront appearance unavailable:', error instanceof Error ? error.message : 'Unknown error');
    return { projectName: 'أرض الجوال', logoText: 'أرض الجوال', theme: DEFAULT_STORE_THEME, logoVersion: '0', logo: {} };
  }
}

const cachedStorefrontSettings = unstable_cache(
  async (): Promise<StorefrontSettingsSnapshot | null> => {
    if (!process.env.MONGODB_URI) return null;
    const db = await getDb();
    type ContactSettings = { _id: string; whatsappNumber?: string; whatsappNumberRemoved?: boolean };
    type CustomerContactSettings = { _id: string; fields?: unknown; addressFieldMigrated?: boolean };
    type FooterSettings = {
      _id: string; vatNumber?: string; vatNumberRemoved?: boolean;
      iconOneImageUrl?: string; iconOneLinkUrl?: string; iconOneMediaId?: string; iconOneImageDataBase64?: string;
      iconTwoImageUrl?: string; iconTwoLinkUrl?: string; iconTwoMediaId?: string; iconTwoImageDataBase64?: string;
      updatedAt?: Date;
    };
    type BrandSettings = { _id: string; projectName?: string; logoText?: string };
    const [contact, footer, brand, theme, customerContact] = await Promise.all([
      db.collection<ContactSettings>('store_settings').findOne({ _id: 'contact' }),
      db.collection<FooterSettings>('store_settings').findOne({ _id: 'footer' }),
      db.collection<BrandSettings>('store_settings').findOne({ _id: 'brand' }),
      db.collection<{ _id: string; colors?: unknown }>('store_settings').findOne({ _id: 'theme' }),
      db.collection<CustomerContactSettings>('store_settings').findOne({ _id: 'customer-contact' })
    ]);
    let configuredContactFields = normalizeCustomerContactFields(customerContact?.fields);
    if (customerContact && Array.isArray(customerContact.fields) && customerContact.addressFieldMigrated !== true && !configuredContactFields.some((field) => field.id === 'address')) {
      const fieldsWithAddress = [...configuredContactFields];
      const phoneIndex = fieldsWithAddress.findIndex((field) => field.id === 'phone');
      fieldsWithAddress.splice(phoneIndex >= 0 ? phoneIndex + 1 : fieldsWithAddress.length, 0, { id: 'address', label: 'العنوان', required: true });
      configuredContactFields = fieldsWithAddress;
      await db.collection<CustomerContactSettings>('store_settings').updateOne(
        { _id: 'customer-contact' }, { $set: { fields: fieldsWithAddress, addressFieldMigrated: true } }
      );
    }
    const whatsappNumber = contact?.whatsappNumberRemoved ? ''
      : typeof contact?.whatsappNumber === 'string' && contact.whatsappNumber !== '010593953..'
        ? contact.whatsappNumber : '201090466376';
    const vatNumber = footer?.vatNumberRemoved ? ''
      : typeof footer?.vatNumber === 'string' ? footer.vatNumber : '4353454564';
    const version = String(footer?.updatedAt instanceof Date ? footer.updatedAt.getTime() : 0);
    const iconOneImageUrl = footer?.iconOneImageUrl || (footer?.iconOneImageDataBase64 || footer?.iconOneMediaId
      ? '/api/store-footer-assets/icon/one/image?v=' + version : '');
    const iconTwoImageUrl = footer?.iconTwoImageUrl || (footer?.iconTwoImageDataBase64 || footer?.iconTwoMediaId
      ? '/api/store-footer-assets/icon/two/image?v=' + version : '');
    return {
      projectName: typeof brand?.projectName === 'string' && brand.projectName.trim() ? brand.projectName.trim() : 'أرض الجوال',
      logoText: typeof brand?.logoText === 'string' && brand.logoText.trim() ? brand.logoText.trim() : 'أرض الجوال',
      theme: normalizeStoreTheme(theme?.colors),
      customerContactFields: configuredContactFields,
      whatsappNumber,
      vatNumber,
      footerIcons: [
        { imageUrl: iconOneImageUrl, linkUrl: footer?.iconOneLinkUrl || '', label: 'الأيقونة الأولى' },
        { imageUrl: iconTwoImageUrl, linkUrl: footer?.iconTwoLinkUrl || '', label: 'الأيقونة الثانية' }
      ]
    };
  },
  ['storefront-settings-v1', cacheKeySuffix],
  { revalidate: 60, tags: ['storefront-settings'] }
);

export async function getCachedStorefrontSettings() {
  try { return await cachedStorefrontSettings(); }
  catch (error) {
    console.error('Cached storefront settings unavailable:', error instanceof Error ? error.message : 'Unknown error');
    return null;
  }
}
