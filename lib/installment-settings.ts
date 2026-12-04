import type { Db } from 'mongodb';

export type InstallmentSettings = {
  enabled: boolean;
  months: number[];
  downPayments: number[];
  maxCartProducts: number | null;
};

export const DEFAULT_INSTALLMENT_SETTINGS: InstallmentSettings = {
  enabled: true,
  months: [3, 6, 10, 12, 24],
  downPayments: [500, 750, 1000, 1500, 2000],
  maxCartProducts: 2
};

function normalizeOptions(value: unknown, fallback: number[], maximum: number) {
  if (!Array.isArray(value)) return [...fallback];
  return [...new Set(value
    .map((item) => typeof item === 'number' ? item : Number(item))
    .filter((item) => Number.isInteger(item) && item >= 1 && item <= maximum))]
    .sort((a, b) => a - b);
}

export async function getInstallmentSettings(db: Db): Promise<InstallmentSettings> {
  const collection = db.collection<{ _id: string; enabled?: boolean; months?: unknown; downPayments?: unknown; [key: string]: unknown }>('store_settings');

  // Migrate the previous code defaults into MongoDB once, so the database becomes
  // the source of truth before admins start managing installment options.
  await collection.updateOne(
    { _id: 'installment' },
    {
      $setOnInsert: {
        ...DEFAULT_INSTALLMENT_SETTINGS,
        createdAt: new Date(),
        updatedAt: new Date(),
        source: 'initial-installment-settings-migration'
      }
    },
    { upsert: true }
  );

  const saved = await collection.findOne({ _id: 'installment' });
  const maxCartProducts = saved?.maxCartProducts === null ? null : Number(saved?.maxCartProducts);
  return {
    enabled: typeof saved?.enabled === 'boolean' ? saved.enabled : DEFAULT_INSTALLMENT_SETTINGS.enabled,
    months: normalizeOptions(saved?.months, [...DEFAULT_INSTALLMENT_SETTINGS.months], 120),
    downPayments: normalizeOptions(saved?.downPayments, [...DEFAULT_INSTALLMENT_SETTINGS.downPayments], 100000000),
    maxCartProducts: maxCartProducts === null
      ? null
      : Number.isInteger(maxCartProducts) && maxCartProducts >= 1 && maxCartProducts <= 100
        ? maxCartProducts
        : DEFAULT_INSTALLMENT_SETTINGS.maxCartProducts
  };
}
