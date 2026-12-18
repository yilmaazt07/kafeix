import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { pool } from '../src/db/client.js';
import { uploadDir } from '../src/routes/uploads.js';

const unique = randomUUID().slice(0, 8);

interface Entity {
  id: string;
}
interface TableRow {
  id: string;
  qrToken: string;
  qrUrl: string;
}
interface MenuAddonGroup {
  id: string;
  name: string;
  isRequired: boolean;
  maxSelections: number;
  addons: Array<{ id: string; name: string; priceDeltaCents: number }>;
}
interface Menu {
  businessName: string;
  categories: Array<{ id: string; products: Array<{ id: string; addonGroups: MenuAddonGroup[] }> }>;
}
interface ManagedProduct {
  id: string;
  addonGroups: Array<{
    id: string;
    name: string;
    isRequired: boolean;
    maxSelections: number;
    addons: Array<{ id: string; name: string }>;
  }>;
}
interface CreatedOrder {
  id: string;
  number: number;
  status: string;
}

function cookieOf(response: request.Response): string {
  const header = response.headers['set-cookie'];
  const first = Array.isArray(header) ? header[0] : header;
  if (!first) throw new Error('Oturum çerezi gelmedi.');
  return first.split(';')[0];
}

let ownerCookie = '';
let categoryId = '';
let productId = '';
let table: TableRow;
let orderId = '';
let addonProductId = '';

afterAll(async () => {
  await pool.end();
});

