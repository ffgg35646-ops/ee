export type CustomerContactField = {
  id: string;
  label: string;
  required: boolean;
};

export const DEFAULT_CUSTOMER_CONTACT_FIELDS: CustomerContactField[] = [
  { id: 'fullName', label: 'الاسم بالكامل', required: true },
  { id: 'phone', label: 'رقم الجوال 05XXXXXXXX', required: true },
  { id: 'idNumber', label: 'رقم الهوية / الإقامة (10 أرقام)', required: true }
];

const REQUIRED_CONTACT_FIELDS = ['fullName', 'phone'] as const;

export function normalizeCustomerContactFields(value: unknown): CustomerContactField[] {
  if (!Array.isArray(value)) return DEFAULT_CUSTOMER_CONTACT_FIELDS.map((field) => ({ ...field }));

  const seen = new Set<string>();
  const parsed: CustomerContactField[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const label = typeof row.label === 'string' ? row.label.trim().slice(0, 80) : '';
    if (!/^[a-z][a-z0-9_-]{0,63}$/i.test(id) || id.toLowerCase() === 'email' || !label || seen.has(id)) continue;
    seen.add(id);
    parsed.push({
      id,
      label,
      required: REQUIRED_CONTACT_FIELDS.includes(id as (typeof REQUIRED_CONTACT_FIELDS)[number]) || row.required === true
    });
  }

  const requiredFields = DEFAULT_CUSTOMER_CONTACT_FIELDS
    .filter((field) => REQUIRED_CONTACT_FIELDS.includes(field.id as (typeof REQUIRED_CONTACT_FIELDS)[number]))
    .map((fallback) => parsed.find((field) => field.id === fallback.id) || { ...fallback });

  return [...requiredFields, ...parsed.filter((field) => !REQUIRED_CONTACT_FIELDS.includes(field.id as (typeof REQUIRED_CONTACT_FIELDS)[number]))]
    .slice(0, 20);
}
