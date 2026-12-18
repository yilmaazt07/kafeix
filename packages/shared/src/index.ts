import { z } from 'zod';

/* ------------------------------------------------------------------ *
 * Sabitler ve etiketler
 * ------------------------------------------------------------------ */

export const USER_ROLES = ['platform_admin', 'owner', 'manager', 'staff', 'kitchen'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const BUSINESS_ROLES = ['owner', 'manager', 'staff', 'kitchen'] as const;
export type BusinessRole = (typeof BUSINESS_ROLES)[number];

export const ORDER_STATUSES = [
  'new',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'completed',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_SOURCES = ['qr', 'staff', 'integration'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

export const PAYMENT_METHODS = ['cash', 'card', 'other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Nakit',
  card: 'Kart',
  other: 'Diğer',
};

export const PRODUCT_AVAILABILITY = ['available', 'sold_out', 'hidden'] as const;
export type ProductAvailability = (typeof PRODUCT_AVAILABILITY)[number];

export const ORDER_LABELS: Record<OrderStatus, string> = {
  new: 'Yeni',
  confirmed: 'Onaylandı',
  preparing: 'Hazırlanıyor',
  ready: 'Hazır',
  served: 'Servis edildi',
  completed: 'Tamamlandı',
  cancelled: 'İptal edildi',
};

export const BUSINESS_ROLE_LABELS: Record<BusinessRole, string> = {
  owner: 'Sahip',
  manager: 'Yönetici',
  staff: 'Personel',
  kitchen: 'Mutfak/Bar',
};

/** Yalnızca backend'de de doğrulanan geçerli durum geçişleri. */
export const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'cancelled'],
  served: ['completed'],
  completed: [],
  cancelled: [],
};

export function isAllowedStatusTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_STATUS_TRANSITIONS[from].includes(to);
}

/* ------------------------------------------------------------------ *
 * Para, tarih ve biçim yardımcıları
 * ------------------------------------------------------------------ */

export function parsePriceToCents(value: string): number {
  const text = value.trim();
  if (!/^\d{1,9}([.,]\d{1,3})?$/.test(text)) {
    throw new Error('Geçersiz fiyat biçimi.');
  }

  const comma = text.lastIndexOf(',');
  const dot = text.lastIndexOf('.');
  let whole = text;
  let fraction = '';

  if (comma > -1 || dot > -1) {
    const separator = Math.max(comma, dot);
    const tail = text.slice(separator + 1);
    // Üç haneli son bölüm binlik ayırıcıdır (1.250 veya 1,250).
    if (tail.length === 3) {
      whole = text.slice(0, separator).replace(/[.,]/g, '') + tail;
    } else {
      whole = text.slice(0, separator).replace(/[.,]/g, '');
      fraction = tail;
    }
  }

  return Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
}

export function formatMoney(cents: number, currency = 'TRY'): string {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatDateTime(iso: string, timeZone = 'Europe/Istanbul'): string {
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso));
}

export function formatTime(iso: string, timeZone = 'Europe/Istanbul'): string {
  return new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso));
}

/** Sipariş yaşı; mutfak ekranında bekleme süresi olarak kullanılır. */
export function elapsedMinutes(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

/* ------------------------------------------------------------------ *
 * Doğrulama şemaları (frontend ve backend ortak kullanır)
 * ------------------------------------------------------------------ */

const emailSchema = z.string().trim().toLowerCase().email('Geçerli bir e-posta gir.').max(190);
const passwordSchema = z.string().min(8, 'Şifre en az 8 karakter olmalı.').max(128);
const uuidSchema = z.string().uuid();
const priceSchema = z
  .string()
  .trim()
  .regex(/^\d{1,9}([.,]\d{1,3})?$/, 'Geçerli bir fiyat gir.');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Şifre gerekli.'),
});

export const registerSchema = z.object({
  businessName: z.string().trim().min(2, 'İşletme adı en az 2 karakter olmalı.').max(160),
  name: z.string().trim().min(2, 'Adın en az 2 karakter olmalı.').max(120),
  email: emailSchema,
  password: passwordSchema,
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Adres yalnızca küçük harf, sayı ve tire içerebilir.')
    .min(3)
    .max(80)
    .optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2, 'Kategori adı en az 2 karakter olmalı.').max(120),
  description: z.string().trim().max(300).optional().nullable(),
  branchId: uuidSchema.optional().nullable(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  isActive: z.boolean().default(true),
});

export const addonGroupSchema = z.object({
  id: uuidSchema.optional(),
  name: z.string().trim().min(1, 'Grup adı gerekli.').max(120),
  isRequired: z.boolean().default(false),
  maxSelections: z.number().int().min(1).max(20).default(1),
  addons: z
    .array(
      z.object({
        id: uuidSchema.optional(),
        name: z.string().trim().min(1, 'Ek malzeme adı gerekli.').max(120),
        priceDelta: priceSchema,
        isAvailable: z.boolean().default(true),
      }),
    )
    .max(30)
    .default([]),
});

