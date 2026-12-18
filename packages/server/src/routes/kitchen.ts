import express from 'express';
import { branchQuerySchema, updateOrderStatusSchema, type OrderStatus } from '@kafeix/shared';
import { requireAuth, requireBusiness } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody, validateQuery } from '../http/validate.js';
import { assertBranchAccess } from '../services/branches.js';
import { audit } from '../services/audit.js';
import { openEventStream } from '../services/events.js';
import { getOrderDetail, listKitchenOrders, updateOrderStatus } from '../services/orders.js';

export const kitchenRoutes = express.Router();

kitchenRoutes.get(
  '/events',
  requireAuth,
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    openEventStream(req, res, `business:${businessId}`);
  }),
);

kitchenRoutes.get(
  '/orders',
  requireAuth,
  validateQuery(branchQuerySchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { branchId } = req.query as ReturnType<typeof branchQuerySchema.parse>;
    await assertBranchAccess(businessId, branchId);
    const orders = await listKitchenOrders(businessId, branchId);
    const now = Date.now();
    sendOk(
      res,
      orders.map((order) => ({
        ...order,
        elapsedMinutes: Math.max(0, Math.floor((now - new Date(order.createdAt).getTime()) / 60_000)),
      })),
    );
  }),
);

kitchenRoutes.patch(
  '/orders/:id/status',
  requireAuth,
  validateBody(updateOrderStatusSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { status, note } = req.body as ReturnType<typeof updateOrderStatusSchema.parse>;
    const role = req.auth?.role;
    const current = await getOrderDetail(req.params.id, businessId);

    const kitchenMove =
      (current.status === 'confirmed' && status === 'preparing') ||
      (current.status === 'preparing' && status === 'ready');
    if (role === 'kitchen' && !kitchenMove) {
      throw Errors.forbidden('Mutfak kullanıcısı bu durum değişikliğini yapamaz.');
    }
    if (!['owner', 'manager', 'kitchen'].includes(role ?? '')) {
      throw Errors.forbidden('Bu ekran için yetkin bulunmuyor.');
    }
    if (status === 'cancelled') throw Errors.forbidden('İptal işlemi siparişler ekranından yapılır.');

    const allowed: OrderStatus[] = ['confirmed', 'preparing', 'ready', 'served'];
    if (!allowed.includes(status)) throw Errors.badRequest('Geçersiz durum.');

    const updated = await updateOrderStatus(
      req.params.id,
      businessId,
      status,
      req.auth?.userId ?? null,
      note,
    );
    await audit(req, 'kitchen_status', 'order', req.params.id, {
      from: current.status,
      to: status,
    });
    sendOk(res, updated);
  }),
);
