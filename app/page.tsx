import StoreHome from '@/components/StoreHome';
import { getCachedStorefrontBanners, getCachedStorefrontCatalog } from '@/lib/storefront-cache';

export const runtime = 'nodejs';
export const revalidate = 60;

export default async function HomePage() {
  const [initialCatalog, banners] = await Promise.all([
    getCachedStorefrontCatalog(), getCachedStorefrontBanners()
  ]);
  return (
    <StoreHome
      initialCatalog={initialCatalog ? { products: initialCatalog.products, categories: initialCatalog.categories } : null}
      initialBanners={banners?.storeBanners ?? []}
      initialCategoryBanners={banners?.categoryBanners ?? []}
    />
  );
}
