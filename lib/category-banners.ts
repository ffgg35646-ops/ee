import type { Db } from 'mongodb';

export type CategoryBanner = {
  id: string;
  categoryId: string;
  imageUrl: string;
  alt: string;
  size: 'medium' | 'large' | 'largest';
};

export async function listCategoryBanners(db: Db): Promise<CategoryBanner[]> {
  const rows = await db.collection('category_banners')
    .find({})
    .sort({ categoryId: 1, createdAt: 1, _id: 1 })
    .limit(240)
    .toArray();

  return rows.map((row) => ({
    id: String(row._id),
    categoryId: String(row.categoryId || ''),
    imageUrl: typeof row.imageUrl === 'string' && /^https:\/\//i.test(row.imageUrl)
      ? row.imageUrl
      : '/api/category-banners/' + String(row._id) + '/image?v='
        + String(row.updatedAt instanceof Date ? row.updatedAt.getTime()
          : row.createdAt instanceof Date ? row.createdAt.getTime() : 0),
    alt: typeof row.alt === 'string' && row.alt.trim() ? row.alt : 'عرض القسم',
    size: row.size === 'large' || row.size === 'largest' ? row.size : 'medium'
  })).filter((row) => row.categoryId);
}
