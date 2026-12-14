
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Db } from 'mongodb';
import { getDb } from '@/lib/mongodb';

type TelegramSettingsDocument = {
  _id: 'telegram';
  botTokenEncrypted?: string;
  botTokenFingerprint?: string;
  webhookSecretEncrypted?: string;
  adminIds?: string[];
  webhookUrl?: string;
  botId?: number;
  botUsername?: string;
  adminLinkTokenHash?: string;
  adminLinkExpiresAt?: Date;
  adminLinkedAt?: Date;
  webhookStatus?: string;
  pendingUpdateCount?: number;
  lastWebhookError?: string;
  lastWebhookCheck?: Date;
  updatedAt?: Date;
  updatedByAdminEmail?: string;
};

export type TelegramRuntimeSettings = {
  botToken: string;
  webhookSecret: string;
  adminIds: string[];
  webhookUrl: string;
  botId?: number;
  botUsername?: string;
};

function encryptionKey() {
  // The MongoDB URI is shared by projects using the same database, so prefer it
  // as the stable Telegram encryption key. Keep ADMIN_SESSION_SECRET as legacy fallback.
  const masterSecret = process.env.MONGODB_URI || process.env.ADMIN_SESSION_SECRET || '';
  if (masterSecret.length < 32) {
    throw new Error('يلزم إعداد MONGODB_URI أو ADMIN_SESSION_SECRET ثابت بطول 32 حرفًا على الأقل لتشفير أسرار البوت.');
  }
  return createHash('sha256').update('ee:telegram-settings:v1:').update(masterSecret).digest();
}

export function encryptTelegramSecret(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), encrypted.toString('base64url')].join('.');
}

function decryptionKeys() {
  // Keep compatibility with records encrypted by either legacy key source.
  // Both projects may share the same database while their session secrets differ.
  return [...new Set([
    process.env.ADMIN_SESSION_SECRET || '',
    process.env.MONGODB_URI || ''
  ].filter((secret) => secret.length >= 32))];
}

function decryptTelegramSecret(value: string) {
  const [version, ivText, tagText, encryptedText] = value.split('.');
  if (version !== 'v1' || !ivText || !tagText || !encryptedText) {
    throw new Error('صيغة بيانات تشفير إعدادات تيليجرام غير معروفة.');
  }

  const keys = decryptionKeys();
  if (!keys.length) {
    throw new Error('مفتاح تشفير إعدادات تيليجرام غير مضبوط.');
  }

  for (const masterSecret of keys) {
    try {
      const key = createHash('sha256').update('ee:telegram-settings:v1:').update(masterSecret).digest();
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivText, 'base64url'));
      decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(encryptedText, 'base64url')),
        decipher.final()
      ]).toString('utf8');
    } catch {
      // Try the other legacy key source before reporting an authentication failure.
    }
  }

  throw new Error('تعذر فك تشفير إعدادات تيليجرام باستخدام مفاتيح المشروع المتاحة.');
}

export function normalizeTelegramAdminIds(value: unknown): string[] {
  const values = Array.isArray(value)
    ? value.map(String)
    : typeof value === 'string' ? value.split(/[,،;؛\r\n]+/) : [];
  return [...new Set(values.map((item) => item.trim()).filter((item) => /^\d{5,20}$/.test(item)))].slice(0, 30);
}

function resolveDefaultWebhookUrl() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL
    || process.env.VERCEL_PROJECT_PRODUCTION_URL
    || '';
  if (!configured) return '';
  try {
    const base = configured.startsWith('http') ? configured : 'https://' + configured;
    return new URL('/api/telegram/webhook', base).toString();
  } catch {
    return '';
  }
}

export function validateTelegramWebhookUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    if (!url.pathname.endsWith('/api/telegram/webhook') || url.search || url.hash) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export async function getTelegramBotToken(db?: Db): Promise<string> {
  const database = db || await getDb();
  const document = await database.collection<TelegramSettingsDocument>('store_settings').findOne({ _id: 'telegram' });
  return document?.botTokenEncrypted
    ? decryptTelegramSecret(document.botTokenEncrypted)
    : process.env.TELEGRAM_BOT_TOKEN || '';
}

export async function getTelegramWebhookSecret(db?: Db): Promise<string> {
  const database = db || await getDb();
  const document = await database.collection<TelegramSettingsDocument>('store_settings').findOne({ _id: 'telegram' });
  return document?.webhookSecretEncrypted
    ? decryptTelegramSecret(document.webhookSecretEncrypted)
    : process.env.TELEGRAM_WEBHOOK_SECRET || '';
}

export async function getTelegramRuntimeSettings(db?: Db): Promise<TelegramRuntimeSettings> {
  const database = db || await getDb();
  const document = await database.collection<TelegramSettingsDocument>('store_settings').findOne({ _id: 'telegram' });

  const botToken = document?.botTokenEncrypted
    ? decryptTelegramSecret(document.botTokenEncrypted)
    : process.env.TELEGRAM_BOT_TOKEN || '';

  const webhookSecret = document?.webhookSecretEncrypted
    ? decryptTelegramSecret(document.webhookSecretEncrypted)
    : process.env.TELEGRAM_WEBHOOK_SECRET || '';

  // Telegram admin identity is always learned through the one-time bot-link flow.
  // Never fall back to a fixed environment-variable ID.
  const adminIds = normalizeTelegramAdminIds(document?.adminIds);

  const webhookUrl = validateTelegramWebhookUrl(document?.webhookUrl || '')
    || validateTelegramWebhookUrl(process.env.TELEGRAM_WEBHOOK_URL || '')
    || resolveDefaultWebhookUrl();

  return {
    botToken,
    webhookSecret,
    adminIds,
    webhookUrl,
    ...(Number.isSafeInteger(document?.botId) ? { botId: document?.botId } : {}),
    ...(typeof document?.botUsername === 'string' ? { botUsername: document.botUsername } : {})
  };
}

export async function getTelegramSettingsForAdmin(db: Db) {
  const document = await db.collection<TelegramSettingsDocument>('store_settings').findOne({ _id: 'telegram' });

  // The admin screen only needs configuration status, not decrypted secrets.
  // Avoid making the whole settings page unavailable when a legacy key changed.
  const webhookUrl = validateTelegramWebhookUrl(document?.webhookUrl || '')
    || validateTelegramWebhookUrl(process.env.TELEGRAM_WEBHOOK_URL || '')
    || resolveDefaultWebhookUrl();

  return {
    botTokenConfigured: Boolean(document?.botTokenEncrypted || process.env.TELEGRAM_BOT_TOKEN),
    webhookSecretConfigured: Boolean(document?.webhookSecretEncrypted || process.env.TELEGRAM_WEBHOOK_SECRET),
    adminIds: normalizeTelegramAdminIds(document?.adminIds),
    webhookUrl,
    botId: document?.botId || null,
    botUsername: document?.botUsername || '',
    webhookStatus: document?.webhookStatus || 'unknown',
    pendingUpdateCount: Number.isFinite(document?.pendingUpdateCount) ? document?.pendingUpdateCount : null,
    lastWebhookError: document?.lastWebhookError || '',
    lastWebhookCheck: document?.lastWebhookCheck instanceof Date ? document.lastWebhookCheck.toISOString() : null
  };
}
