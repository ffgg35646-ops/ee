'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import CaseColorImage from '@/components/CaseColorImage';
import type { Product } from '@/lib/products';
import { formatPrice, getProductPrice } from '@/lib/products';
import { useCart } from '@/components/CartProvider';

const COLOR_HEX: Record<string, string> = {
  'أسود': '#171717', 'اسود': '#171717', black: '#171717',
  'أبيض': '#fafafa', 'ابيض': '#fafafa', white: '#fafafa',
  'أحمر': '#d93642', 'احمر': '#d93642', red: '#d93642',
  'أصفر': '#f3cb3d', 'اصفر': '#f3cb3d', yellow: '#f3cb3d',
  'أزرق': '#2874d9', 'ازرق': '#2874d9', blue: '#2874d9',
  'أخضر': '#299660', 'اخضر': '#299660', green: '#299660',
  'بنفسجي': '#8255c5', purple: '#8255c5',
  'وردي': '#f09ab9', pink: '#f09ab9',
  'بني': '#805438', brown: '#805438',
  'برتقالي': '#ee851d', orange: '#ee851d',
  'رمادي': '#92969c', gray: '#92969c', grey: '#92969c',
  'ذهبي': '#c8a04c', gold: '#c8a04c',
  'فضي': '#c6cbd1', silver: '#c6cbd1',
  'تيتانيوم طبيعي': '#aaa69d', 'تيتانيوم': '#aaa69d',
  'أزرق داكن': '#1d355c', 'ازرق داكن': '#1d355c',
  'كحلي': '#1d355c', 'الكحلي': '#1d355c', 'كحلى': '#1d355c', navy: '#1d355c',
  'جليدي': '#dce8f4', 'الجليدي': '#dce8f4', 'خمري': '#76263f',
  'عنابي': '#76263f', 'العنابي': '#76263f', burgundy: '#76263f', maroon: '#76263f',
  'برتقالي كوني': '#e87932', 'أزرق ضبابي': '#a9c4dd',
  'أخضر مريمي': '#97aa92', 'أبيض سحابي': '#f5f5f0',
  'ذهبي فاتح': '#d9c59e', 'وردي ناعم': '#f4cbd5',
  'أسود فضائي': '#292d37',
  'التيتانيوم أسود': '#55565a', 'تيتانيوم أسود': '#55565a', 'تايتانيوم أسود': '#55565a',
  'التيتانيوم صحراوي': '#bfa58b', 'تيتانيوم صحراوي': '#bfa58b', 'تايتانيوم صحراوي': '#bfa58b',
  'تيتانيوم أبيض': '#e6e4df',
  'أزرق سماوي': '#9dc8e9'
};

function normalizeProductColorName(color: string) {
  const normalized = color.trim().normalize('NFKC').replace(/\s+/g, ' ');
  const titaniumMatch = normalized.match(/^(?:ال)?(?:تيتانيوم|تايتانيوم)\s+(أسود|اسود|صحراوي)$/);
  if (titaniumMatch) return titaniumMatch[1] === 'صحراوي' ? 'التيتانيوم صحراوي' : 'التيتانيوم أسود';
  return normalized;
}

function getColorHex(color: string) {
  const key = color.trim().toLocaleLowerCase('ar');
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(key)) return key;
  return COLOR_HEX[key] || '#b7b7b7';
}

