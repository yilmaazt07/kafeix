import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { and, asc, eq } from 'drizzle-orm';
import express from 'express';
import { z } from 'zod';
import { BUSINESS_ROLES, staffSchema } from '@kafeix/shared';
import { db } from '../db/client.js';
import { memberships, users } from '../db/schema.js';
import { requireAuth, requireBusiness, requireManager } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody } from '../http/validate.js';
import { audit } from '../services/audit.js';

export const staffRoutes = express.Router();

const updateSchema = z.object({
  role: z.enum(BUSINESS_ROLES).optional(),
  isActive: z.boolean().optional(),
});

staffRoutes.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const rows = await db
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        isActive: users.isActive,
        role: memberships.role,
        lastLoginAt: users.updatedAt,
      })
      .from(memberships)
      .innerJoin(users, eq(memberships.userId, users.id))
      .where(eq(memberships.businessId, businessId))
      .orderBy(asc(users.name));
    sendOk(res, rows);
  }),
);

staffRoutes.post(
  '/',
  requireAuth,
  requireManager,
  validateBody(staffSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof staffSchema.parse>;
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, data.email))
      .limit(1);
    if (existing) throw Errors.conflict('Bu e-posta ile bir kullanıcı zaten var.');

    const userId = randomUUID();
    const passwordHash = await bcrypt.hash(data.password, 12);
    await db.transaction(async (tx) => {
      await tx.insert(users).values({ id: userId, email: data.email, name: data.name, passwordHash });
      await tx.insert(memberships).values({
        id: randomUUID(),
        businessId,
        userId,
        role: data.role,
      });
    });
    await audit(req, 'invite', 'staff', userId, { role: data.role });
    sendOk(res, { id: userId, name: data.name, email: data.email, role: data.role }, 201);
  }),
);

staffRoutes.patch(
  '/:userId',
  requireAuth,
  requireManager,
  validateBody(updateSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof updateSchema.parse>;
    if (req.params.userId === req.auth?.userId && data.isActive === false) {
      throw Errors.badRequest('Kendi hesabını devre dışı bırakamazsın.');
    }

    const result = await db
      .update(memberships)
      .set({
        ...(data.role ? { role: data.role } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      })
      .where(
        and(eq(memberships.businessId, businessId), eq(memberships.userId, req.params.userId)),
      );
    if (result[0].affectedRows === 0) throw Errors.notFound('Personel bulunamadı.');

    if (data.isActive !== undefined) {
      await db.update(users).set({ isActive: data.isActive }).where(eq(users.id, req.params.userId));
    }
    await audit(req, 'update', 'staff', req.params.userId, data);
    sendOk(res, { id: req.params.userId, updated: true });
  }),
);
