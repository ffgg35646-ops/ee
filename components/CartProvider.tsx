'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Product } from '@/lib/products';

type CartMap = Record<string, number>;
export type StoreCategory = { id: string; name: string; description: string; icon?: string };

type CartContextValue = {
  cart: CartMap;
  itemCount: number;
  hydrated: boolean;
  catalogProducts: Product[];
  catalogCategories: StoreCategory[];
  catalogStatus: 'loading' | 'ready' | 'error';
  /** null means the red category bar currently shows all active categories. */
  redCategoryBarIds: string[] | null;
  addToCart: (productId: string, quantity?: number, color?: string, storage?: string) => boolean;
  setQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (cartItemKey: string) => void;
  clearCart: () => void;
  refreshCatalog: () => Promise<void>;
};

const STORAGE_KEY = 'erd-algwal-cart-v1';

function decodeCartVariant(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function makeCartItemKey(productId: string, color?: string, storage?: string) {
  if (storage) {
    return productId + '::' + encodeURIComponent(color || '') + '::' + encodeURIComponent(storage);
  }
  return color ? productId + '::' + encodeURIComponent(color) : productId;
}

export function parseCartItemKey(itemKey: string) {
  const parts = itemKey.split('::');
  if (parts.length >= 3) {
    return {
      productId: parts.slice(0, -2).join('::'),
      color: decodeCartVariant(parts[parts.length - 2]),
      storage: decodeCartVariant(parts[parts.length - 1])
    };
  }
  if (parts.length === 2) {
    return { productId: parts[0], color: decodeCartVariant(parts[1]), storage: '' };
  }
  return { productId: itemKey, color: '', storage: '' };
}
const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartMap>({});
  const [hydrated, setHydrated] = useState(false);
  const [cartNotice, setCartNotice] = useState('');
  // Never render a bundled or browser-cached catalogue before MongoDB responds.
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [catalogCategories, setCatalogCategories] = useState<StoreCategory[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [redCategoryBarIds, setRedCategoryBarIds] = useState<string[] | null>(null);
  const [maxCartProducts, setMaxCartProducts] = useState<number | null>(2);

  const refreshCatalog = useCallback(async () => {
    try {
      // The catalogue is authoritative database data: bypass browser and CDN caches.
      const response = await fetch('/api/catalog', { cache: 'no-store' });
      if (!response.ok) throw new Error('Catalogue request failed');

      const data = await response.json() as {
        products?: Product[];
        categories?: StoreCategory[];
        redCategoryBarIds?: string[] | null;
      };
      if (!Array.isArray(data.products) || !Array.isArray(data.categories)) {
        throw new Error('Catalogue response is incomplete');
      }

      setCatalogProducts(data.products);
      setCatalogCategories(data.categories);
      setRedCategoryBarIds(
        Array.isArray(data.redCategoryBarIds)
          ? data.redCategoryBarIds.filter((id): id is string => typeof id === 'string')
          : null
      );
      setCatalogStatus('ready');
    } catch {
      // A failed database read must never leave old or bundled products visible.
      setCatalogProducts([]);
      setCatalogCategories([]);
      setRedCategoryBarIds(null);
      setCatalogStatus('error');
    }
  }, []);

  const refreshCartLimit = useCallback(async () => {
    try {
      const response = await fetch('/api/installments/settings', { cache: 'no-store' });
      if (!response.ok) throw new Error('Cart settings request failed');
      const data = await response.json() as { settings?: { maxCartProducts?: number | null } };
      const rawLimit = data.settings?.maxCartProducts;
      const safeLimit = rawLimit === null
        ? null
        : Number.isInteger(Number(rawLimit)) && Number(rawLimit) >= 1 && Number(rawLimit) <= 100
          ? Number(rawLimit)
          : 2;
      setMaxCartProducts(safeLimit);
      if (safeLimit !== null) {
        setCart((current) => {
          const limited: CartMap = {};
          let remaining = safeLimit;
          for (const [key, quantity] of Object.entries(current)) {
            if (remaining <= 0) break;
            const accepted = Math.min(Math.max(0, Math.floor(quantity)), remaining);
            if (accepted > 0) {
              limited[key] = accepted;
              remaining -= accepted;
            }
          }
          return limited;
        });
      }
      return safeLimit;
    } catch {
      setMaxCartProducts(2);
      return 2;
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const configuredLimit = await refreshCartLimit();
      if (!active) return;
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const cleaned: CartMap = {};
            let remaining = configuredLimit;
            for (const [id, quantity] of Object.entries(parsed)) {
              if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0 || remaining === 0) continue;
              const accepted = remaining === null ? Math.floor(quantity) : Math.min(Math.floor(quantity), remaining);
              if (accepted > 0) {
                cleaned[id] = accepted;
                if (remaining !== null) remaining -= accepted;
              }
            }
            setCart(cleaned);
          }
        }
      } catch {
        // Ignore malformed or unavailable browser storage and start with an empty cart.
      }
      setHydrated(true);
      void refreshCatalog();
    })();

    const refreshTimer = window.setInterval(() => { void refreshCatalog(); }, 60_000);
    const limitTimer = window.setInterval(() => { void refreshCartLimit(); }, 60_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.clearInterval(limitTimer);
    };
  }, [refreshCatalog, refreshCartLimit]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // The shop remains usable if browser storage is disabled or full.
    }
  }, [cart, hydrated]);

  const showCartLimitNotice = useCallback(() => {
    setCartNotice('لقد وصلت الحد الأقصى لإضافة المنتجات في السلة، لايمكنك إضافة المزيد في السلة');
  }, []);

  useEffect(() => {
    if (!cartNotice) return;
    const timer = window.setTimeout(() => setCartNotice(''), 2600);
    return () => window.clearTimeout(timer);
  }, [cartNotice]);

  const addToCart = useCallback((productId: string, quantity = 1, color?: string, storage?: string) => {
    const requestedQuantity = Math.max(1, Math.floor(quantity));
    const itemKey = makeCartItemKey(productId, color, storage);
    const cartQuantity = Object.values(cart).reduce((total, count) => total + count, 0);
    const remaining = maxCartProducts === null ? requestedQuantity : Math.max(0, maxCartProducts - cartQuantity);
    const acceptedQuantity = maxCartProducts === null ? requestedQuantity : Math.min(requestedQuantity, remaining);
    if (acceptedQuantity < requestedQuantity) showCartLimitNotice();
    if (acceptedQuantity <= 0) return false;

    setCart({ ...cart, [itemKey]: (cart[itemKey] || 0) + acceptedQuantity });
    if (acceptedQuantity === requestedQuantity) {
      setCartNotice('تمت إضافة المنتج للسلة');
    }
    return true;
  }, [cart, maxCartProducts, showCartLimitNotice]);

  const setQuantity = useCallback((cartItemKey: string, quantity: number) => {
    const next = { ...cart };
    if (quantity <= 0) {
      delete next[cartItemKey];
      setCart(next);
      return;
    }
    const otherQuantity = Object.entries(cart).reduce((total, [key, count]) =>
      total + (key !== cartItemKey ? count : 0), 0);
    const allowedQuantity = maxCartProducts === null
      ? Math.floor(quantity)
      : Math.min(Math.floor(quantity), Math.max(0, maxCartProducts - otherQuantity));
    if (allowedQuantity < quantity) showCartLimitNotice();
    if (allowedQuantity === 0) delete next[cartItemKey];
    else next[cartItemKey] = allowedQuantity;
    setCart(next);
  }, [cart, maxCartProducts, showCartLimitNotice]);

  const removeFromCart = useCallback((cartItemKey: string) => {
    setCart((current) => {
      const next = { ...current };
      delete next[cartItemKey];
      return next;
    });
  }, []);

  const clearCart = useCallback(() => {
    setCart({});
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // The cart state is still cleared for the current session.
    }
  }, []);

  const itemCount = useMemo(
    () => Object.values(cart).reduce((total, quantity) => total + quantity, 0),
    [cart]
  );

  const value = useMemo(
    () => ({
      cart, itemCount, hydrated, catalogProducts, catalogCategories, catalogStatus, redCategoryBarIds,
      addToCart, setQuantity, removeFromCart, clearCart, refreshCatalog
    }),
    [cart, itemCount, hydrated, catalogProducts, catalogCategories, catalogStatus, redCategoryBarIds, addToCart, setQuantity, removeFromCart, clearCart, refreshCatalog]
  );

  return (
    <CartContext.Provider value={value}>
      {children}
      {cartNotice ? (
        <div
          role="alert"
          aria-live="polite"
          style={{
            position: 'fixed',
            zIndex: 10000,
            bottom: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            width: 'max-content',
            maxWidth: 'calc(100vw - 32px)',
            padding: '13px 18px',
            borderRadius: '13px',
            background: '#182b3c',
            color: '#fff',
            fontSize: '14px',
            fontWeight: 700,
            textAlign: 'center',
            boxShadow: '0 10px 30px rgba(0,0,0,.24)'
          }}
        >
          <span>{cartNotice === 'تمت إضافة المنتج للسلة' ? '✓' : '!'}</span>
          <span>{cartNotice}</span>
        </div>
      ) : null}
    </CartContext.Provider>
  );
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return value;
}
