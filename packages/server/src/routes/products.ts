import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import express from 'express';
import { z } from 'zod';
import { parsePriceToCents, PRODUCT_AVAILABILITY, productSchema } from '@kafeix/shared';
import { db } from '../db/client.js';
import {
  categories,
  productAddonGroups,
  productAddons,
  productVariants,
  products,
} from '../db/schema.js';
import { requireAuth, requireBusiness, requireManager } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';
import { validateBody } from '../http/validate.js';
import { audit } from '../services/audit.js';

export const productRoutes = express.Router();
const availabilitySchema = z.object({ availability: z.enum(PRODUCT_AVAILABILITY) });

async function assertCategory(categoryId: string, businessId: string) {
  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.businessId, businessId)))
    .limit(1);
  if (!category) throw Errors.badRequest('Kategori bulunamadı.');
}

productRoutes.get(
  '/',
  requireAuth,
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const rows = await db
      .select({ product: products, categoryName: categories.name })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.businessId, businessId))
      .orderBy(asc(categories.sortOrder), asc(products.sortOrder), asc(products.name));

    const ids = rows.map((row) => row.product.id);
    const variants = ids.length
      ? await db.select().from(productVariants).where(inArray(productVariants.productId, ids))
      : [];
    const byProduct = new Map<string, typeof variants>();
    for (const variant of variants) {
      const list = byProduct.get(variant.productId) ?? [];
      list.push(variant);
      byProduct.set(variant.productId, list);
    }

    const groups = ids.length
      ? await db.select().from(productAddonGroups).where(inArray(productAddonGroups.productId, ids))
      : [];
    const groupIds = groups.map((group) => group.id);
    const addons = groupIds.length
      ? await db.select().from(productAddons).where(inArray(productAddons.groupId, groupIds))
      : [];
    const addonsByGroup = new Map<string, typeof addons>();
    for (const addon of addons) {
      const list = addonsByGroup.get(addon.groupId) ?? [];
      list.push(addon);
      addonsByGroup.set(addon.groupId, list);
    }

    sendOk(
      res,
      rows.map((row) => ({
        ...row.product,
        categoryName: row.categoryName,
        variants: byProduct.get(row.product.id) ?? [],
        addonGroups: groups
          .filter((group) => group.productId === row.product.id)
          .map((group) => ({ ...group, addons: addonsByGroup.get(group.id) ?? [] })),
      })),
    );
  }),
);

productRoutes.post(
  '/',
  requireAuth,
  requireManager,
  validateBody(productSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof productSchema.parse>;
    await assertCategory(data.categoryId, businessId);
    const id = randomUUID();

    await db.transaction(async (tx) => {
      await tx.insert(products).values({
        id,
        businessId,
        categoryId: data.categoryId,
        name: data.name,
        description: data.description ?? null,
        imageUrl: data.imageUrl ?? null,
        priceCents: parsePriceToCents(data.price),
        availability: data.availability,
        allergens: data.allergens ?? null,
        sortOrder: data.sortOrder,
      });
      for (const variant of data.variants) {
        await tx.insert(productVariants).values({
          id: randomUUID(),
          productId: id,
          name: variant.name,
          priceDeltaCents: parsePriceToCents(variant.priceDelta),
          isAvailable: variant.isAvailable,
        });
      }
      for (const group of data.addonGroups) {
        const groupId = randomUUID();
        await tx.insert(productAddonGroups).values({
          id: groupId,
          productId: id,
          name: group.name,
          isRequired: group.isRequired,
          maxSelections: group.maxSelections,
        });
        for (const addon of group.addons) {
          await tx.insert(productAddons).values({
            id: randomUUID(),
            groupId,
            name: addon.name,
            priceDeltaCents: parsePriceToCents(addon.priceDelta),
            isAvailable: addon.isAvailable,
          });
        }
      }
    });

    await audit(req, 'create', 'product', id);
    const [created] = await db.select().from(products).where(eq(products.id, id)).limit(1);
    sendOk(res, created, 201);
  }),
);

productRoutes.patch(
  '/:id/availability',
  requireAuth,
  requireManager,
  validateBody(availabilitySchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const { availability } = req.body as ReturnType<typeof availabilitySchema.parse>;
    const result = await db
      .update(products)
      .set({ availability })
      .where(and(eq(products.id, req.params.id), eq(products.businessId, businessId)));
    if (result[0].affectedRows === 0) throw Errors.notFound('Ürün bulunamadı.');
    sendOk(res, { id: req.params.id, availability });
  }),
);

