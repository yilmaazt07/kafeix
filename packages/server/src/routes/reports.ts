import { and, eq, gte, lte, ne } from 'drizzle-orm';
import express from 'express';
import { formatMoney, reportsQuerySchema, type ReportRow, type ReportSummary } from '@kafeix/shared';
import { db } from '../db/client.js';
import { categories, orderItems, orders, products } from '../db/schema.js';
import { requireAuth, requireBusiness } from '../http/auth.js';
import { asyncRoute } from '../http/errors.js';
import { validateQuery } from '../http/validate.js';
import { assertBranchAccess } from '../services/branches.js';

export const reportRoutes = express.Router();

type Range = { from: string; to: string; branchId?: string };

async function buildReport(businessId: string, range: Range): Promise<ReportSummary> {
  const from = new Date(`${range.from}T00:00:00Z`);
  const to = new Date(`${range.to}T23:59:59Z`);
  const orderConditions = [
    eq(orders.businessId, businessId),
    gte(orders.createdAt, from),
    lte(orders.createdAt, to),
  ];
  if (range.branchId) orderConditions.push(eq(orders.branchId, range.branchId));

  const orderRows = await db
    .select()
    .from(orders)
    .where(and(...orderConditions));

  const activeOrders = orderRows.filter((order) => order.status !== 'cancelled');
  const totalCents = activeOrders.reduce((sum, order) => sum + order.totalCents, 0);

  const itemRows = await db
    .select({
      name: orderItems.productName,
      quantity: orderItems.quantity,
      lineTotalCents: orderItems.lineTotalCents,
      categoryName: categories.name,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .leftJoin(products, eq(orderItems.productId, products.id))
    .leftJoin(categories, eq(products.categoryId, categories.id))
    .where(
      and(
        eq(orders.businessId, businessId),
        gte(orders.createdAt, from),
        lte(orders.createdAt, to),
        ne(orders.status, 'cancelled'),
        ...(range.branchId ? [eq(orders.branchId, range.branchId)] : []),
      ),
    );

  const productMap = new Map<string, ReportRow>();
  const categoryMap = new Map<string, ReportRow>();
  for (const item of itemRows) {
    const product = productMap.get(item.name) ?? { label: item.name, orders: 0, totalCents: 0 };
    product.orders += item.quantity;
    product.totalCents += item.lineTotalCents;
    productMap.set(item.name, product);

    const label = item.categoryName ?? 'Kategorisiz';
    const category = categoryMap.get(label) ?? { label, orders: 0, totalCents: 0 };
    category.orders += item.quantity;
    category.totalCents += item.lineTotalCents;
    categoryMap.set(label, category);
  }

  return {
    orders: activeOrders.length,
    cancelledOrders: orderRows.length - activeOrders.length,
    totalCents,
    averageCents: activeOrders.length ? Math.round(totalCents / activeOrders.length) : 0,
    topProducts: [...productMap.values()].sort((a, b) => b.totalCents - a.totalCents).slice(0, 10),
    byCategory: [...categoryMap.values()].sort((a, b) => b.totalCents - a.totalCents),
  };
}

reportRoutes.get(
  '/summary',
  requireAuth,
  validateQuery(reportsQuerySchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const range = req.query as ReturnType<typeof reportsQuerySchema.parse>;
    await assertBranchAccess(businessId, range.branchId);
    res.json({ ok: true, data: await buildReport(businessId, range) });
  }),
);

reportRoutes.get(
  '/export.csv',
  requireAuth,
  validateQuery(reportsQuerySchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const range = req.query as ReturnType<typeof reportsQuerySchema.parse>;
    await assertBranchAccess(businessId, range.branchId);
    const report = await buildReport(businessId, range);

    const escape = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const lines = [
      ['Kategori', 'Ürün', 'Adet', 'Toplam'].map(escape).join(','),
      ...report.topProducts.map((row) =>
        ['', row.label, row.orders, formatMoney(row.totalCents)].map(escape).join(','),
      ),
      ...report.byCategory.map((row) =>
        [row.label, '', row.orders, formatMoney(row.totalCents)].map(escape).join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="kafeix-rapor.csv"');
    res.send(`\uFEFF${lines.join('\r\n')}`);
  }),
);
