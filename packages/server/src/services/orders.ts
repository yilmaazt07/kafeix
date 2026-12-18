import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import {
  isAllowedStatusTransition,
  PAYMENT_LABELS,
  type OrderDetail,
  type OrderHistoryEntry,
  type OrderItemDTO,
  type OrderSource,
  type OrderStatus,
  type OrderSummary,
  type PaymentMethod,
} from '@kafeix/shared';
import { db } from '../db/client.js';
import { orderItems, orders, orderStatusHistory, tables, users } from '../db/schema.js';
import { Errors } from '../http/errors.js';
import { publish } from './events.js';
import { priceItems, type OrderItemInput } from './pricing.js';

export interface CreateOrderInput {
  businessId: string;
  branchId?: string | null;
  tableId?: string | null;
  source: OrderSource;
  createdByUserId?: string | null;
  customerName?: string | null;
  note?: string | null;
  idempotencyKey?: string | null;
  items: OrderItemInput[];
}

type OrderRow = typeof orders.$inferSelect;

function toSummary(row: OrderRow, tableCode: string | null): OrderSummary {
  return {
    id: row.id,
    number: row.seq,
    status: row.status,
    source: row.source,
    tableCode,
    customerName: row.customerName,
    note: row.note,
    totalCents: row.totalCents,
    itemCount: 0,
    paymentMethod: row.paymentMethod,
    paidAt: row.paidAt ? row.paidAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getOrderDetail(id: string, businessId: string): Promise<OrderDetail> {
  const [row] = await db
    .select({ order: orders, tableCode: tables.code })
    .from(orders)
    .leftJoin(tables, eq(orders.tableId, tables.id))
    .where(and(eq(orders.id, id), eq(orders.businessId, businessId)))
    .limit(1);
  if (!row) throw Errors.notFound('Sipariş bulunamadı.');

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, id));
  const historyRows = await db
    .select({ entry: orderStatusHistory, changedByName: users.name })
    .from(orderStatusHistory)
    .leftJoin(users, eq(orderStatusHistory.changedByUserId, users.id))
    .where(eq(orderStatusHistory.orderId, id))
    // Aynı saniyedeki kayıtlarda sıra kararsız kalmasın: durum enum sırası yaşam döngüsünü izler.
    .orderBy(asc(orderStatusHistory.createdAt), asc(orderStatusHistory.toStatus));

  const history: OrderHistoryEntry[] = historyRows.map(({ entry, changedByName }) => ({
    id: entry.id,
    fromStatus: entry.fromStatus,
    toStatus: entry.toStatus,
    note: entry.note,
    changedByName,
    createdAt: entry.createdAt.toISOString(),
  }));

  const summary = toSummary(row.order, row.tableCode);
  const itemDtos: OrderItemDTO[] = items.map((item) => ({
    id: item.id,
    productName: item.productName,
    variantName: item.variantName,
    addons: item.addons,
    note: item.note,
    quantity: item.quantity,
    unitPriceCents: item.unitPriceCents,
    lineTotalCents: item.lineTotalCents,
  }));

  return {
    ...summary,
    itemCount: itemDtos.reduce((sum, item) => sum + item.quantity, 0),
    subtotalCents: row.order.subtotalCents,
    discountCents: row.order.discountCents,
    items: itemDtos,
    history,
  };
}

export async function createOrder(input: CreateOrderInput): Promise<OrderDetail> {
  if (input.idempotencyKey) {
    const [existing] = await db
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.businessId, input.businessId),
          eq(orders.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) return getOrderDetail(existing.id, input.businessId);
  }

  const { lines, subtotalCents } = await priceItems(input.businessId, input.items);
  const id = randomUUID();

  await db.transaction(async (tx) => {
    await tx.insert(orders).values({
      id,
      businessId: input.businessId,
      branchId: input.branchId ?? null,
      tableId: input.tableId ?? null,
      source: input.source,
      status: 'new',
      subtotalCents,
      discountCents: 0,
      totalCents: subtotalCents,
      customerName: input.customerName ?? null,
      note: input.note ?? null,
      createdByUserId: input.createdByUserId ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
    });

    for (const line of lines) {
      await tx.insert(orderItems).values({
        id: randomUUID(),
        orderId: id,
        productId: line.productId,
        productName: line.productName,
        variantName: line.variantName,
        addons: line.addons,
        note: line.note,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        lineTotalCents: line.lineTotalCents,
      });
    }

    await tx.insert(orderStatusHistory).values({
      id: randomUUID(),
      orderId: id,
      fromStatus: null,
      toStatus: 'new',
      changedByUserId: input.createdByUserId ?? null,
    });
  });

  publish(`business:${input.businessId}`, { type: 'order_created', orderId: id });
  publish(`order:${id}`, { type: 'order_status', orderId: id, status: 'new' });

  return getOrderDetail(id, input.businessId);
}

export async function updateOrderStatus(
  id: string,
  businessId: string,
  to: OrderStatus,
  changedByUserId: string | null,
  note?: string | null,
): Promise<OrderDetail> {
  const [current] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.businessId, businessId)))
    .limit(1);
  if (!current) throw Errors.notFound('Sipariş bulunamadı.');
  if (!isAllowedStatusTransition(current.status, to)) {
    throw Errors.badRequest(`${current.status} durumundan ${to} durumuna geçilemez.`);
  }

  await db.transaction(async (tx) => {
    await tx.update(orders).set({ status: to }).where(eq(orders.id, id));
    await tx.insert(orderStatusHistory).values({
      id: randomUUID(),
      orderId: id,
      fromStatus: current.status,
      toStatus: to,
      changedByUserId,
      note: note ?? null,
    });
  });

  publish(`business:${businessId}`, { type: 'order_status', orderId: id, status: to });
  publish(`order:${id}`, { type: 'order_status', orderId: id, status: to });

  return getOrderDetail(id, businessId);
}

