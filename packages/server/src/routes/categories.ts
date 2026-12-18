import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import express from 'express';
import { z } from 'zod';
import { categorySchema } from '@kafeix/shared';
import { db } from '../db/client.js';
import { branches, categories } from '../db/schema.js';
import { requireAuth, requireBusiness, requireManager } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody } from '../http/validate.js';
import { audit } from '../services/audit.js';

export const categoryRoutes = express.Router();
const activeSchema = z.object({ isActive: z.boolean() });

async function assertBranch(branchId: string | null | undefined, businessId: string) {
  if (!branchId) return;
  const [branch] = await db
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.id, branchId), eq(branches.businessId, businessId)))
    .limit(1);
  if (!branch) throw Errors.badRequest('Şube bulunamadı.');
}

categoryRoutes.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const rows = await db
      .select()
      .from(categories)
      .where(eq(categories.businessId, businessId))
      .orderBy(asc(categories.sortOrder), asc(categories.name));
    sendOk(res, rows);
  }),
);

categoryRoutes.post(
  '/',
  requireAuth,
  requireManager,
  validateBody(categorySchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof categorySchema.parse>;
    await assertBranch(data.branchId, businessId);
    const id = randomUUID();
    await db.insert(categories).values({
      id,
      businessId,
      branchId: data.branchId ?? null,
      name: data.name,
      description: data.description ?? null,
      sortOrder: data.sortOrder,
      isActive: data.isActive,
    });
    await audit(req, 'create', 'category', id);
    const [created] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
    sendOk(res, created, 201);
  }),
);

categoryRoutes.patch(
  '/:id/active',
  requireAuth,
  requireManager,
  validateBody(activeSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { isActive } = req.body as ReturnType<typeof activeSchema.parse>;
    const result = await db
      .update(categories)
      .set({ isActive })
      .where(and(eq(categories.id, req.params.id), eq(categories.businessId, businessId)));
    if (result[0].affectedRows === 0) throw Errors.notFound('Kategori bulunamadı.');
    sendOk(res, { id: req.params.id, isActive });
  }),
);

categoryRoutes.patch(
  '/:id',
  requireAuth,
  requireManager,
  validateBody(categorySchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof categorySchema.parse>;
    await assertBranch(data.branchId, businessId);
    const result = await db
      .update(categories)
      .set({
        branchId: data.branchId ?? null,
        name: data.name,
        description: data.description ?? null,
        sortOrder: data.sortOrder,
        isActive: data.isActive,
      })
      .where(and(eq(categories.id, req.params.id), eq(categories.businessId, businessId)));
    if (result[0].affectedRows === 0) throw Errors.notFound('Kategori bulunamadı.');
    const [updated] = await db.select().from(categories).where(eq(categories.id, req.params.id)).limit(1);
    sendOk(res, updated);
  }),
);
