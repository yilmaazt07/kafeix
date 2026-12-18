import {
  boolean,
  char,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';
import {
  BUSINESS_ROLES,
  ORDER_SOURCES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PRODUCT_AVAILABILITY,
  type BusinessRole,
  type OrderSource,
  type OrderStatus,
  type PaymentMethod,
  type ProductAvailability,
} from '@kafeix/shared';

const timestamps = {
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
};

export const businesses = mysqlTable(
  'businesses',
  {
    id: char('id', { length: 36 }).primaryKey(),
    name: varchar('name', { length: 160 }).notNull(),
    slug: varchar('slug', { length: 120 }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('TRY'),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Europe/Istanbul'),
    logoUrl: varchar('logo_url', { length: 512 }),
    brandColor: varchar('brand_color', { length: 16 }),
    ...timestamps,
  },
  (table) => [uniqueIndex('uq_businesses_slug').on(table.slug)],
);

export const users = mysqlTable(
  'users',
  {
    id: char('id', { length: 36 }).primaryKey(),
    email: varchar('email', { length: 190 }).notNull(),
    passwordHash: varchar('password_hash', { length: 255 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (table) => [uniqueIndex('uq_users_email').on(table.email)],
);

export const memberships = mysqlTable(
  'business_memberships',
  {
    id: char('id', { length: 36 }).primaryKey(),
    businessId: char('business_id', { length: 36 }).notNull(),
    userId: char('user_id', { length: 36 }).notNull(),
    role: mysqlEnum('role', [...BUSINESS_ROLES]).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_memberships_business_user').on(table.businessId, table.userId),
    index('idx_memberships_user').on(table.userId),
  ],
);

export const branches = mysqlTable(
  'branches',
  {
    id: char('id', { length: 36 }).primaryKey(),
    businessId: char('business_id', { length: 36 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    address: varchar('address', { length: 300 }),
    phone: varchar('phone', { length: 40 }),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (table) => [index('idx_branches_business').on(table.businessId)],
);

export const categories = mysqlTable(
  'categories',
  {
    id: char('id', { length: 36 }).primaryKey(),
    businessId: char('business_id', { length: 36 }).notNull(),
    branchId: char('branch_id', { length: 36 }),
    name: varchar('name', { length: 120 }).notNull(),
    description: varchar('description', { length: 300 }),
    sortOrder: int('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (table) => [index('idx_categories_business').on(table.businessId)],
);

export const products = mysqlTable(
  'products',
  {
    id: char('id', { length: 36 }).primaryKey(),
    businessId: char('business_id', { length: 36 }).notNull(),
    categoryId: char('category_id', { length: 36 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    description: varchar('description', { length: 500 }),
    imageUrl: varchar('image_url', { length: 512 }),
    priceCents: int('price_cents').notNull(),
    availability: mysqlEnum('availability', [...PRODUCT_AVAILABILITY])
      .notNull()
      .default('available')
      .$type<ProductAvailability>(),
    allergens: varchar('allergens', { length: 300 }),
    sortOrder: int('sort_order').notNull().default(0),
    ...timestamps,
  },
  (table) => [
    index('idx_products_business').on(table.businessId),
    index('idx_products_category').on(table.categoryId),
  ],
);

export const productVariants = mysqlTable(
  'product_variants',
  {
    id: char('id', { length: 36 }).primaryKey(),
    productId: char('product_id', { length: 36 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    priceDeltaCents: int('price_delta_cents').notNull().default(0),
    isAvailable: boolean('is_available').notNull().default(true),
  },
  (table) => [index('idx_variants_product').on(table.productId)],
);

export const productAddonGroups = mysqlTable(
  'product_addon_groups',
  {
    id: char('id', { length: 36 }).primaryKey(),
    productId: char('product_id', { length: 36 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    isRequired: boolean('is_required').notNull().default(false),
    maxSelections: int('max_selections').notNull().default(1),
  },
  (table) => [index('idx_addon_groups_product').on(table.productId)],
);

export const productAddons = mysqlTable(
  'product_addons',
  {
    id: char('id', { length: 36 }).primaryKey(),
    groupId: char('group_id', { length: 36 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    priceDeltaCents: int('price_delta_cents').notNull().default(0),
    isAvailable: boolean('is_available').notNull().default(true),
  },
  (table) => [index('idx_addons_group').on(table.groupId)],
);

export const tables = mysqlTable(
  'tables',
  {
    id: char('id', { length: 36 }).primaryKey(),
    businessId: char('business_id', { length: 36 }).notNull(),
    branchId: char('branch_id', { length: 36 }).notNull(),
    code: varchar('code', { length: 24 }).notNull(),
    name: varchar('name', { length: 80 }).notNull(),
    qrToken: char('qr_token', { length: 32 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('uq_tables_qr_token').on(table.qrToken),
    uniqueIndex('uq_tables_code').on(table.businessId, table.branchId, table.code),
    index('idx_tables_business').on(table.businessId),
  ],
);

export const orders = mysqlTable(
  'orders',
  {
    id: char('id', { length: 36 }).primaryKey(),
    seq: int('seq').notNull().autoincrement(),
    businessId: char('business_id', { length: 36 }).notNull(),
    branchId: char('branch_id', { length: 36 }),
    tableId: char('table_id', { length: 36 }),
    source: mysqlEnum('source', [...ORDER_SOURCES]).notNull().$type<OrderSource>(),
    status: mysqlEnum('status', [...ORDER_STATUSES]).notNull().default('new').$type<OrderStatus>(),
    subtotalCents: int('subtotal_cents').notNull(),
    discountCents: int('discount_cents').notNull().default(0),
    totalCents: int('total_cents').notNull(),
    paymentMethod: mysqlEnum('payment_method', [...PAYMENT_METHODS]).$type<PaymentMethod>(),
    paidAt: timestamp('paid_at'),
    customerName: varchar('customer_name', { length: 80 }),
    note: varchar('note', { length: 500 }),
    createdByUserId: char('created_by_user_id', { length: 36 }),
    idempotencyKey: varchar('idempotency_key', { length: 100 }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('uq_orders_idempotency').on(table.businessId, table.idempotencyKey),
    index('idx_orders_business_status').on(table.businessId, table.status, table.createdAt),
    index('idx_orders_table').on(table.tableId),
  ],
);

export const orderItems = mysqlTable(
  'order_items',
  {
    id: char('id', { length: 36 }).primaryKey(),
    orderId: char('order_id', { length: 36 }).notNull(),
    productId: char('product_id', { length: 36 }),
    productName: varchar('product_name', { length: 160 }).notNull(),
    variantName: varchar('variant_name', { length: 120 }),
    addons: json('addons').$type<Array<{ name: string; priceDeltaCents: number }>>().notNull(),
    note: varchar('note', { length: 300 }),
    quantity: int('quantity').notNull(),
    unitPriceCents: int('unit_price_cents').notNull(),
    lineTotalCents: int('line_total_cents').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('idx_order_items_order').on(table.orderId)],
);

export const orderStatusHistory = mysqlTable(
  'order_status_history',
  {
    id: char('id', { length: 36 }).primaryKey(),
    orderId: char('order_id', { length: 36 }).notNull(),
    fromStatus: mysqlEnum('from_status', [...ORDER_STATUSES]).$type<OrderStatus>(),
    toStatus: mysqlEnum('to_status', [...ORDER_STATUSES]).notNull().$type<OrderStatus>(),
    changedByUserId: char('changed_by_user_id', { length: 36 }),
    note: varchar('note', { length: 300 }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('idx_status_history_order').on(table.orderId)],
);

export const settings = mysqlTable('settings', {
  businessId: char('business_id', { length: 36 }).primaryKey(),
  orderAccepting: boolean('order_accepting').notNull().default(true),
  menuVisible: boolean('menu_visible').notNull().default(true),
  ...timestamps,
});

export const auditLogs = mysqlTable(
  'audit_logs',
  {
    id: char('id', { length: 36 }).primaryKey(),
    businessId: char('business_id', { length: 36 }),
    actorUserId: char('actor_user_id', { length: 36 }),
    action: varchar('action', { length: 80 }).notNull(),
    entity: varchar('entity', { length: 60 }).notNull(),
    entityId: varchar('entity_id', { length: 60 }),
    metadata: json('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [index('idx_audit_business').on(table.businessId, table.createdAt)],
);

export type Business = typeof businesses.$inferSelect;
export type User = typeof users.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Table = typeof tables.$inferSelect;
export type Order = typeof orders.$inferSelect;
