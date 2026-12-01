import { NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { getInstallmentSettings } from '@/lib/installment-settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store, max-age=0, must-revalidate' };

export async function GET() {
  try {
    const db = await getDb();
    const settings = await getInstallmentSettings(db);
    return NextResponse.json({ settings }, { headers: NO_STORE });
  } catch (error) {
    console.error('Public installment settings read failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: 'تعذر تحميل إعدادات التقسيط.' }, { status: 500, headers: NO_STORE });
  }
}
