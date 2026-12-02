'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

type FooterLinkIconName = 'shipping' | 'payment-methods' | 'ordering' | 'faq' | 'privacy' | 'terms' | 'returns';

function FooterLinkIcon({ name }: { name: FooterLinkIconName }) {
  const common = { viewBox: '0 0 24 24', 'aria-hidden': true as const, focusable: false as const };
  switch (name) {
    case 'shipping':
      return <svg {...common}><path d="M3 6h11v11H3zM14 10h4l3 4v3h-7" /><circle cx="7.5" cy="18.5" r="2" /><circle cx="17.5" cy="18.5" r="2" /></svg>;
    case 'payment-methods':
      return <svg {...common}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3 10h18M7 15h4" /></svg>;
    case 'ordering':
      return <svg {...common}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3M9 13h6" /></svg>;
    case 'faq':
      return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M9.6 9a2.5 2.5 0 1 1 4.3 1.8c-1.1 1-1.9 1.3-1.9 2.7M12 17h.01" /></svg>;
    case 'privacy':
      return <svg {...common}><path d="M12 3 20 6v5c0 5-3.3 8.2-8 10-4.7-1.8-8-5-8-10V6l8-3Z" /><rect x="9" y="10" width="6" height="5" rx="1" /><path d="M10 10V8.5a2 2 0 0 1 4 0V10" /></svg>;
    case 'terms':
      return <svg {...common}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h4M9 12h6M9 16h6" /></svg>;
    case 'returns':
      return <svg {...common}><path d="M9 7 5 11l4 4M5 11h8a6 6 0 1 1-5.2 9" /><path d="M5 4v7" /></svg>;
  }
}

type FooterIcon = { imageUrl: string; linkUrl: string; label: string };

type StorePage = {
  key: string;
  title: string;
  group: 'policies' | 'customer-service';
  content: string;
  updatedAt: string | null;
};

const PAGE_LINKS = {
  policies: [
    { key: 'privacy', title: 'سياسة الخصوصية' },
    { key: 'terms', title: 'الشروط والأحكام' },
    { key: 'returns', title: 'الاستبدال والاسترجاع' }
  ],
  'customer-service': [
    { key: 'shipping', title: 'الشحن والتوصيل' },
    { key: 'payment-methods', title: 'طرق الدفع' },
    { key: 'ordering', title: 'طلب الدفع والشراء' },
    { key: 'faq', title: 'الأسئلة الشائعة' }
  ]
} as const;

const FALLBACK_TEXT: Record<string, string> = {
  privacy: 'لم تتم إضافة نص سياسة الخصوصية بعد. للاستفسار، يرجى التواصل مع خدمة العملاء.',
  terms: 'لم تتم إضافة نص الشروط والأحكام بعد. يرجى مراجعة النص المحدث قبل استخدام خدمات المتجر.',
  returns: 'لم تتم إضافة نص سياسة الاستبدال والاسترجاع بعد. يرجى التواصل مع خدمة العملاء لمعرفة الشروط المعتمدة.',
  shipping: 'لم تتم إضافة تفاصيل الشحن والتوصيل بعد. تواصل مع خدمة العملاء لتأكيد تفاصيل طلبك.',
  'payment-methods': 'لم تتم إضافة طرق الدفع بعد. تواصل مع خدمة العملاء لمعرفة الطرق المتاحة حاليًا.',
  ordering: 'لم تتم إضافة تعليمات الطلب والشراء بعد. يمكنك اختيار المنتجات وإضافتها إلى السلة ثم متابعة خطوات إتمام الطلب.',
  faq: 'لم تتم إضافة الأسئلة الشائعة بعد. أرسل استفسارك إلى خدمة العملاء وسنساعدك.'
};

function safeHttpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function safeImageUrl(value: string) {
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  return safeHttpsUrl(value);
}

