import type { Metadata } from 'next';
import type { CSSProperties, ReactNode } from 'react';
import './globals.css';
import { CartProvider } from '@/components/CartProvider';
import SiteHeader from '@/components/SiteHeader';
import WhatsAppSupport from '@/components/WhatsAppSupport';
import StoreFooter from '@/components/StoreFooter';
import MobileBottomNav from '@/components/MobileBottomNav';
import StoreThemeProvider from '@/components/StoreThemeProvider';
import { storeThemeCssVariables } from '@/lib/store-theme';
import { getCachedStorefrontAppearance } from '@/lib/storefront-cache';

export async function generateMetadata(): Promise<Metadata> {
  const { projectName } = await getCachedStorefrontAppearance();
  return {
    title: projectName + ' | متجر الجوالات والإكسسوارات',
    description: projectName + ' — تصفح الجوالات والأجهزة وملحقاتها واختر المنتجات التي تناسبك.',
    applicationName: projectName
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const appearance = await getCachedStorefrontAppearance();
  const themeStyle = storeThemeCssVariables(appearance.theme) as CSSProperties;
  return (
    <html lang="ar" dir="rtl" style={themeStyle}>
      <body>
        <StoreThemeProvider />
        <div className="mobile-app-shell">
          <CartProvider>
            <SiteHeader logoVersion={appearance.logoVersion} />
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