describe('Kafeix API', () => {
  it('sağlık kontrolü veritabanına bakar', async () => {
    const response = await request(app).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body.data.db).toBe('up');
  });

  it('korumalı uç nokta giriş yapmadan erişilemez', async () => {
    const response = await request(app).get('/api/v1/categories');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });

  it('işletme kaydı ve giriş yapılabilir', async () => {
    const registered = await request(app).post('/api/v1/auth/register').send({
      businessName: `Test Kafe ${unique}`,
      name: 'Test Sahip',
      email: `test-${unique}@kafeix.local`,
      password: 'test12345',
    });
    expect(registered.status).toBe(201);
    expect(registered.body.data.businessName).toBe(`Test Kafe ${unique}`);
    expect(registered.body.data.onboardingCompleted).toBe(false);
    ownerCookie = cookieOf(registered);

    const login = await request(app).post('/api/v1/auth/login').send({
      email: `test-${unique}@kafeix.local`,
      password: 'test12345',
    });
    expect(login.status).toBe(200);
  });

  it('menü, ürün ve masa oluşturulur', async () => {
    const category = await request(app)
      .post('/api/v1/categories')
      .set('Cookie', ownerCookie)
      .send({ name: `Kahveler ${unique}`, isActive: true, sortOrder: 0 });
    expect(category.status).toBe(201);
    categoryId = category.body.data.id;

    const product = await request(app)
      .post('/api/v1/products')
      .set('Cookie', ownerCookie)
      .send({
        categoryId,
        name: `Espresso ${unique}`,
        price: '95,00',
        availability: 'available',
        sortOrder: 0,
        variants: [{ name: 'Çift', priceDelta: '40,00', isAvailable: true }],
      });
    expect(product.status).toBe(201);
    productId = product.body.data.id;

    const branch = await request(app)
      .post('/api/v1/branches')
      .set('Cookie', ownerCookie)
      .send({ name: 'Ana Salon', isActive: true });
    expect(branch.status).toBe(201);

    const createdTable = await request(app)
      .post('/api/v1/tables')
      .set('Cookie', ownerCookie)
      .send({ branchId: branch.body.data.id, code: 'T1', name: 'Test Masası', isActive: true });
    expect(createdTable.status).toBe(201);
    table = createdTable.body.data;
    expect(table.qrUrl).toContain(table.qrToken);
  });

  it('herkese açık menü ürünleri gösterir', async () => {
    const response = await request(app).get(`/api/v1/public/menu/${table.qrToken}`);
    expect(response.status).toBe(200);
    const menu = response.body.data as Menu;
    expect(menu.businessName).toBe(`Test Kafe ${unique}`);
    expect(menu.categories[0].products.some((item) => item.id === productId)).toBe(true);
  });

  it('QR siparişi oluşur ve tekrar eden istek çift sipariş açmaz', async () => {
    const payload = {
      customerName: 'Misafir',
      items: [{ productId, quantity: 2, variantName: 'Çift', addons: [], note: 'şekersiz' }],
    };
    const first = await request(app)
      .post(`/api/v1/public/orders/${table.qrToken}`)
      .set('Idempotency-Key', `test-${unique}`)
      .send(payload);
    expect(first.status).toBe(201);
    const order = first.body.data as CreatedOrder;
    orderId = order.id;
    expect(order.status).toBe('new');

    const second = await request(app)
      .post(`/api/v1/public/orders/${table.qrToken}`)
      .set('Idempotency-Key', `test-${unique}`)
      .send(payload);
    expect(second.status).toBe(201);
    expect(second.body.data.id).toBe(orderId);

    const detail = await request(app).get(`/api/v1/orders/${orderId}`).set('Cookie', ownerCookie);
    expect(detail.status).toBe(200);
    expect(detail.body.data.totalCents).toBe(27000);
    expect(detail.body.data.items[0].variantName).toBe('Çift');
  });

  it('ek malzemeler menüde görünür ve siparişte sunucuda fiyatlanır', async () => {
    const created = await request(app)
      .post('/api/v1/products')
      .set('Cookie', ownerCookie)
      .send({
        categoryId,
        name: `Sütlü Kahve ${unique}`,
        price: '60,00',
        availability: 'available',
        sortOrder: 1,
        variants: [],
        addonGroups: [
          {
            name: 'Süt seçeneği',
            isRequired: true,
            maxSelections: 2,
            addons: [
              { name: 'Tam yağlı', priceDelta: '5,00', isAvailable: true },
              { name: 'Az yağlı', priceDelta: '3,00', isAvailable: true },
              { name: 'Laktozsuz', priceDelta: '7,00', isAvailable: true },
            ],
          },
        ],
      });
    expect(created.status).toBe(201);
    addonProductId = created.body.data.id as string;

    const menu = await request(app).get(`/api/v1/public/menu/${table.qrToken}`);
    expect(menu.status).toBe(200);
    const entry = (menu.body.data as Menu).categories[0].products.find((item) => item.id === addonProductId);
    expect(entry?.addonGroups[0].name).toBe('Süt seçeneği');
    expect(entry?.addonGroups[0].isRequired).toBe(true);
    expect(entry?.addonGroups[0].addons).toHaveLength(3);

    const orderUrl = `/api/v1/public/orders/${table.qrToken}`;
    const missing = await request(app).post(orderUrl).send({
      items: [{ productId: addonProductId, quantity: 1, addons: [] }],
    });
    expect(missing.status).toBe(400);

    const invalid = await request(app).post(orderUrl).send({
      items: [{ productId: addonProductId, quantity: 1, addons: [{ name: ' Yok ', priceDeltaCents: 0 }] }],
    });
    expect(invalid.status).toBe(400);

    const tooMany = await request(app).post(orderUrl).send({
      items: [{
        productId: addonProductId,
        quantity: 1,
        addons: [
          { name: 'Tam yağlı', priceDeltaCents: 0 },
          { name: 'Az yağlı', priceDeltaCents: 0 },
          { name: 'Laktozsuz', priceDeltaCents: 0 },
        ],
      }],
    });
    expect(tooMany.status).toBe(400);

    const priced = await request(app).post(orderUrl).send({
      items: [{
        productId: addonProductId,
        quantity: 1,
        addons: [
          { name: 'Tam yağlı', priceDeltaCents: 0 },
          { name: 'Az yağlı', priceDeltaCents: 0 },
        ],
      }],
    });
    expect(priced.status).toBe(201);
    const detail = await request(app)
      .get(`/api/v1/orders/${priced.body.data.id}`)
      .set('Cookie', ownerCookie);
    expect(detail.body.data.totalCents).toBe(6800);
    expect(detail.body.data.items[0].addons).toEqual([
      { name: 'Tam yağlı', priceDeltaCents: 500 },
      { name: 'Az yağlı', priceDeltaCents: 300 },
    ]);
  });

  it('ek malzeme düzenlemeleri kayıtları çoğaltmadan uygulanır', async () => {
    const list = await request(app).get('/api/v1/products').set('Cookie', ownerCookie);
    expect(list.status).toBe(200);
    const row = (list.body.data as ManagedProduct[]).find((item) => item.id === addonProductId);
    expect(row?.addonGroups).toHaveLength(1);
    expect(row?.addonGroups[0].addons).toHaveLength(3);

    const group = row!.addonGroups[0];
    const updated = await request(app)
      .patch(`/api/v1/products/${addonProductId}`)
      .set('Cookie', ownerCookie)
      .send({
        categoryId,
        name: `Sütlü Kahve ${unique}`,
        price: '60,00',
        availability: 'available',
        sortOrder: 1,
        variants: [],
        addonGroups: [
          {
            id: group.id,
            name: 'Süt',
            isRequired: false,
            maxSelections: 1,
            addons: [{ id: group.addons[0].id, name: 'Tam yağlı', priceDelta: '5,00', isAvailable: true }],
          },
        ],
      });
    expect(updated.status).toBe(200);

    const after = await request(app).get('/api/v1/products').set('Cookie', ownerCookie);
    const changed = (after.body.data as ManagedProduct[]).find((item) => item.id === addonProductId)!;
    expect(changed.addonGroups).toHaveLength(1);
    expect(changed.addonGroups[0].name).toBe('Süt');
    expect(changed.addonGroups[0].isRequired).toBe(false);
    expect(changed.addonGroups[0].addons).toHaveLength(1);
  });

  it('geçersiz durum geçişi reddedilir', async () => {
    const invalid = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Cookie', ownerCookie)
      .send({ status: 'completed' });
    expect(invalid.status).toBe(400);

    const valid = await request(app)
      .patch(`/api/v1/orders/${orderId}/status`)
      .set('Cookie', ownerCookie)
      .send({ status: 'confirmed' });
    expect(valid.status).toBe(200);
    expect(valid.body.data.status).toBe('confirmed');
  });

  it('sipariş detayı durum geçmişini döndürür', async () => {
    const detail = await request(app).get(`/api/v1/orders/${orderId}`).set('Cookie', ownerCookie);
    expect(detail.status).toBe(200);
    const history = detail.body.data.history as Array<{
      fromStatus: string | null;
      toStatus: string;
      changedByName: string | null;
    }>;
    expect(history.length).toBeGreaterThanOrEqual(2);
    expect(history[0].fromStatus).toBeNull();
    expect(history[0].toStatus).toBe('new');
    expect(history[1].toStatus).toBe('confirmed');
    expect(history[1].changedByName).toBe('Test Sahip');
  });

  it('indirim uygulanır, toplam güncellenir ve kaldırılır', async () => {
    const applied = await request(app)
      .patch(`/api/v1/orders/${orderId}/discount`)
      .set('Cookie', ownerCookie)
      .send({ discountCents: 2000 });
    expect(applied.status).toBe(200);
    expect(applied.body.data.discountCents).toBe(2000);
    expect(applied.body.data.totalCents).toBe(applied.body.data.subtotalCents - 2000);

    const tooMuch = await request(app)
      .patch(`/api/v1/orders/${orderId}/discount`)
      .set('Cookie', ownerCookie)
      .send({ discountCents: 9_999_999 });
    expect(tooMuch.status).toBe(400);

    const removed = await request(app)
      .patch(`/api/v1/orders/${orderId}/discount`)
      .set('Cookie', ownerCookie)
      .send({ discountCents: 0 });
    expect(removed.status).toBe(200);
    expect(removed.body.data.discountCents).toBe(0);
    expect(removed.body.data.totalCents).toBe(removed.body.data.subtotalCents);
  });

  it('mutfak SSE akışı canlı sipariş olayı gönderir', async () => {
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const controller = new AbortController();
      const response = await fetch(`http://127.0.0.1:${port}/api/v1/kitchen/events`, {
        headers: { Cookie: ownerCookie },
        signal: controller.signal,
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/event-stream');

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      const readUntil = async (needle: string) => {
        let text = '';
        for (let attempt = 0; attempt < 5 && !text.includes(needle); attempt += 1) {
          const chunk = await reader.read();
          if (chunk.done) break;
          text += decoder.decode(chunk.value);
        }
        return text;
      };

      expect(await readUntil('baglanti kuruldu')).toContain('baglanti kuruldu');

      const update = await request(app)
        .patch(`/api/v1/orders/${orderId}/status`)
        .set('Cookie', ownerCookie)
        .send({ status: 'preparing' });
      expect(update.status).toBe(200);

      const event = await readUntil('"type":"order_status"');
      expect(event).toContain('"status":"preparing"');

      controller.abort();
      await reader.cancel().catch(() => undefined);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('ödeme alınır, adisyon kapanır ve tekrar ödeme reddedilir', async () => {
    const paid = await request(app)
      .post(`/api/v1/orders/${orderId}/payment`)
      .set('Cookie', ownerCookie)
      .send({ method: 'cash' });
    expect(paid.status).toBe(200);
    expect(paid.body.data.paymentMethod).toBe('cash');
    expect(paid.body.data.status).toBe('completed');
    expect(paid.body.data.paidAt).toBeTruthy();

    const again = await request(app)
      .post(`/api/v1/orders/${orderId}/payment`)
      .set('Cookie', ownerCookie)
      .send({ method: 'card' });
    expect(again.status).toBe(409);
  });

  it('boş sepet reddedilir', async () => {
    const response = await request(app)
      .post(`/api/v1/public/orders/${table.qrToken}`)
      .send({ items: [] });
    expect(response.status).toBe(400);
  });

  it('rehber tamamlandı olarak işaretlenir ve tekrar çıkmaz', async () => {
    const before = await request(app).get('/api/v1/auth/me').set('Cookie', ownerCookie);
    expect(before.body.data.onboardingCompleted).toBe(false);

    const updated = await request(app).patch('/api/v1/auth/onboarding').set('Cookie', ownerCookie);
    expect(updated.status).toBe(200);

    const after = await request(app).get('/api/v1/auth/me').set('Cookie', ownerCookie);
    expect(after.body.data.onboardingCompleted).toBe(true);
  });

  it('başka işletmenin siparişi görülemez', async () => {
    const other = await request(app).post('/api/v1/auth/register').send({
      businessName: `Diger Kafe ${unique}`,
      name: 'Diger Sahip',
      email: `other-${unique}@kafeix.local`,
      password: 'test12345',
    });
    expect(other.status).toBe(201);
    const response = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Cookie', cookieOf(other));
    expect(response.status).toBe(404);
  });

  it('yönetici sahip yetkilerini kullanabilir', async () => {
    const managerEmail = `manager-${unique}@kafeix.local`;
    const created = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', ownerCookie)
      .send({ name: 'Test Yönetici', email: managerEmail, password: 'test12345', role: 'manager' });
    expect(created.status).toBe(201);

    const login = await request(app).post('/api/v1/auth/login').send({
      email: managerEmail,
      password: 'test12345',
    });
    expect(login.status).toBe(200);
    const managerCookie = cookieOf(login);

    const staff = await request(app).get('/api/v1/staff').set('Cookie', managerCookie);
    expect(staff.status).toBe(200);

    const profile = await request(app)
      .patch('/api/v1/settings/profile')
      .set('Cookie', managerCookie)
      .send({
        name: `Test Kafe ${unique}`,
        currency: 'TRY',
        timezone: 'Europe/Istanbul',
        logoUrl: 'https://example.com/logo.png',
      });
    expect(profile.status).toBe(200);

    const newStaff = await request(app)
      .post('/api/v1/staff')
      .set('Cookie', managerCookie)
      .send({
        name: 'Yeni Personel',
        email: `personel-${unique}@kafeix.local`,
        password: 'test12345',
        role: 'staff',
      });
    expect(newStaff.status).toBe(201);
  });

  it('ürün görseli yüklenir, sunulur ve ürüne bağlanır', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
      'base64',
    );
    const uploaded = await request(app)
      .post('/api/v1/uploads/image')
      .set('Cookie', ownerCookie)
      .attach('image', png, { filename: 'urun.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(201);

    const url = uploaded.body.data.url as string;
    expect(url).toMatch(/^\/uploads\/[0-9a-f-]+\.png$/);

    const served = await request(app).get(url);
    expect(served.status).toBe(200);

    const product = await request(app)
      .post('/api/v1/products')
      .set('Cookie', ownerCookie)
      .send({
        categoryId,
        name: `Görsel Ürün ${unique}`,
        price: '50,00',
        imageUrl: url,
        availability: 'available',
        sortOrder: 0,
        variants: [],
      });
    expect(product.status).toBe(201);

    const invalid = await request(app)
      .post('/api/v1/uploads/image')
      .set('Cookie', ownerCookie)
      .attach('image', Buffer.from('bu bir metin'), {
        filename: 'notlar.txt',
        contentType: 'text/plain',
      });
    expect(invalid.status).toBe(400);

    await fs.unlink(path.join(uploadDir, path.basename(url))).catch(() => undefined);
  });
});
