'use client';

import { useEffect } from 'react';
import { normalizeStoreTheme } from '@/lib/store-theme';

type StoreSettingsResponse = { theme?: unknown };

export default function StoreThemeProvider() {
  useEffect(() => {
    let active = true;

    async function refreshTheme() {
      try {
        const response = await fetch('/api/store-settings', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json() as StoreSettingsResponse;
        if (!active || !data.theme) return;

        const theme = normalizeStoreTheme(data.theme);
        const root = document.documentElement;
        root.style.setProperty('--store-background', theme.storeBackground);
        root.style.setProperty('--store-section-background', theme.sectionBackground);
        root.style.setProperty('--store-primary', theme.primaryColor);
        root.style.setProperty('--store-primary-hover', theme.primaryHover);
        root.style.setProperty('--store-heading', theme.headingColor);
        root.style.setProperty('--store-text', theme.textColor);
        root.style.setProperty('--store-muted', theme.mutedColor);
        root.style.setProperty('--store-border', theme.borderColor);
        root.style.setProperty('--store-footer-background', theme.footerBackground);
        root.style.setProperty('--store-footer-text', theme.footerText);
        root.style.setProperty('--store-cart-button-start', theme.cartButtonStart);
        root.style.setProperty('--store-cart-button-middle', theme.cartButtonMiddle);
        root.style.setProperty('--store-cart-button-end', theme.cartButtonEnd);
        root.style.setProperty('--store-cart-button-text', theme.cartButtonText);
        root.style.setProperty('--store-cart-button-border', theme.cartButtonBorder);
        root.style.setProperty('--store-category-card-start', theme.categoryCardStart);
        root.style.setProperty('--store-category-card-middle', theme.categoryCardMiddle);
        root.style.setProperty('--store-category-card-end', theme.categoryCardEnd);
        root.style.setProperty('--store-category-text', theme.categoryText);
        root.style.setProperty('--store-category-border', theme.categoryBorder);
        root.style.setProperty('--store-accent-start', theme.accentStart);
        root.style.setProperty('--store-accent-middle', theme.accentMiddle);
        root.style.setProperty('--store-accent-end', theme.accentEnd);
        root.style.setProperty('--store-accent-text', theme.accentText);
        root.style.setProperty('--store-accent-border', theme.accentBorder);
      } catch {
        // Keep the default storefront palette when settings are unavailable.
      }
    }

    // The theme is already server-rendered on <html>; avoid a duplicate
    // settings/database request during every initial page load.
    window.addEventListener('focus', refreshTheme);
    window.addEventListener('store-theme:updated', refreshTheme);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshTheme);
      window.removeEventListener('store-theme:updated', refreshTheme);
    };
  }, []);

  return null;
}
