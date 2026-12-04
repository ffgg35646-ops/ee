export const STORE_THEME_FIELDS = [
  { key: 'storeBackground', label: 'خلفية المتجر', description: 'الخلفية العامة لصفحات المتجر.' },
  { key: 'sectionBackground', label: 'خلفية الأقسام', description: 'المساحات والأقسام ذات الخلفية الفاتحة.' },
  { key: 'primaryColor', label: 'اللون الأساسي', description: 'الأزرار والعناصر التفاعلية الرئيسية.' },
  { key: 'primaryHover', label: 'لون التفاعل', description: 'لون الأزرار والعناصر عند المرور عليها.' },
  { key: 'headingColor', label: 'لون العناوين', description: 'العناوين الرئيسية داخل واجهة العميل.' },
  { key: 'textColor', label: 'لون النصوص', description: 'النصوص الأساسية في صفحات المتجر.' },
  { key: 'mutedColor', label: 'لون النصوص الثانوية', description: 'الوصف والمعلومات الأقل بروزًا.' },
  { key: 'borderColor', label: 'لون الحدود والفواصل', description: 'حدود الحقول والفواصل وعناصر الواجهة.' },
  { key: 'footerBackground', label: 'خلفية الفوتر', description: 'الخلفية الرئيسية لأسفل صفحات المتجر.' },
  { key: 'footerText', label: 'لون نص الفوتر', description: 'النصوص والروابط داخل الفوتر.' },
  { key: 'cartButtonStart', label: 'زر أضف للسلة — بداية التدرج', description: 'اللون الأول لخلفية زر أضف للسلة.' },
  { key: 'cartButtonMiddle', label: 'زر أضف للسلة — وسط التدرج', description: 'اللون الأوسط لخلفية زر أضف للسلة.' },
  { key: 'cartButtonEnd', label: 'زر أضف للسلة — نهاية التدرج', description: 'اللون الأخير لخلفية زر أضف للسلة.' },
  { key: 'cartButtonText', label: 'لون نص وأيقونة زر أضف للسلة', description: 'لون الكتابة وأيقونة عربة التسوق.' },
  { key: 'cartButtonBorder', label: 'لون إطار زر أضف للسلة', description: 'لون الإطار والحافة السفلية للزر.' },
  { key: 'categoryCardStart', label: 'بطاقات الأقسام — بداية التدرج', description: 'اللون الأول لخلفية بطاقات الأقسام وزر جميع الأقسام.' },
  { key: 'categoryCardMiddle', label: 'بطاقات الأقسام — وسط التدرج', description: 'اللون الأوسط لخلفية بطاقات الأقسام وزر جميع الأقسام.' },
  { key: 'categoryCardEnd', label: 'بطاقات الأقسام — نهاية التدرج', description: 'اللون الأخير لخلفية بطاقات الأقسام وزر جميع الأقسام.' },
  { key: 'categoryText', label: 'لون نص الأقسام وزر جميع الأقسام', description: 'يتغير معه نص الأقسام وكلمة جميع الأقسام أعلى الصفحة.' },
  { key: 'categoryBorder', label: 'لون إطار بطاقات الأقسام', description: 'لون حدود بطاقات الأقسام وزر جميع الأقسام.' },
  { key: 'accentStart', label: 'باقي العناصر الزرقاء — بداية التدرج', description: 'اللون الأول للأزرار والعناصر الزرقاء في تفاصيل المنتج والتقسيط والتنقل.' },
  { key: 'accentMiddle', label: 'باقي العناصر الزرقاء — وسط التدرج', description: 'اللون الأوسط لتدرجات العناصر الزرقاء وخلفيات التحديد.' },
  { key: 'accentEnd', label: 'باقي العناصر الزرقاء — نهاية التدرج', description: 'اللون الأخير للتدرجات وحدود العناصر الزرقاء.' },
  { key: 'accentText', label: 'لون نص وأيقونات العناصر الزرقاء', description: 'لون النصوص والأيقونات فوق خلفيات العناصر الزرقاء.' },
  { key: 'accentBorder', label: 'لون إطار العناصر الزرقاء', description: 'لون حدود الأزرار والعناصر الزرقاء.' }
] as const;

export type StoreThemeKey = typeof STORE_THEME_FIELDS[number]['key'];
export type StoreThemeColors = Record<StoreThemeKey, string>;

export const DEFAULT_STORE_THEME: StoreThemeColors = {
  storeBackground: '#FFFFFF',
  sectionBackground: '#F7F8FA',
  primaryColor: '#26313D',
  primaryHover: '#111827',
  headingColor: '#17212D',
  textColor: '#4B5563',
  mutedColor: '#818B98',
  borderColor: '#E5E8ED',
  footerBackground: '#07549A',
  footerText: '#FFFFFF',
  cartButtonStart: '#8FD8FF',
  cartButtonMiddle: '#56C9F2',
  cartButtonEnd: '#35B9E8',
  cartButtonText: '#073B59',
  cartButtonBorder: '#0B638E',
  categoryCardStart: '#FFFFFF',
  categoryCardMiddle: '#EFF6FD',
  categoryCardEnd: '#DCE9F6',
  categoryText: '#112F4A',
  categoryBorder: '#84A4C2',
  accentStart: '#8FD8FF',
  accentMiddle: '#56C9F2',
  accentEnd: '#35B9E8',
  accentText: '#073B59',
  accentBorder: '#0B638E'
};

export function isStoreThemeColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function normalizeStoreTheme(value: unknown): StoreThemeColors {
  const source = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

  return Object.fromEntries(STORE_THEME_FIELDS.map(({ key }) => [
    key,
    isStoreThemeColor(source[key]) ? source[key].toUpperCase() : DEFAULT_STORE_THEME[key]
  ])) as StoreThemeColors;
}


export function storeThemeCssVariables(theme: StoreThemeColors): Record<string, string> {
  return {
    '--store-background': theme.storeBackground,
    '--store-section-background': theme.sectionBackground,
    '--store-primary': theme.primaryColor,
    '--store-primary-hover': theme.primaryHover,
    '--store-heading': theme.headingColor,
    '--store-text': theme.textColor,
    '--store-muted': theme.mutedColor,
    '--store-border': theme.borderColor,
    '--store-footer-background': theme.footerBackground,
    '--store-footer-text': theme.footerText,
    '--store-cart-button-start': theme.cartButtonStart,
    '--store-cart-button-middle': theme.cartButtonMiddle,
    '--store-cart-button-end': theme.cartButtonEnd,
    '--store-cart-button-text': theme.cartButtonText,
    '--store-cart-button-border': theme.cartButtonBorder,
    '--store-category-card-start': theme.categoryCardStart,
    '--store-category-card-middle': theme.categoryCardMiddle,
    '--store-category-card-end': theme.categoryCardEnd,
    '--store-category-text': theme.categoryText,
    '--store-category-border': theme.categoryBorder,
    '--store-accent-start': theme.accentStart,
    '--store-accent-middle': theme.accentMiddle,
    '--store-accent-end': theme.accentEnd,
    '--store-accent-text': theme.accentText,
    '--store-accent-border': theme.accentBorder
  };
}
