'use client';

import { useEffect, useState } from 'react';
import type { CategoryBanner } from '@/lib/category-banners';

export default function CategoryBannerSlider({ banners }: { banners: CategoryBanner[] }) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (banners.length < 2) return;
    const timer = window.setInterval(() => setActiveIndex((current) => (current + 1) % banners.length), 6000);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  useEffect(() => {
    if (activeIndex >= banners.length) setActiveIndex(0);
  }, [activeIndex, banners.length]);

  if (!banners.length) return null;
  const active = banners[activeIndex];
  if (!active) return null;

  return (
    <section className="category-interstitial-slider container" aria-label="عروض القسم">
      <div className={`category-interstitial-frame size-${active.size || "medium"}`}>
        {banners.map((banner, index) => (
          <img
            key={banner.id}
            src={banner.imageUrl}
            alt={banner.alt}
            className={index === activeIndex ? 'is-active' : ''}
            loading="lazy"
            onError={(event) => { event.currentTarget.style.display = 'none'; }}
          />
        ))}
        {banners.length > 1 ? (
          <>
            <button type="button" className="category-interstitial-arrow is-prev" aria-label="الصورة السابقة" onClick={() => setActiveIndex((current) => (current - 1 + banners.length) % banners.length)}>›</button>
            <button type="button" className="category-interstitial-arrow is-next" aria-label="الصورة التالية" onClick={() => setActiveIndex((current) => (current + 1) % banners.length)}>‹</button>
            <div className="category-interstitial-dots">
              {banners.map((banner, index) => <button key={banner.id} type="button" className={index === activeIndex ? 'is-active' : ''} aria-label={'عرض الصورة ' + (index + 1)} onClick={() => setActiveIndex(index)} />)}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
