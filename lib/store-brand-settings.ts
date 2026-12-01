import type { Db } from 'mongodb';

export const DEFAULT_STORE_PROJECT_NAME = 'أرض الجوال';
export const DEFAULT_STORE_LOGO_TEXT = 'أرض الجوال';

type BrandSettings = {
  _id: string;
  projectName?: string;
  logoText?: string;
};

export async function getStoreBrandSettings(db: Db) {
  const brand = await db.collection<BrandSettings>('store_settings').findOne(
    { _id: 'brand' },
    { projection: { projectName: 1, logoText: 1 } }
  );

  return {
    projectName: typeof brand?.projectName === 'string' && brand.projectName.trim()
      ? brand.projectName.trim()
      : DEFAULT_STORE_PROJECT_NAME,
    logoText: typeof brand?.logoText === 'string' && brand.logoText.trim()
      ? brand.logoText.trim()
      : DEFAULT_STORE_LOGO_TEXT
  };
}