export async function updateOrderDiscount(
  id: string,
  businessId: string,
  discountCents: number,
): Promise<OrderDetail> {
  const [current] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.businessId, businessId)))
    .limit(1);
  if (!current) throw Errors.notFound('Sipariş bulunamadı.');
  if (current.status === 'cancelled') {
    throw Errors.badRequest('İptal edilmiş siparişe indirim uygulanamaz.');
  }
  if (discountCents > current.subtotalCents) {
    throw Errors.badRequest('İndirim tutarı ara toplamdan büyük olamaz.');
  }

  await db
    .update(orders)
    .set({ discountCents, totalCents: current.subtotalCents - discountCents })
    .where(eq(orders.id, id));

  return getOrderDetail(id, businessId);
}

export async function payOrder(
  id: string,
  businessId: string,
  method: PaymentMethod,
  changedByUserId: string | null,
): Promise<OrderDetail> {
  const [current] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, id), eq(orders.businessId, businessId)))
    .limit(1);
  if (!current) throw Errors.notFound('Sipariş bulunamadı.');
  if (current.status === 'cancelled') {
    throw Errors.badRequest('İptal edilmiş sipariş için ödeme alınamaz.');
  }
  if (current.paidAt) throw Errors.conflict('Bu siparişin ödemesi zaten alındı.');

  await db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({ paymentMethod: method, paidAt: new Date(), status: 'completed' })
      .where(eq(orders.id, id));
    if (current.status !== 'completed') {
      await tx.insert(orderStatusHistory).values({
        id: randomUUID(),
        orderId: id,
        fromStatus: current.status,
        toStatus: 'completed',
        changedByUserId,
        note: `Ödeme alındı: ${PAYMENT_LABELS[method]}`,
      });
    }
  });

  publish(`business:${businessId}`, { type: 'order_status', orderId: id, status: 'completed' });
  publish(`order:${id}`, { type: 'order_status', orderId: id, status: 'completed' });

  return getOrderDetail(id, businessId);
}

export interface OrderFilters {
  status?: OrderStatus;
  from?: string;
  to?: string;
  limit?: number;
  branchId?: string;
}

export async function listOrders(
  businessId: string,
  filters: OrderFilters = {},
): Promise<OrderSummary[]> {
  const conditions = [eq(orders.businessId, businessId)];
  if (filters.branchId) conditions.push(eq(orders.branchId, filters.branchId));
  if (filters.status) conditions.push(eq(orders.status, filters.status));
  if (filters.from) conditions.push(gte(orders.createdAt, new Date(`${filters.from}T00:00:00Z`)));
  if (filters.to) conditions.push(lte(orders.createdAt, new Date(`${filters.to}T23:59:59Z`)));

  const rows = await db
    .select({ order: orders, tableCode: tables.code })
    .from(orders)
    .leftJoin(tables, eq(orders.tableId, tables.id))
    .where(and(...conditions))
    .orderBy(desc(orders.createdAt))
    .limit(Math.min(filters.limit ?? 100, 300));

  if (rows.length === 0) return [];

  const withCounts = await db
    .select({ orderId: orderItems.orderId, count: orderItems.quantity })
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        rows.map((row) => row.order.id),
      ),
    );

  const countMap = new Map<string, number>();
  for (const row of withCounts) {
    countMap.set(row.orderId, (countMap.get(row.orderId) ?? 0) + row.count);
  }

  return rows.map((row) => ({
    ...toSummary(row.order, row.tableCode),
    itemCount: countMap.get(row.order.id) ?? 0,
  }));
}

export async function listKitchenOrders(
  businessId: string,
  branchId?: string,
): Promise<OrderDetail[]> {
  const conditions = [
    eq(orders.businessId, businessId),
    inArray(orders.status, ['new', 'confirmed', 'preparing', 'ready']),
  ];
  if (branchId) conditions.push(eq(orders.branchId, branchId));

  const rows = await db
    .select({ order: orders, tableCode: tables.code })
    .from(orders)
    .leftJoin(tables, eq(orders.tableId, tables.id))
    .where(and(...conditions))
    .orderBy(orders.createdAt);

  if (rows.length === 0) return [];

  const items = await db
    .select()
    .from(orderItems)
    .where(
      inArray(
        orderItems.orderId,
        rows.map((row) => row.order.id),
      ),
    );
  const itemsByOrder = new Map<string, OrderItemDTO[]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push({
      id: item.id,
      productName: item.productName,
      variantName: item.variantName,
      addons: item.addons,
      note: item.note,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.lineTotalCents,
    });
    itemsByOrder.set(item.orderId, list);
  }

  return rows.map((row) => {
    const summary = toSummary(row.order, row.tableCode);
    const orderItemsForOrder = itemsByOrder.get(row.order.id) ?? [];
    return {
      ...summary,
      itemCount: orderItemsForOrder.reduce((sum, item) => sum + item.quantity, 0),
      subtotalCents: row.order.subtotalCents,
      discountCents: row.order.discountCents,
      items: orderItemsForOrder,
      history: [],
    };
  });
}
