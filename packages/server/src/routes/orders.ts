import { and, eq } from 'drizzle-orm';
import express from 'express';
import { z } from 'zod';
import {
  branchQuerySchema,
  createOrderSchema,
  ORDER_STATUSES,
  paymentSchema,
  updateOrderDiscountSchema,
  updateOrderStatusSchema,
} from '@kafeix/shared';
import { db } from '../db/client.js';
import { tables } from '../db/schema.js';
import { requireAuth, requireBusiness, requireManager } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody, validateQuery } from '../http/validate.js';
import { assertBranchAccess } from '../services/branches.js';
import { audit } from '../services/audit.js';
import {
  createOrder,
  getOrderDetail,
  listOrders,
  payOrder,
  updateOrderDiscount,
  updateOrderStatus,
} from '../services/orders.js';

export const orderRoutes = express.Router();

const listQuerySchema = branchQuerySchema.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(300).optional(),
});

orderRoutes.get(
  '/',
  requireAuth,
  validateQuery(listQuerySchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const query = req.query as ReturnType<typeof listQuerySchema.parse>;
    await assertBranchAccess(businessId, query.branchId);
    sendOk(res, await listOrders(businessId, query));
  }),
);

orderRoutes.get(
  '/:id',
  requireAuth,
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    sendOk(res, await getOrderDetail(req.params.id, businessId));
  }),
);

orderRoutes.post(
  '/',
  requireAuth,
  validateBody(createOrderSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof createOrderSchema.parse>;

    let branchId: string | null = null;
    if (data.tableId) {
      const [table] = await db
        .select()
        .from(tables)
        .where(and(eq(tables.id, data.tableId), eq(tables.businessId, businessId)))
        .limit(1);
      if (!table) throw Errors.notFound('Masa bulunamadı.');
      branchId = table.branchId;
    }

    const order = await createOrder({
      businessId,
      branchId,
      tableId: data.tableId ?? null,
      source: 'staff',
      createdByUserId: req.auth?.userId ?? null,
      customerName: data.customerName ?? null,
      note: data.note ?? null,
      items: data.items,
    });
    await audit(req, 'create', 'order', order.id);
    sendOk(res, order, 201);
  }),
);

orderRoutes.patch(
  '/:id/discount',
  requireAuth,
  requireManager,
  validateBody(updateOrderDiscountSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { discountCents } = req.body as ReturnType<typeof updateOrderDiscountSchema.parse>;
    const updated = await updateOrderDiscount(req.params.id, businessId, discountCents);
    await audit(req, 'discount', 'order', req.params.id, { discountCents });
    sendOk(res, updated);
  }),
);

orderRoutes.post(
  '/:id/payment',
  requireAuth,
  validateBody(paymentSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    if (req.auth?.role === 'kitchen') {
      throw Errors.forbidden('Mutfak kullanıcısı ödeme alamaz.');
    }
    const { method } = req.body as ReturnType<typeof paymentSchema.parse>;
    const updated = await payOrder(req.params.id, businessId, method, req.auth?.userId ?? null);
    await audit(req, 'payment', 'order', req.params.id, { method });
    sendOk(res, updated);
  }),
);

orderRoutes.patch(
  '/:id/status',
  requireAuth,
  validateBody(updateOrderStatusSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { status, note } = req.body as ReturnType<typeof updateOrderStatusSchema.parse>;
    const current = await getOrderDetail(req.params.id, businessId);
    const role = req.auth?.role;

    if (role === 'kitchen' && !(current.status === 'preparing' && status === 'ready')) {
      throw Errors.forbidden('Mutfak kullanıcısı yalnızca hazırlanıyor siparişleri hazıra alabilir.');
    }
    if (status === 'cancelled' && role !== 'owner' && role !== 'manager') {
      throw Errors.forbidden('Siparişi yalnızca yönetici iptal edebilir.');
    }
    if (role === 'staff' && !['confirmed', 'served', 'completed'].includes(status)) {
      throw Errors.forbidden('Bu durum değişikliği için yetkin bulunmuyor.');
    }

    const updated = await updateOrderStatus(
      req.params.id,
      businessId,
      status,
      req.auth?.userId ?? null,
      note,
    );
    await audit(req, 'status_change', 'order', req.params.id, {
      from: current.status,
      to: status,
    });
    sendOk(res, updated);
  }),
);
