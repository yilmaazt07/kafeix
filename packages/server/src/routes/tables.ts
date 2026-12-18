import { randomBytes, randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import express from 'express';
import { z } from 'zod';
import { branchQuerySchema, tableSchema } from '@kafeix/shared';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { branches, tables } from '../db/schema.js';
import { requireAuth, requireBusiness, requireManager } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody, validateQuery } from '../http/validate.js';
import { assertBranchAccess } from '../services/branches.js';

export const tableRoutes = express.Router();
const activeSchema = z.object({ isActive: z.boolean() });

function withQrUrl(row: typeof tables.$inferSelect) {
  return { ...row, qrUrl: `${config.publicBaseUrl}/m/${row.qrToken}` };
}

async function assertBranch(branchId: string, businessId: string) {
  const [branch] = await db
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.id, branchId), eq(branches.businessId, businessId)))
    .limit(1);
  if (!branch) throw Errors.badRequest('Şube bulunamadı.');
}

tableRoutes.get(
  '/',
  requireAuth,
  validateQuery(branchQuerySchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { branchId } = req.query as ReturnType<typeof branchQuerySchema.parse>;
    await assertBranchAccess(businessId, branchId);
    const rows = await db
      .select({ table: tables, branchName: branches.name })
      .from(tables)
      .innerJoin(branches, eq(tables.branchId, branches.id))
      .where(and(eq(tables.businessId, businessId), ...(branchId ? [eq(tables.branchId, branchId)] : [])))
      .orderBy(asc(tables.code));
    sendOk(res, rows.map((row) => ({ ...withQrUrl(row.table), branchName: row.branchName })));
  }),
);

tableRoutes.post(
  '/',
  requireAuth,
  requireManager,
  validateBody(tableSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof tableSchema.parse>;
    await assertBranch(data.branchId, businessId);
    const id = randomUUID();
    await db.insert(tables).values({
      id,
      businessId,
      branchId: data.branchId,
      code: data.code,
      name: data.name,
      qrToken: randomBytes(16).toString('hex'),
      isActive: data.isActive,
    });
    const [created] = await db.select().from(tables).where(eq(tables.id, id)).limit(1);
    sendOk(res, withQrUrl(created), 201);
  }),
);

tableRoutes.patch(
  '/:id/active',
  requireAuth,
  requireManager,
  validateBody(activeSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { isActive } = req.body as ReturnType<typeof activeSchema.parse>;
    const result = await db
      .update(tables)
      .set({ isActive })
      .where(and(eq(tables.id, req.params.id), eq(tables.businessId, businessId)));
    if (result[0].affectedRows === 0) throw Errors.notFound('Masa bulunamadı.');
    sendOk(res, { id: req.params.id, isActive });
  }),
);

tableRoutes.patch(
  '/:id',
  requireAuth,
  requireManager,
  validateBody(tableSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof tableSchema.parse>;
    await assertBranch(data.branchId, businessId);
    const result = await db
      .update(tables)
      .set({ branchId: data.branchId, code: data.code, name: data.name, isActive: data.isActive })
      .where(and(eq(tables.id, req.params.id), eq(tables.businessId, businessId)));
    if (result[0].affectedRows === 0) throw Errors.notFound('Masa bulunamadı.');
    const [updated] = await db.select().from(tables).where(eq(tables.id, req.params.id)).limit(1);
    sendOk(res, withQrUrl(updated));
  }),
);
