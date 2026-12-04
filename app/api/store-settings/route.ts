import { NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { normalizeStoreTheme } from '@/lib/store-theme';
import { normalizeCustomerContactFields } from '@/lib/customer-contact-fields';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ContactSettings = { _id: string; whatsappNumber?: string; whatsappNumberRemoved?: boolean };
type CustomerContactSettings = { _id: string; fields?: unknown; addressFieldMigrated?: boolean };
type FooterSettings = {
  _id: string;
  vatNumber?: string;
  vatNumberRemoved?: boolean;
  iconOneImageUrl?: string;
  iconOneLinkUrl?: string;
  iconOneMediaId?: string;
  iconOneImageDataBase64?: string;
  iconTwoImageUrl?: string;
  iconTwoLinkUrl?: string;
  iconTwoMediaId?: string;
  iconTwoImageDataBase64?: string;
  updatedAt?: Date;
};
type BrandSettings = { _id: string; projectName?: string; logoText?: string };

const DEFAULT_WHATSAPP_NUMBER = '201090466376';
const DEFAULT_VAT_NUMBER = '4353454564';

export async function GET() {
  const headers = { 'cache-control': 'no-store, max-age=0' };
  if (!process.env.MONGODB_URI) {
    return NextResponse.json({ error: 'Store settings are temporarily unavailable' }, { status: 503, headers });
  }

  try {
    const db = await getDb();
    const [contact, footer, brand, theme, customerContact] = await Promise.all([
      db.collection<ContactSettings>('store_settings').findOne({ _id: 'contact' }),
      db.collection<FooterSettings>('store_settings').findOne({ _id: 'footer' }),
      db.collection<BrandSettings>('store_settings').findOne({ _id: 'brand' }),
      db.collection<{ _id: string; colors?: unknown }>('store_settings').findOne({ _id: 'theme' }),
      db.collection<CustomerContactSettings>('store_settings').findOne({ _id: 'customer-contact' })
    ]);
    let configuredContactFields = normalizeCustomerContactFields(customerContact?.fields);
    if (customerContact && Array.isArray(customerContact.fields) && customerContact.addressFieldMigrated !== true && !configuredContactFields.some((field) => field.id === 'address')) {
      const phoneIndex = configuredContactFields.findIndex((field) => field.id === 'phone');
      configuredContactFields.splice(phoneIndex >= 0 ? phoneIndex + 1 : configuredContactFields.length, 0, { id: 'address', label: 'العنوان', required: true });
      await db.collection<CustomerContactSettings>('store_settings').updateOne({ _id: 'customer-contact' }, { $set: { fields: configuredContactFields, addressFieldMigrated: true } });
    }
    const whatsappNumber = contact?.whatsappNumberRemoved
      ? ''
      : typeof contact?.whatsappNumber === 'string' && contact.whatsappNumber !== '010593953..' ? contact.whatsappNumber : DEFAULT_WHATSAPP_NUMBER;
    const vatNumber = footer?.vatNumberRemoved
      ? ''
      : typeof footer?.vatNumber === 'string' ? footer.vatNumber : DEFAULT_VAT_NUMBER;
    const version = String(footer?.updatedAt instanceof Date ? footer.updatedAt.getTime() : 0);
    const iconOneImageUrl = footer?.iconOneImageUrl || (footer?.iconOneImageDataBase64 || footer?.iconOneMediaId ? '/api/store-footer-assets/icon/one/image?v=' + version : '');
    const iconTwoImageUrl = footer?.iconTwoImageUrl || (footer?.iconTwoImageDataBase64 || footer?.iconTwoMediaId ? '/api/store-footer-assets/icon/two/image?v=' + version : '');

    const projectName = typeof brand?.projectName === 'string' && brand.projectName.trim()
      ? brand.projectName.trim()
      : 'أرض الجوال';
    const logoText = typeof brand?.logoText === 'string' && brand.logoText.trim()
      ? brand.logoText.trim()
      : 'أرض الجوال';

    return NextResponse.json({
      projectName,
      logoText,
      theme: normalizeStoreTheme(theme?.colors),
      customerContactFields: configuredContactFields,
      whatsappNumber,
      vatNumber,
      footerIcons: [
        { imageUrl: iconOneImageUrl, linkUrl: footer?.iconOneLinkUrl || '', label: 'الأيقونة الأولى' },
        { imageUrl: iconTwoImageUrl, linkUrl: footer?.iconTwoLinkUrl || '', label: 'الأيقونة الثانية' }
      ]
    }, { headers });
  } catch (error) {
    console.error('Store settings read failed:', error instanceof Error ? error.message : 'Unknown error');
    // Do not turn a temporary database failure into a successful empty settings payload.
    return NextResponse.json({ error: 'Store settings are temporarily unavailable' }, { status: 503, headers });
  }
}