export const productSchema = z.object({
  categoryId: uuidSchema,
  name: z.string().trim().min(2, 'Ürün adı en az 2 karakter olmalı.').max(160),
  description: z.string().trim().max(500).optional().nullable(),
  imageUrl: z
    .string()
    .trim()
    .max(512)
    .refine(
      (value) => value.startsWith('/uploads/') || /^https?:\/\/\S+$/.test(value),
      'Geçerli bir görsel bağlantısı gir.',
    )
    .optional()
    .nullable(),
  price: priceSchema,
  availability: z.enum(PRODUCT_AVAILABILITY).default('available'),
  allergens: z.string().trim().max(300).optional().nullable(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
  variants: z
    .array(
      z.object({
        id: uuidSchema.optional(),
        name: z.string().trim().min(1).max(120),
        priceDelta: priceSchema,
        isAvailable: z.boolean().default(true),
      }),
    )
    .max(20)
    .default([]),
  addonGroups: z.array(addonGroupSchema).max(10).default([]),
});

export const branchSchema = z.object({
  name: z.string().trim().min(2, 'Şube adı en az 2 karakter olmalı.').max(120),
  address: z.string().trim().max(300).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const tableSchema = z.object({
  branchId: uuidSchema,
  code: z
    .string()
    .trim()
    .min(1, 'Masa kodu gerekli.')
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/, 'Masa kodu yalnızca harf, sayı, tire ve alt çizgi içerebilir.'),
  name: z.string().trim().min(1).max(80),
  isActive: z.boolean().default(true),
});

export const orderItemSchema = z.object({
  productId: uuidSchema,
  quantity: z.number().int().min(1).max(99),
  variantName: z.string().trim().max(120).optional().nullable(),
  addons: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        priceDeltaCents: z.number().int().min(-100_000).max(100_000),
      }),
    )
    .max(20)
    .default([]),
  note: z.string().trim().max(300).optional().nullable(),
});

export const createOrderSchema = z.object({
  tableId: uuidSchema.optional().nullable(),
  customerName: z.string().trim().max(80).optional().nullable(),
  note: z.string().trim().max(500).optional().nullable(),
  items: z.array(orderItemSchema).min(1, 'Siparişe en az bir ürün ekle.').max(100),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(300).optional().nullable(),
});

export const updateOrderDiscountSchema = z.object({
  discountCents: z.number().int().min(0).max(10_000_000),
});

export const paymentSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
});

export const staffSchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(2).max(120),
  password: passwordSchema,
  role: z.enum(BUSINESS_ROLES).default('staff'),
});

export const settingsSchema = z.object({
  orderAccepting: z.boolean(),
  menuVisible: z.boolean(),
  brandColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Geçerli bir hex renk gir.')
    .optional()
    .nullable(),
});

export const businessProfileSchema = z.object({
  name: z.string().trim().min(2).max(160),
  currency: z.string().trim().length(3).toUpperCase(),
  timezone: z.string().trim().min(3).max(64),
  logoUrl: z.string().trim().url().max(512).optional().nullable(),
});

export const reportsQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-AA-GG biçiminde olmalı.'),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Tarih YYYY-AA-GG biçiminde olmalı.'),
  branchId: uuidSchema.optional(),
});

export const branchQuerySchema = z.object({
  branchId: uuidSchema.optional(),
});

/* ------------------------------------------------------------------ *
 * API sözleşmesi
 * ------------------------------------------------------------------ */

export type ApiSuccess<T> = { ok: true; data: T };
export type ApiFailure = {
  ok: false;
  error: { code: string; message: string; details?: unknown };
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  businessId: string;
  businessName: string;
  role: BusinessRole | 'platform_admin';
  currency: string;
  timezone: string;
  isPlatformAdmin: boolean;
  onboardingCompleted: boolean;
}

export interface PublicMenuAddon {
  id: string;
  name: string;
  priceDeltaCents: number;
}

export interface PublicMenuAddonGroup {
  id: string;
  name: string;
  isRequired: boolean;
  maxSelections: number;
  addons: PublicMenuAddon[];
}

export interface PublicMenuProduct {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  priceCents: number;
  availability: ProductAvailability;
  allergens: string | null;
  variants: Array<{ id: string; name: string; priceDeltaCents: number }>;
  addonGroups: PublicMenuAddonGroup[];
}

export interface PublicMenuCategory {
  id: string;
  name: string;
  products: PublicMenuProduct[];
}

export interface PublicMenu {
  businessName: string;
  brandColor: string | null;
  logoUrl: string | null;
  currency: string;
  tableCode: string;
  orderAccepting: boolean;
  categories: PublicMenuCategory[];
}

export interface OrderSummary {
  id: string;
  number: number;
  status: OrderStatus;
  source: OrderSource;
  tableCode: string | null;
  customerName: string | null;
  note: string | null;
  totalCents: number;
  itemCount: number;
  paymentMethod: PaymentMethod | null;
  paidAt: string | null;
  createdAt: string;
}

export interface OrderItemDTO {
  id: string;
  productName: string;
  variantName: string | null;
  addons: Array<{ name: string; priceDeltaCents: number }>;
  note: string | null;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface OrderHistoryEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  changedByName: string | null;
  createdAt: string;
}

export interface OrderDetail extends OrderSummary {
  subtotalCents: number;
  discountCents: number;
  items: OrderItemDTO[];
  history: OrderHistoryEntry[];
}

export type ReportRow = { label: string; orders: number; totalCents: number };

export interface ReportSummary {
  orders: number;
  cancelledOrders: number;
  totalCents: number;
  averageCents: number;
  topProducts: ReportRow[];
  byCategory: ReportRow[];
}