export default function ProductDetails({ product }: { product: Product }) {
  const router = useRouter();
  const { addToCart } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [isAddAnimating, setIsAddAnimating] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const availableColors = Array.from(new Set((product.colors || []).filter(Boolean).map(normalizeProductColorName)));
  // Keep the saved catalogue order and include every additional capacity that has a saved price.
  const pricedStorageOptions = Object.entries(product.storagePrices || {})
    .filter(([, price]) => typeof price === 'number' && Number.isFinite(price) && price > 0)
    .map(([storage]) => storage);
  const availableStorage = Array.from(new Set([
    ...(product.storageOptions || []),
    ...pricedStorageOptions
  ].filter((storage) => typeof storage === 'string' && storage.trim())));
  const imageSourceColor = normalizeProductColorName(product.colorMask?.sourceColor || availableColors[0] || '');
  const initialColor = availableColors.includes(imageSourceColor) ? imageSourceColor : (availableColors[0] || '');
  const [selectedColor, setSelectedColor] = useState(initialColor);
  const [selectedStorage, setSelectedStorage] = useState(availableStorage[0] || '');
  const baseGallery = product.images?.length ? product.images : [product.image];
  const selectedColorImage = selectedColor
    ? product.colorImages?.[selectedColor] || Object.entries(product.colorImages || {}).find(([color]) => normalizeProductColorName(color) === normalizeProductColorName(selectedColor))?.[1] || ''
    : '';
  const gallery = selectedColorImage ? [selectedColorImage, ...baseGallery.slice(1)] : baseGallery;
  const safeImageIndex = Math.min(activeImageIndex, gallery.length - 1);
  const activeImage = gallery[safeImageIndex] || product.image;
  const colorsSignature = availableColors.join('|');
  const storageSignature = availableStorage.join('|');
  const selectedPrice = getProductPrice(product, selectedStorage);
  const hasStoragePrice = Boolean(selectedStorage && product.storagePrices?.[selectedStorage]);
  const comparableOldPrice = hasStoragePrice ? undefined : product.oldPrice;
  const savings = comparableOldPrice && comparableOldPrice > selectedPrice ? comparableOldPrice - selectedPrice : 0;
  const discount = savings && comparableOldPrice ? Math.round((savings / comparableOldPrice) * 100) : 0;

  useEffect(() => {
    setSelectedColor(initialColor);
    setSelectedStorage(availableStorage[0] || '');
    setActiveImageIndex(0);
  }, [product.id, colorsSignature, storageSignature, imageSourceColor]);

  useEffect(() => {
    if (selectedColorImage || product.colorMask || gallery.length < 2) return;
    const timer = window.setTimeout(() => {
      setActiveImageIndex((current) => (current + 1) % gallery.length);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [gallery.length, activeImageIndex, product.colorMask, selectedColorImage]);

  function handleAdd() {
    if (isAddAnimating) return;
    const added = addToCart(product.id, quantity, selectedColor || undefined, selectedStorage || undefined);
    if (added) {
      setIsAddAnimating(true);
      window.setTimeout(() => router.push('/cart'), 850);
    }
  }

  return (
    <main className="container product-detail-page">
      <div className="breadcrumbs"><Link href="/">الرئيسية</Link><span>/</span><Link href="/#categories">المنتجات</Link><span>/</span><span>{product.name}</span></div>

      <article className="product-detail-card">
        <div className="product-detail-layout">
          <section className="product-detail-gallery" aria-label="صور المنتج">
            <div className="product-detail-hero">
              {product.badge ? <span className="product-detail-badge">{product.badge}</span> : null}
              {activeImage ? (
                safeImageIndex === 0 && product.colorMask && !selectedColorImage ? (
                  <CaseColorImage
                    key={activeImage}
                    src={activeImage}
                    alt={product.name + ' - الصورة ' + (safeImageIndex + 1)}
                    className="product-detail-image"
                    mask={product.colorMask}
                    selectedColor={selectedColor || product.colorMask.sourceColor}
                  />
                ) : (
                  <img
                    key={safeImageIndex}
                    src={activeImage}
                    alt={product.name + ' - الصورة ' + (safeImageIndex + 1)}
                    className="product-detail-image"
                    fetchPriority="high"
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = '/product-image-placeholder.svg';
                    }}
                  />
                )
              ) : <div className="detail-no-image">صورة المنتج غير متاحة</div>}
              {gallery.length > 1 ? (
                <>
                  <button type="button" className="product-detail-image-nav is-previous" onClick={() => setActiveImageIndex((current) => (current - 1 + gallery.length) % gallery.length)} aria-label="الصورة السابقة">›</button>
                  <button type="button" className="product-detail-image-nav is-next" onClick={() => setActiveImageIndex((current) => (current + 1) % gallery.length)} aria-label="الصورة التالية">‹</button>
                  <span className="product-detail-image-count">{safeImageIndex + 1} / {gallery.length}</span>
                </>
              ) : null}
            </div>

            {gallery.length > 1 ? (
              <div className="product-detail-thumbnails" aria-label="صور المنتج المصغرة">
                {gallery.map((image, index) => (
                  <button type="button" className={index === safeImageIndex ? 'is-active' : ''} key={image + index} onClick={() => setActiveImageIndex(index)} aria-label={'عرض الصورة ' + (index + 1)} aria-pressed={index === safeImageIndex}>
                    {index === 0 && product.colorMask && !selectedColorImage ? (
                      <CaseColorImage key={image} src={image} alt="" mask={product.colorMask} selectedColor={selectedColor || product.colorMask.sourceColor} />
                    ) : (
                      <img src={image} alt="" loading="lazy" onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = '/product-image-placeholder.svg'; }} />
                    )}
                  </button>
                ))}
              </div>
            ) : null}
            {product.description?.trim() || product.specifications.length ? (
              <section className="product-detail-description product-detail-description-desktop">
                <h2>وصف المنتج</h2>
                {product.description?.trim() ? <p>{product.description}</p> : null}
                {product.specifications.length ? (
                  <div className="product-detail-description-specifications">
                    <h3>تفاصيل ومميزات</h3>
                    <ul>{product.specifications.map((specification) => <li key={specification}>{specification}</li>)}</ul>
                  </div>
                ) : null}
              </section>
            ) : null}
          </section>

          <div className="product-detail-content">
            <div className="product-detail-heading">
              {product.badge ? <span className="product-detail-heading-badge">{product.badge}</span> : null}
              <h1>{product.name}</h1>
              <p></p>
            </div>

            {availableColors.length ? (
              <section className="product-detail-option">
                <div className="product-detail-option-heading"><h2>اللون</h2><span>{selectedColor}</span></div>
                <div className="product-detail-colors">
                  {availableColors.map((color) => (
                    <button type="button" key={color} className={'product-detail-color' + (selectedColor === color ? ' is-selected' : '')} onClick={() => { setSelectedColor(color); setActiveImageIndex(0); }} aria-label={'اختيار اللون ' + color} aria-pressed={selectedColor === color} title={color}>
                      <span className="product-detail-color-dot" style={{ backgroundColor: getColorHex(color) }} />
                      <span>{color}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            {availableStorage.length ? (
              <section className="product-detail-option">
                <div className="product-detail-option-heading"><h2>مساحة التخزين</h2></div>
                <div className="product-detail-storage-options product-storage-choice-grid" role="group" aria-label="اختيار مساحة التخزين">
                  {availableStorage.map((storage) => (
                    <button type="button" key={storage} className={'product-storage-choice' + (selectedStorage === storage ? ' is-selected' : '')} onClick={() => setSelectedStorage(storage)} aria-pressed={selectedStorage === storage}>
                      <span className="product-storage-choice-capacity">{storage}</span>
                      <span className="product-storage-choice-price">{formatPrice(getProductPrice(product, storage))}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="product-detail-purchase">
              <div className="product-detail-price product-detail-current-price-card">
                <span className="product-detail-price-label">السعر الحالي</span>
                <div className="product-detail-price-line">
                  <strong>{formatPrice(selectedPrice)}</strong>
                  {comparableOldPrice && comparableOldPrice > selectedPrice ? <del>{formatPrice(comparableOldPrice)}</del> : null}
                  {discount > 0 ? <span className="product-detail-discount">خصم {discount}%</span> : null}
                </div>
                {savings > 0 ? <small>وفّر {formatPrice(savings)} عند الشراء الآن</small> : null}
              </div>
              <div className="product-detail-quantity" aria-label="الكمية">
                <button type="button" onClick={() => setQuantity((current) => Math.max(1, current - 1))} aria-label="تقليل الكمية">−</button>
                <span aria-live="polite">{quantity}</span>
                <button type="button" onClick={() => setQuantity((current) => Math.min(2, current + 1))} disabled={quantity >= 2} aria-label="زيادة الكمية">+</button>
              </div>
            </section>

            <section className="product-detail-benefits product-detail-benefits-desktop" aria-label="مميزات التسوق">
              <div className="product-detail-benefit"><span className="product-detail-benefit-icon" aria-hidden="true">♧</span><span><strong>ضمان موثوق</strong><small>سنتين</small></span></div>
              <div className="product-detail-benefit"><span className="product-detail-benefit-icon" aria-hidden="true">⌁</span><span><strong>توصيل مجاني</strong><small>خلال 24 ساعة</small></span></div>
              <div className="product-detail-benefit"><span className="product-detail-benefit-icon" aria-hidden="true">✓</span><span><strong>متوفر بالمخزون</strong><small>اطلبه الآن</small></span></div>
              <div className="product-detail-benefit"><span className="product-detail-benefit-icon" aria-hidden="true">➜</span><span><strong>شحن سريع</strong><small>خلال 24–48 ساعة</small></span></div>
            </section>

            <div className="product-detail-order-note"><span aria-hidden="true">✓</span> يمكنك مراجعة طلبك قبل تأكيده</div>
            <div className="product-detail-actions-row">
              <button
                type="button"
                className={'product-detail-add' + (isAddAnimating ? ' is-animating' : '')}
                onClick={handleAdd}
                disabled={isAddAnimating}
                aria-busy={isAddAnimating}
              >
                {isAddAnimating ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 1.9-1.4L21 8H6" /><circle cx="10" cy="20" r="1.2" /><circle cx="18" cy="20" r="1.2" /></svg>
                )}
                <span className="product-detail-add-label">{isAddAnimating ? 'تمت الإضافة' : 'إضافة للسلة'}</span>
              </button>
            </div>
          </div>
        </div>

        <section className="product-detail-benefits product-detail-benefits-mobile" aria-label="مميزات التسوق">
          <div className="product-detail-benefit"><span className="product-detail-benefit-icon" aria-hidden="true">♧</span><span><strong>ضمان موثوق</strong><small>سنتين</small></span></div>
          <div className="product-detail-benefit"><span className="product-detail-benefit-icon" aria-hidden="true">⌁</span><span><strong>توصيل مجاني</strong><small>خلال 24 ساعة</small></span></div>
          <div className="product-detail-benefit"><span className="product-detail-benefit-icon" aria-hidden="true">✓</span><span><strong>متوفر بالمخزون</strong><small>اطلبه الآن</small></span></div>
          <div className="product-detail-benefit"><span className="product-detail-benefit-icon" aria-hidden="true">➜</span><span><strong>شحن سريع</strong><small>خلال 24–48 ساعة</small></span></div>
        </section>

        {product.description?.trim() || product.specifications.length ? (
          <section className="product-detail-description product-detail-description-mobile">
            <h2>وصف المنتج</h2>
            {product.description?.trim() ? <p>{product.description}</p> : null}
            {product.specifications.length ? (
              <div className="product-detail-description-specifications">
                <h3>تفاصيل ومميزات</h3>
                <ul>{product.specifications.map((specification) => <li key={specification}>{specification}</li>)}</ul>
              </div>
            ) : null}
          </section>
        ) : null}
      </article>
    </main>
  );
}
