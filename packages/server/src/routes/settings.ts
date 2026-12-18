import { and, eq } from 'drizzle-orm';
import express from 'express';
import { businessProfileSchema, settingsSchema } from '@kafeix/shared';
import { db } from '../db/client.js';
import { businesses, settings } from '../db/schema.js';
import { requireAuth, requireBusiness, requireManager } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody } from '../http/validate.js';
import { audit } from '../services/audit.js';

export const settingRoutes = express.Router();

settingRoutes.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const [row] = await db
      .select({ business: businesses, setting: settings })
      .from(businesses)
      .innerJoin(settings, eq(businesses.id, settings.businessId))
      .where(eq(businesses.id, businessId))
      .limit(1);
    if (!row) throw Errors.notFound('İşletme ayarları bulunamadı.');
    sendOk(res, {
      name: row.business.name,
      slug: row.business.slug,
      currency: row.business.currency,
      timezone: row.business.timezone,
      logoUrl: row.business.logoUrl,
      brandColor: row.business.brandColor,
      orderAccepting: row.setting.orderAccepting,
      menuVisible: row.setting.menuVisible,
    });
  }),
);

settingRoutes.patch(
  '/preferences',
  requireAuth,
  requireManager,
  validateBody(settingsSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof settingsSchema.parse>;

    await db
      .update(settings)
      .set({ orderAccepting: data.orderAccepting, menuVisible: data.menuVisible })
      .where(eq(settings.businessId, businessId));
    await db
      .update(businesses)
      .set({ brandColor: data.brandColor ?? null })
      .where(eq(businesses.id, businessId));
    await audit(req, 'update', 'settings', businessId);
    sendOk(res, { ...data });
  }),
);

settingRoutes.patch(
  '/profile',
  requireAuth,
  requireManager,
  validateBody(businessProfileSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof businessProfileSchema.parse>;
    await db
      .update(businesses)
      .set({
        name: data.name,
        currency: data.currency,
        timezone: data.timezone,
        logoUrl: data.logoUrl ?? null,
      })
      .where(and(eq(businesses.id, businessId)));
    await audit(req, 'update', 'business', businessId);
    sendOk(res, { updated: true });
  }),
);
