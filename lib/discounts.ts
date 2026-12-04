import type { Db } from 'mongodb';
import type { ObjectId } from 'mongodb';

export type DiscountLine = {
  productId: string;
  lineTotal: number;
};

type StoredDiscount = {
  _id: ObjectId;
  code: string;
  discountPercent?: number;
  discountType?: 'percentage' | 'fixed';
  discountValue?: number;
  startAt?: Date | string;
  endAt?: Date | string;
  scope: 'all' | 'products';
  productIds?: string[];
  active: boolean;
  createdAt?: Date;
};

export type DiscountQuote = {
  id: string;
  code: string;
  discountPercent: number;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  scope: 'all' | 'products';
  subtotal: number;
  eligibleSubtotal: number;
  discountAmount: number;
  total: number;
};

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function quoteForDiscount(discount: StoredDiscount, lines: DiscountLine[]): DiscountQuote | null {
  const discountType = discount.discountType === 'fixed' ? 'fixed' : 'percentage';
  const discountPercent = Number(discount.discountPercent);
  const discountValue = discountType === 'fixed' ? Number(discount.discountValue) : discountPercent;
  const now = Date.now();
  const startAt = discount.startAt ? new Date(discount.startAt).getTime() : NaN;
  const endAt = discount.endAt ? new Date(discount.endAt).getTime() : NaN;
  if (!discount.active || (discount.startAt && (!Number.isFinite(startAt) || now < startAt)) || (discount.endAt && (!Number.isFinite(endAt) || now > endAt))) return null;
  if (discountType === 'percentage' && (!Number.isInteger(discountPercent) || discountPercent < 1 || discountPercent > 99)) return null;
  if (discountType === 'fixed' && (!Number.isFinite(discountValue) || discountValue <= 0)) return null;
  if (discount.scope !== 'all' && discount.scope !== 'products') return null;

  const subtotal = roundMoney(lines.reduce((sum, line) => sum + Math.max(0, Number(line.lineTotal) || 0), 0));
  const productIds = new Set(Array.isArray(discount.productIds) ? discount.productIds.map(String) : []);
  const eligibleSubtotal = roundMoney(discount.scope === 'all'
    ? subtotal
    : lines.reduce((sum, line) => productIds.has(line.productId) ? sum + Math.max(0, Number(line.lineTotal) || 0) : sum, 0));
  if (subtotal <= 0 || eligibleSubtotal <= 0) return null;

  const discountAmount = Math.min(eligibleSubtotal, discountType === 'fixed' ? roundMoney(discountValue) : roundMoney(eligibleSubtotal * discountPercent / 100));
  return {
    id: discount._id.toHexString(),
    code: discount.code,
    discountPercent: discountType === 'percentage' ? discountPercent : 0,
    discountType,
    discountValue,
    scope: discount.scope,
    subtotal,
    eligibleSubtotal,
    discountAmount,
    total: roundMoney(subtotal - discountAmount)
  };
}

export async function findBestActiveDiscount(db: Db, lines: DiscountLine[]): Promise<DiscountQuote | null> {
  if (!lines.length) return null;
  const discounts = await db.collection<StoredDiscount>('store_discounts')
    .find({ active: true })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .toArray();

  const globalDiscount = discounts.find((discount) => discount.scope === 'all');
  if (globalDiscount) {
    const globalQuote = quoteForDiscount(globalDiscount, lines);
    if (globalQuote) return globalQuote;
  }

  let best: DiscountQuote | null = null;
  for (const discount of discounts) {
    if (discount.scope === 'all') continue;
    const quote = quoteForDiscount(discount, lines);
    if (quote && (!best || quote.discountAmount > best.discountAmount)) best = quote;
  }
  return best;
}

export async function findActiveDiscountByCode(db: Db, code: string, lines: DiscountLine[]): Promise<DiscountQuote | null> {
  const normalizedCode = code.trim().toUpperCase();
  if (!normalizedCode || !lines.length) return null;
  const discount = await db.collection<StoredDiscount>('store_discounts')
    .findOne({ code: normalizedCode, active: true });
  return discount ? quoteForDiscount(discount, lines) : null;
}

export type DiscountApplication = {
  discounts: DiscountQuote[];
  subtotal: number;
  eligibleSubtotal: number;
  discountAmount: number;
  total: number;
};

export async function findApplicableDiscounts(db: Db, lines: DiscountLine[]): Promise<DiscountApplication | null> {
  if (!lines.length) return null;
  const subtotal = roundMoney(lines.reduce((sum, line) => sum + Math.max(0, Number(line.lineTotal) || 0), 0));
  if (subtotal <= 0) return null;
  const discounts = await db.collection<StoredDiscount>('store_discounts')
    .find({ active: true })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .toArray();

  const globalDiscount = discounts.find((discount) => discount.scope === 'all' && quoteForDiscount(discount, lines));
  if (globalDiscount) {
    const quote = quoteForDiscount(globalDiscount, lines);
    if (!quote) return null;
    return { discounts: [quote], subtotal, eligibleSubtotal: subtotal, discountAmount: quote.discountAmount, total: roundMoney(subtotal - quote.discountAmount) };
  }

  const claimedProducts = new Set<string>();
  const quotes: DiscountQuote[] = [];
  for (const discount of discounts) {
    if (discount.scope !== 'products') continue;
    const productIds = new Set(Array.isArray(discount.productIds) ? discount.productIds.map(String) : []);
    const eligibleLines = lines.filter((line) => productIds.has(line.productId) && !claimedProducts.has(line.productId));
    if (!eligibleLines.length) continue;
    const quote = quoteForDiscount(discount, eligibleLines);
    if (!quote) continue;
    quotes.push(quote);
    for (const line of eligibleLines) claimedProducts.add(line.productId);
  }
  if (!quotes.length) return null;
  const eligibleSubtotal = roundMoney(quotes.reduce((sum, quote) => sum + quote.eligibleSubtotal, 0));
  const discountAmount = roundMoney(quotes.reduce((sum, quote) => sum + quote.discountAmount, 0));
  return { discounts: quotes, subtotal, eligibleSubtotal, discountAmount, total: roundMoney(subtotal - discountAmount) };
}
