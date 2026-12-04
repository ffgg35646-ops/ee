import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getDb } from '@/lib/mongodb';
import { getStoreBrandSettings } from '@/lib/store-brand-settings';
import { getAdminFromCookies, type AdminPrincipal } from '@/lib/admin-auth';
import AdminDashboard from '@/components/AdminDashboard';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  let projectName = 'أرض الجوال';
  try {
    const db = await getDb();
    ({ projectName } = await getStoreBrandSettings(db));
  } catch {
    // Keep the default title if the settings database is unavailable.
  }
  return {
    title: 'لوحة الإدارة | ' + projectName,
    robots: { index: false, follow: false }
  };
}

export default async function AdminPage() {
  let admin: AdminPrincipal | null = null;
  let initialAdminColors = { skyBlue: '#7DD3FC', blue: '#0284C7' };
  try {
    const db = await getDb();
    const [authenticatedAdmin, savedAdminTheme] = await Promise.all([
      getAdminFromCookies(db),
      db.collection<{ _id: string; colors?: { skyBlue?: unknown; blue?: unknown } }>('store_settings').findOne({ _id: 'admin-theme' })
    ]);
    admin = authenticatedAdmin;
    const skyBlue = savedAdminTheme?.colors?.skyBlue;
    const blue = savedAdminTheme?.colors?.blue;
    if (typeof skyBlue === 'string' && /^#[0-9a-f]{6}$/i.test(skyBlue)) initialAdminColors.skyBlue = skyBlue.toUpperCase();
    if (typeof blue === 'string' && /^#[0-9a-f]{6}$/i.test(blue)) initialAdminColors.blue = blue.toUpperCase();
  } catch {
    redirect('/admin/login');
  }
  if (!admin) redirect('/admin/login');
  return <AdminDashboard initialAdmin={admin} initialAdminColors={initialAdminColors} />;
}
