import type { Metadata } from 'next';
import type { CSSProperties, ReactNode } from 'react';
import './globals.css';
import { CartProvider } from '@/components/CartProvider';
import SiteHeader from '@/components/SiteHeader';
import WhatsAppSupport from '@/components/WhatsAppSupport';
import StoreFooter from '@/components/StoreFooter';
import { getDb } from '@/lib/mongodb';
import { getStoreBrandSettings } from '@/lib/store-brand-settings';
import MobileBottomNav from '@/components/MobileBottomNav';
import StoreThemeProvider from '@/components/StoreThemeProvider';
import { DEFAULT_STORE_THEME, normalizeStoreTheme, storeThemeCssVariables } from '@/lib/store-theme';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  let projectName = 'أرض الجوال';
  if (process.env.MONGODB_URI) {
    try {
      const db = await getDb();
      ({ projectName } = await getStoreBrandSettings(db));
    } catch {
      // Keep the default metadata if the settings database is temporarily unavailable.
    }
  }

  return {
    title: projectName + ' | متجر الجوالات والإكسسوارات',
    description: projectName + ' — تصفح الجوالات والأجهزة وملحقاتها واختر المنتجات التي تناسبك.',
    applicationName: projectName
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  let storeTheme = DEFAULT_STORE_THEME;
  if (process.env.MONGODB_URI) {
    try {
      const db = await getDb();
      const savedTheme = await db.collection<{ _id: string; colors?: unknown }>('store_settings').findOne({ _id: 'theme' });
      storeTheme = normalizeStoreTheme(savedTheme?.colors);
    } catch {
      // Keep safe defaults only when the settings database cannot be reached.
    }
  }
  const themeStyle = storeThemeCssVariables(storeTheme) as CSSProperties;

  return (
    <html lang="ar" dir="rtl" style={themeStyle}>
      <body>
        <StoreThemeProvider />
        <div className="mobile-app-shell">
          <CartProvider>
            <SiteHeader />
            {children}
            <StoreFooter />
            <WhatsAppSupport />
            <MobileBottomNav />
          </CartProvider>
        </div>
      </body>
    </html>
  );
}
