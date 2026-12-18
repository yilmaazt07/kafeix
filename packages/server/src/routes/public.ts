import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  createOrderSchema,
  type PublicMenu,
  type PublicMenuAddonGroup,
  type PublicMenuCategory,
} from '@kafeix/shared';
import { db } from '../db/client.js';
import {
  businesses,
  categories,
  productAddonGroups,
  productAddons,
  productVariants,
  products,
  settings,
  tables,
} from '../db/schema.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody } from '../http/validate.js';
import { openEventStream } from '../services/events.js';
import { createOrder, getOrderDetail } from '../services/orders.js';

export const publicRoutes = express.Router();

const orderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    ok: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Çok fazla sipariş denemesi yaptın. Biraz sonra tekrar dene.' },
  },
});

async function resolveTable(token: string) {
  const [row] = await db
    .select({ table: tables, business: businesses, setting: settings })
    .from(tables)
    .innerJoin(businesses, eq(tables.businessId, businesses.id))
    .innerJoin(settings, eq(tables.businessId, settings.businessId))
    .where(eq(tables.qrToken, token))
    .limit(1);

  if (!row || !row.table.isActive) throw Errors.notFound('Bu menü bulunamadı.');
  return row;
}

publicRoutes.get(
  '/menu/:token',
  asyncRoute(async (req, res) => {
    const { table, business, setting } = await resolveTable(req.params.token);
    if (!setting.menuVisible) throw Errors.forbidden('Menü şu anda kapalı.');

    const categoryRows = await db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.businessId, business.id),
          eq(categories.isActive, true),
          // Şubeye özel kategoriler yalnızca kendi şubesinde, genel kategoriler her yerde görünür.
          or(isNull(categories.branchId), eq(categories.branchId, table.branchId)),
        ),
      )
      .orderBy(asc(categories.sortOrder), asc(categories.name));

    const categoryIds = categoryRows.map((category) => category.id);
    const productRows = categoryIds.length
      ? await db
          .select()
          .from(products)
          .where(
            and(
              eq(products.businessId, business.id),
              inArray(products.categoryId, categoryIds),
              inArray(products.availability, ['available', 'sold_out']),
            ),
          )
          .orderBy(asc(products.sortOrder), asc(products.name))
      : [];

    const productIds = productRows.map((product) => product.id);
    const variantRows = productIds.length
      ? await db.select().from(productVariants).where(inArray(productVariants.productId, productIds))
      : [];
    const variantsByProduct = new Map<string, typeof variantRows>();
    for (const variant of variantRows) {
      const list = variantsByProduct.get(variant.productId) ?? [];
      list.push(variant);
      variantsByProduct.set(variant.productId, list);
    }

    const groupRows = productIds.length
      ? await db
          .select()
          .from(productAddonGroups)
          .where(inArray(productAddonGroups.productId, productIds))
      : [];
    const groupIds = groupRows.map((group) => group.id);
    const addonRows = groupIds.length
      ? await db.select().from(productAddons).where(inArray(productAddons.groupId, groupIds))
      : [];
    const addonsByGroup = new Map<string, typeof addonRows>();
    for (const addon of addonRows) {
      const list = addonsByGroup.get(addon.groupId) ?? [];
      list.push(addon);
      addonsByGroup.set(addon.groupId, list);
    }
    const groupsByProduct = new Map<string, PublicMenuAddonGroup[]>();
    for (const group of groupRows) {
      const list = groupsByProduct.get(group.productId) ?? [];
      list.push({
        id: group.id,
        name: group.name,
        isRequired: group.isRequired,
        maxSelections: group.maxSelections,
        addons: (addonsByGroup.get(group.id) ?? [])
          .filter((addon) => addon.isAvailable)
          .map((addon) => ({
            id: addon.id,
            name: addon.name,
            priceDeltaCents: addon.priceDeltaCents,
          })),
      });
      groupsByProduct.set(group.productId, list);
    }

    const categoriesPayload: PublicMenuCategory[] = categoryRows.map((category) => ({
      id: category.id,
      name: category.name,
      products: productRows
        .filter((product) => product.categoryId === category.id)
        .map((product) => ({
          id: product.id,
          name: product.name,
          description: product.description,
          imageUrl: product.imageUrl,
          priceCents: product.priceCents,
          availability: product.availability,
          allergens: product.allergens,
          variants: (variantsByProduct.get(product.id) ?? [])
            .filter((variant) => variant.isAvailable)
            .map((variant) => ({
              id: variant.id,
              name: variant.name,
              priceDeltaCents: variant.priceDeltaCents,
            })),
          addonGroups: groupsByProduct.get(product.id) ?? [],
        })),
    }));

    const payload: PublicMenu = {
      businessName: business.name,
      brandColor: business.brandColor,
      logoUrl: business.logoUrl,
      currency: business.currency,
      tableCode: table.code,
      orderAccepting: setting.orderAccepting,
      categories: categoriesPayload,
    };
    sendOk(res, payload);
  }),
);

publicRoutes.post(
  '/orders/:token',
  orderLimiter,
  validateBody(createOrderSchema),
  asyncRoute(async (req, res) => {
    const { table, business, setting } = await resolveTable(req.params.token);
    if (!setting.orderAccepting) {
      throw Errors.forbidden('Bu işletme şu anda sipariş almıyor.');
    }

    const data = req.body as ReturnType<typeof createOrderSchema.parse>;
    const headerKey = req.headers['idempotency-key'];
    const idempotencyKey =
      typeof headerKey === 'string' && headerKey.length > 0 && headerKey.length <= 100
        ? headerKey
        : randomUUID();

    const order = await createOrder({
      businessId: business.id,
      branchId: table.branchId,
      tableId: table.id,
      source: 'qr',
      customerName: data.customerName ?? null,
      note: data.note ?? null,
      items: data.items,
      idempotencyKey,
    });
    sendOk(res, { id: order.id, number: order.number, status: order.status }, 201);
  }),
);

publicRoutes.get(
  '/orders/:token/:orderId',
  asyncRoute(async (req, res) => {
    const { table, business } = await resolveTable(req.params.token);
    const order = await getOrderDetail(req.params.orderId, business.id);
    if (order.tableCode !== table.code) throw Errors.notFound('Sipariş bulunamadı.');
    sendOk(res, {
      id: order.id,
      number: order.number,
      status: order.status,
      totalCents: order.totalCents,
      createdAt: order.createdAt,
    });
  }),
);

publicRoutes.get(
  '/orders/:token/:orderId/events',
  asyncRoute(async (req, res) => {
    const { table, business } = await resolveTable(req.params.token);
    const order = await getOrderDetail(req.params.orderId, business.id);
    if (order.tableCode !== table.code) throw Errors.notFound('Sipariş bulunamadı.');
    openEventStream(req, res, `order:${order.id}`);
  }),
);
