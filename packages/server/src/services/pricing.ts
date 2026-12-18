import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  productAddonGroups,
  productAddons,
  productVariants,
  products,
} from '../db/schema.js';
import { Errors } from '../http/errors.js';

export interface OrderItemInput {
  productId: string;
  quantity: number;
  variantName?: string | null;
  addons?: Array<{ name: string; priceDeltaCents: number }>;
  note?: string | null;
}

export interface PricedLine {
  productId: string;
  productName: string;
  variantName: string | null;
  addons: Array<{ name: string; priceDeltaCents: number }>;
  note: string | null;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

/**
 * Fiyatları yalnızca veritabanındaki güncel kayıtlardan hesaplar.
 * İstemciden gelen fiyat/değişken tutarları asla kabul edilmez.
 */
export async function priceItems(
  businessId: string,
  items: OrderItemInput[],
): Promise<{ lines: PricedLine[]; subtotalCents: number }> {
  const ids = [...new Set(items.map((item) => item.productId))];

  const productRows = await db
    .select()
    .from(products)
    .where(and(eq(products.businessId, businessId), inArray(products.id, ids)));

  const variantRows = await db
    .select()
    .from(productVariants)
    .where(inArray(productVariants.productId, ids));

  const groupRows = await db
    .select()
    .from(productAddonGroups)
    .where(inArray(productAddonGroups.productId, ids));
  const groupIds = groupRows.map((group) => group.id);
  const addonRows = groupIds.length
    ? await db.select().from(productAddons).where(inArray(productAddons.groupId, groupIds))
    : [];

  interface AddonGroupInfo {
    id: string;
    name: string;
    isRequired: boolean;
    maxSelections: number;
    availableCount: number;
    priceByName: Map<string, number>;
  }

  const productMap = new Map(productRows.map((product) => [product.id, product]));
  const variantMap = new Map(
    variantRows
      .filter((variant) => variant.isAvailable)
      .map((variant) => [`${variant.productId}|${variant.name}`, variant]),
  );
  const groupsByProduct = new Map<string, AddonGroupInfo[]>();
  const groupByAddonKey = new Map<string, AddonGroupInfo>();
  for (const group of groupRows) {
    const info: AddonGroupInfo = {
      id: group.id,
      name: group.name,
      isRequired: group.isRequired,
      maxSelections: group.maxSelections,
      availableCount: 0,
      priceByName: new Map(),
    };
    for (const addon of addonRows) {
      if (addon.groupId !== group.id || !addon.isAvailable) continue;
      info.priceByName.set(addon.name, addon.priceDeltaCents);
      info.availableCount += 1;
      const key = `${group.productId}|${addon.name}`;
      if (!groupByAddonKey.has(key)) groupByAddonKey.set(key, info);
    }
    const list = groupsByProduct.get(group.productId) ?? [];
    list.push(info);
    groupsByProduct.set(group.productId, list);
  }

  const lines: PricedLine[] = [];
  let subtotalCents = 0;

  for (const item of items) {
    const product = productMap.get(item.productId);
    if (!product) throw Errors.badRequest('Siparişteki bir ürün bulunamadı.');
    if (product.availability !== 'available') {
      throw Errors.badRequest(`${product.name} şu anda siparişe kapalı.`);
    }

    let unitPriceCents = product.priceCents;
    if (item.variantName) {
      const variant = variantMap.get(`${product.id}|${item.variantName}`);
      if (!variant) throw Errors.badRequest('Seçilen varyant geçersiz.');
      unitPriceCents += variant.priceDeltaCents;
    }

    const pricedAddons: Array<{ name: string; priceDeltaCents: number }> = [];
    const selectedByGroup = new Map<string, Set<string>>();
    for (const addon of item.addons ?? []) {
      const group = groupByAddonKey.get(`${product.id}|${addon.name}`);
      const priceDeltaCents = group?.priceByName.get(addon.name);
      if (!group || priceDeltaCents === undefined) {
        throw Errors.badRequest(`${product.name} için geçersiz bir ek malzeme seçildi.`);
      }
      const selected = selectedByGroup.get(group.id) ?? new Set<string>();
      if (selected.has(addon.name)) {
        throw Errors.badRequest(`${addon.name} ek malzemesi birden fazla seçildi.`);
      }
      selected.add(addon.name);
      selectedByGroup.set(group.id, selected);
      pricedAddons.push({ name: addon.name, priceDeltaCents });
      unitPriceCents += priceDeltaCents;
    }

    for (const group of groupsByProduct.get(product.id) ?? []) {
      const count = selectedByGroup.get(group.id)?.size ?? 0;
      if (group.isRequired && count === 0 && group.availableCount > 0) {
        throw Errors.badRequest(`${product.name} için "${group.name}" seçeneğinden bir tane seç.`);
      }
      if (count > group.maxSelections) {
        throw Errors.badRequest(
          `${group.name} için en fazla ${group.maxSelections} ek malzeme seçebilirsin.`,
        );
      }
    }

    const lineTotalCents = unitPriceCents * item.quantity;
    subtotalCents += lineTotalCents;
    lines.push({
      productId: product.id,
      productName: product.name,
      variantName: item.variantName ?? null,
      addons: pricedAddons,
      note: item.note ?? null,
      quantity: item.quantity,
      unitPriceCents,
      lineTotalCents,
    });
  }

  return { lines, subtotalCents };
}
