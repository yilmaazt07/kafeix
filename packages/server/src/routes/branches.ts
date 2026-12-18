import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import express from 'express';
import { z } from 'zod';
import { branchSchema } from '@kafeix/shared';
import { db } from '../db/client.js';
import { branches } from '../db/schema.js';
import { requireAuth, requireBusiness, requireManager } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody } from '../http/validate.js';

export const branchRoutes = express.Router();
const activeSchema = z.object({ isActive: z.boolean() });

branchRoutes.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const rows = await db
      .select()
      .from(branches)
      .where(eq(branches.businessId, businessId))
      .orderBy(asc(branches.name));
    sendOk(res, rows);
  }),
);

branchRoutes.post(
  '/',
  requireAuth,
  requireManager,
  validateBody(branchSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof branchSchema.parse>;
    const id = randomUUID();
    await db.insert(branches).values({
      id,
      businessId,
      name: data.name,
      address: data.address ?? null,
      phone: data.phone ?? null,
      isActive: data.isActive,
    });
    const [created] = await db.select().from(branches).where(eq(branches.id, id)).limit(1);
    sendOk(res, created, 201);
  }),
);

branchRoutes.patch(
  '/:id/active',
  requireAuth,
  requireManager,
  validateBody(activeSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { isActive } = req.body as ReturnType<typeof activeSchema.parse>;
    const result = await db
      .update(branches)
      .set({ isActive })
      .where(and(eq(branches.id, req.params.id), eq(branches.businessId, businessId)));
    if (result[0].affectedRows === 0) throw Errors.notFound('Şube bulunamadı.');
    sendOk(res, { id: req.params.id, isActive });
  }),
);

branchRoutes.patch(
  '/:id',
  requireAuth,
  requireManager,
  validateBody(branchSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof branchSchema.parse>;
    const result = await db
      .update(branches)
      .set({
        name: data.name,
        address: data.address ?? null,
        phone: data.phone ?? null,
        isActive: data.isActive,
      })
      .where(and(eq(branches.id, req.params.id), eq(branches.businessId, businessId)));
    if (result[0].affectedRows === 0) throw Errors.notFound('Şube bulunamadı.');
    const [updated] = await db.select().from(branches).where(eq(branches.id, req.params.id)).limit(1);
    sendOk(res, updated);
  }),
);
