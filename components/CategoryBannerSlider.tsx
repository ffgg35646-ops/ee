'use client';

import { useEffect, useState } from 'react';
import type { CategoryBanner } from '@/lib/category-banners';

export default function CategoryBannerSlider({ banners }: { banners: CategoryBanner[] }) {
  const [activeIndex, setActiveIndex] = useState(0);

  // Rotate banners automatically; no manual arrows or slide selectors.
  useEffect(() => {
    if (banners.length < 2) return;
    const timer = window.setInterval(
      () => setActiveIndex((current) => (current + 1) % banners.length),
      6000
    );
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
            loading={index === activeIndex ? 'eager' : 'lazy'}
            onError={(event) => { event.currentTarget.style.display = 'none'; }}
          />
        ))}
      </div>
    </section>
  );
}