productRoutes.patch(
  '/:id',
  requireAuth,
  requireManager,
  validateBody(productSchema),
  asyncRoute(async (req, res) => {
    const businessId = requireBusiness(req);
    const data = req.body as ReturnType<typeof productSchema.parse>;
    const [current] = await db
      .select()
      .from(products)
      .where(and(eq(products.id, req.params.id), eq(products.businessId, businessId)))
      .limit(1);
    if (!current) throw Errors.notFound('Ürün bulunamadı.');
    await assertCategory(data.categoryId, businessId);

    const existingVariants = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.productId, current.id));
    const existingVariantIds = new Set(existingVariants.map((variant) => variant.id));
    const keepVariantIds = data.variants
      .filter((variant) => variant.id && existingVariantIds.has(variant.id))
      .map((variant) => variant.id as string);

    const existingGroups = await db
      .select()
      .from(productAddonGroups)
      .where(eq(productAddonGroups.productId, current.id));
    const existingGroupIds = new Set(existingGroups.map((group) => group.id));
    const existingAddons = existingGroups.length
      ? await db.select().from(productAddons).where(inArray(productAddons.groupId, [...existingGroupIds]))
      : [];
    const addonOwner = new Map(existingAddons.map((addon) => [addon.id, addon.groupId]));

    const keepGroupIds = new Set(
      data.addonGroups
        .filter((group) => group.id && existingGroupIds.has(group.id))
        .map((group) => group.id as string),
    );
    const keepAddonIds = new Set<string>();
    for (const group of data.addonGroups) {
      if (!group.id || !keepGroupIds.has(group.id)) continue;
      for (const addon of group.addons) {
        if (addon.id && addonOwner.get(addon.id) === group.id) keepAddonIds.add(addon.id);
      }
    }

    await db.transaction(async (tx) => {
      await tx
        .update(products)
        .set({
          categoryId: data.categoryId,
          name: data.name,
          description: data.description ?? null,
          imageUrl: data.imageUrl ?? null,
          priceCents: parsePriceToCents(data.price),
          availability: data.availability,
          allergens: data.allergens ?? null,
          sortOrder: data.sortOrder,
        })
        .where(eq(products.id, current.id));

      const variantsToDelete = [...existingVariantIds].filter((id) => !keepVariantIds.includes(id));
      if (variantsToDelete.length > 0) {
        await tx.delete(productVariants).where(inArray(productVariants.id, variantsToDelete));
      }

      for (const variant of data.variants) {
        if (variant.id && keepVariantIds.includes(variant.id)) {
          await tx
            .update(productVariants)
            .set({
              name: variant.name,
              priceDeltaCents: parsePriceToCents(variant.priceDelta),
              isAvailable: variant.isAvailable,
            })
            .where(eq(productVariants.id, variant.id));
        } else {
          await tx.insert(productVariants).values({
            id: randomUUID(),
            productId: current.id,
            name: variant.name,
            priceDeltaCents: parsePriceToCents(variant.priceDelta),
            isAvailable: variant.isAvailable,
          });
        }
      }

      const addonsToDelete = existingAddons
        .filter((addon) => !keepAddonIds.has(addon.id))
        .map((addon) => addon.id);
      if (addonsToDelete.length > 0) {
        await tx.delete(productAddons).where(inArray(productAddons.id, addonsToDelete));
      }
      const groupsToDelete = [...existingGroupIds].filter((id) => !keepGroupIds.has(id));
      if (groupsToDelete.length > 0) {
        await tx.delete(productAddonGroups).where(inArray(productAddonGroups.id, groupsToDelete));
      }

      for (const group of data.addonGroups) {
        const groupId = group.id && keepGroupIds.has(group.id) ? group.id : randomUUID();
        if (groupId !== group.id) {
          await tx.insert(productAddonGroups).values({
            id: groupId,
            productId: current.id,
            name: group.name,
            isRequired: group.isRequired,
            maxSelections: group.maxSelections,
          });
        } else {
          await tx
            .update(productAddonGroups)
            .set({
              name: group.name,
              isRequired: group.isRequired,
              maxSelections: group.maxSelections,
            })
            .where(eq(productAddonGroups.id, groupId));
        }

        for (const addon of group.addons) {
          const values = {
            name: addon.name,
            priceDeltaCents: parsePriceToCents(addon.priceDelta),
            isAvailable: addon.isAvailable,
          };
          if (addon.id && keepAddonIds.has(addon.id)) {
            await tx.update(productAddons).set(values).where(eq(productAddons.id, addon.id));
          } else {
            await tx.insert(productAddons).values({ id: randomUUID(), groupId, ...values });
          }
        }
      }
    });

    await audit(req, 'update', 'product', current.id);
    sendOk(res, { id: current.id, updated: true });
  }),
);
