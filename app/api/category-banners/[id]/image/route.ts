import { ObjectId } from 'mongodb';
import { NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!ObjectId.isValid(id) || new ObjectId(id).toHexString() !== id.toLowerCase()) {
    return new NextResponse('Invalid image id', { status: 400 });
  }
  if (!process.env.MONGODB_URI) return new NextResponse('Image service not configured', { status: 503 });

  try {
    const db = await getDb();
    const banner = await db.collection<{ adminMediaId?: string; imageDataBase64?: string; contentType?: string }>('category_banners')
      .findOne({ _id: new ObjectId(id) });
    if (!banner) return new NextResponse('Image not found', { status: 404 });

    if (typeof banner.adminMediaId === 'string' && ObjectId.isValid(banner.adminMediaId)) {
      const media = await db.collection<{ dataBase64?: string; contentType?: string }>('admin_media')
        .findOne({ _id: new ObjectId(banner.adminMediaId) });
      if (!media?.dataBase64) return new NextResponse('Stored image not found', { status: 404 });
      const bytes = Buffer.from(media.dataBase64, 'base64');
      if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return new NextResponse('Invalid image size', { status: 413 });
      return new NextResponse(bytes, { headers: {
        'content-type': media.contentType || 'image/jpeg',
        'cache-control': 'public, max-age=31536000, s-maxage=31536000, immutable',
        'x-content-type-options': 'nosniff'
      }});
    }

    if (typeof banner.imageDataBase64 === 'string' && banner.imageDataBase64) {
      const bytes = Buffer.from(banner.imageDataBase64, 'base64');
      if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return new NextResponse('Invalid image size', { status: 413 });
      return new NextResponse(bytes, { headers: {
        'content-type': banner.contentType || 'image/jpeg',
        'cache-control': 'public, max-age=31536000, s-maxage=31536000, immutable',
        'x-content-type-options': 'nosniff'
      }});
    }
    return new NextResponse('Image not found', { status: 404 });
  } catch (error) {
    console.error('Category banner image load failed:', error instanceof Error ? error.message : 'Unknown error');
    return new NextResponse('Unable to load image', { status: 500 });
  }
}