export default function StoreFooter() {
  const pathname = usePathname();
  const [pages, setPages] = useState<StorePage[]>([]);
  const [projectName, setProjectName] = useState('أرض الجوال');
  const [footerIcons, setFooterIcons] = useState<FooterIcon[]>([
    { imageUrl: '', linkUrl: '', label: 'الأيقونة الأولى' },
    { imageUrl: '', linkUrl: '', label: 'الأيقونة الثانية' }
  ]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [whatsappNumber, setWhatsappNumber] = useState('201090466376');
  const [vatNumber, setVatNumber] = useState('4353454564');

  useEffect(() => {
    let alive = true;
    async function refresh() {
      try {
        const [pagesResponse, settingsResponse] = await Promise.all([
          fetch('/api/store-content', { cache: 'no-store' }),
          fetch('/api/store-settings', { cache: 'no-store' })
        ]);
        if (pagesResponse.ok) {
          const data = await pagesResponse.json() as { pages?: StorePage[] };
          if (alive && Array.isArray(data.pages)) setPages(data.pages);
        }
        if (settingsResponse.ok) {
          const data = await settingsResponse.json() as { projectName?: string; whatsappNumber?: string; vatNumber?: string; footerIcons?: FooterIcon[] };
          if (alive && typeof data.projectName === 'string' && data.projectName.trim()) setProjectName(data.projectName.trim());
          if (alive && Array.isArray(data.footerIcons)) setFooterIcons(data.footerIcons);
          if (alive && typeof data.whatsappNumber === 'string') setWhatsappNumber(data.whatsappNumber);
          if (alive && typeof data.vatNumber === 'string') setVatNumber(data.vatNumber);
        }
      } catch {
        // Keep the fallback links working if settings cannot be loaded.
      }
    }
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 30_000);
    const handleFocus = () => { void refresh(); };
    window.addEventListener('focus', handleFocus);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  useEffect(() => {
    if (!selectedKey) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedKey(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedKey]);

  const whatsappDigits = whatsappNumber.replace(/\D/g, '');
  const whatsappLink = !whatsappNumber.includes('..') && /^\d{10,15}$/.test(whatsappDigits) ? 'https://wa.me/' + whatsappDigits : 'https://wa.me/201090466376';

  const selectedPage = useMemo(() => {
    if (!selectedKey) return null;
    return pages.find((page) => page.key === selectedKey) || {
      key: selectedKey,
      title: PAGE_LINKS.policies.find((page) => page.key === selectedKey)?.title
        || PAGE_LINKS['customer-service'].find((page) => page.key === selectedKey)?.title
        || '',
      group: 'policies' as const,
      content: FALLBACK_TEXT[selectedKey] || '',
      updatedAt: null
    };
  }, [pages, selectedKey]);

  if (pathname.startsWith('/admin')) return null;

  return (
    <>
      <footer id="store-site-footer" className="store-site-footer">
        <div className="store-footer-inner container">
          <div className="store-footer-brand">
            <span className="stream-footer-mark store-footer-logo" aria-label="شعار المتجر"><svg viewBox="0 0 44 44" aria-hidden="true" focusable="false"><rect x="10" y="5" width="23" height="34" rx="5.5" fill="none" stroke="currentColor" strokeWidth="2.1"/><path d="M16 10h11M18 33h7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M35 5.5l2.2 5.2 5.2 2.2-5.2 2.2-2.2 5.2-2.2-5.2-5.2-2.2 5.2-2.2z" fill="currentColor" transform="translate(-1 0) scale(.9)"/></svg></span>
            <strong>{projectName}</strong>
            <p className="store-footer-vat">الرقم الضريبي: {vatNumber ? <bdi dir="ltr">{vatNumber}</bdi> : <span>لم يُضف رقم ضريبي</span>}</p>
            <p>متجر متخصص في الجوالات وملحقاتها، مع أقسام تساعدك على الوصول إلى المنتجات بسهولة.</p>
            <small>© {new Date().getFullYear()} المتجر. جميع الحقوق محفوظة.</small>
          </div>

          <nav className="store-footer-column" aria-label="خدمات العملاء">
            <h2>خدمات العملاء</h2>
            {PAGE_LINKS['customer-service'].map((page) => (
              <button type="button" key={page.key} onClick={() => setSelectedKey(page.key)}><span className="store-footer-link-icon" aria-hidden="true"><FooterLinkIcon name={page.key} /></span><span>{page.title}</span></button>
            ))}
          </nav>

          <nav className="store-footer-column" aria-label="السياسات">
            <h2>السياسات</h2>
            {PAGE_LINKS.policies.map((page) => (
              <button type="button" key={page.key} onClick={() => setSelectedKey(page.key)}><span className="store-footer-link-icon" aria-hidden="true"><FooterLinkIcon name={page.key} /></span><span>{page.title}</span></button>
            ))}
          </nav>

          <div className="store-footer-column store-footer-contact">
            <h2><a className="store-footer-contact-link" href={whatsappLink} target="_blank" rel="noreferrer">تواصل معنا</a></h2>
            <p>نسعد بخدمتك ومتابعة استفساراتك.</p>
          </div>

          <div className="store-footer-column store-footer-barcode">
            <div className="store-footer-barcode-items">
              <div className="store-footer-icon-slots">
                {[0, 1].map((index) => {
                  const icon = footerIcons[index] || {
                    imageUrl: '',
                    linkUrl: '',
                    label: index === 0 ? 'الأيقونة الأولى' : 'الأيقونة الثانية'
                  };
                  const imageUrl = safeImageUrl(icon.imageUrl);
                  const linkUrl = safeHttpsUrl(icon.linkUrl);
                  const label = icon.label || (index === 0 ? 'الأيقونة الأولى' : 'الأيقونة الثانية');
                  const slotContent = imageUrl
                    ? <img src={imageUrl} alt="" width={58} height={58} loading="lazy" />
                    : <span className="store-footer-icon-placeholder-mark" aria-hidden="true">+</span>;
                  return (
                    <div className="store-footer-icon-item" key={index}>
                      {imageUrl && linkUrl ? (
                        <a className="store-footer-icon-slot is-filled" href={linkUrl} target="_blank" rel="noopener noreferrer" aria-label={label}>
                          {slotContent}
                        </a>
                      ) : (
                        <span className={imageUrl ? 'store-footer-icon-slot is-filled' : 'store-footer-icon-slot is-empty'} aria-label={label}>
                          {slotContent}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="store-footer-trust container" aria-label="مميزات المتجر">
          <div className="store-footer-trust-item"><span aria-hidden="true">✓</span><strong>دفع آمن</strong></div>
          <div className="store-footer-trust-item"><span aria-hidden="true">◇</span><strong>متجر موثوق</strong></div>
          <div className="store-footer-trust-item"><span aria-hidden="true">↗</span><strong>شحن سريع</strong></div>
        </div>
      </footer>

      {selectedPage ? (
        <div className="store-page-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedKey(null);
        }}>
          <section className="store-page-modal" role="dialog" aria-modal="true" aria-labelledby="store-page-modal-title">
            <div className="store-page-modal-head">
              <div>
                <span>المتجر</span>
                <h2 id="store-page-modal-title">{selectedPage.title}</h2>
              </div>
              <button type="button" className="store-page-modal-close" aria-label="إغلاق" onClick={() => setSelectedKey(null)}>×</button>
            </div>
            <div className="store-page-modal-content">{selectedPage.content || FALLBACK_TEXT[selectedPage.key] || ''}</div>
            {selectedPage.updatedAt ? <time dateTime={selectedPage.updatedAt}>آخر تحديث: {new Date(selectedPage.updatedAt).toLocaleDateString('ar-SA')}</time> : null}
          </section>
        </div>
      ) : null}
    </>
  );
}
