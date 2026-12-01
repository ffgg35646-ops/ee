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
  try {
    const db = await getDb();
    admin = await getAdminFromCookies(db);
  } catch {
    redirect('/admin/login');
  }
  if (!admin) redirect('/admin/login');
  return <AdminDashboard initialAdmin={admin} />;
}
