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
  { key: 'footerText', label: 'لون نص الفوتر', description: 'النصوص والروابط داخل الفوتر.' }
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
  footerText: '#FFFFFF'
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
