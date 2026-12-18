import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { db, pool } from './client.js';
import {
  businesses,
  branches,
  categories,
  memberships,
  productVariants,
  products,
  settings,
  tables,
  users,
} from './schema.js';

const DEMO_EMAIL = 'demo@kafeix.local';
const DEMO_PASSWORD = 'demo1234';

async function seed(): Promise<void> {
  if (!config.allowSeed) {
    console.log('Demo verisi yüklenmedi. İzin için: ALLOW_SEED=true (yalnızca development).');
    return;
  }

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, DEMO_EMAIL)).limit(1);
  if (existing) {
    console.log('Demo hesabı zaten var; veri tekrar oluşturulmadı.');
    return;
  }

  const businessId = randomUUID();
  const userId = randomUUID();
  const branchId = randomUUID();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  await db.transaction(async (tx) => {
    await tx.insert(businesses).values({
      id: businessId,
      name: 'Kafeix Demo',
      slug: 'kafeix-demo',
      currency: 'TRY',
      timezone: 'Europe/Istanbul',
      // Marka rengi boş bırakılır; arayüz varsayılan bakır tokenını kullanır.
      brandColor: null,
    });
    await tx.insert(users).values({
      id: userId,
      email: DEMO_EMAIL,
      name: 'Demo Sahip',
      passwordHash,
    });
    await tx.insert(memberships).values({
      id: randomUUID(),
      businessId,
      userId,
      role: 'owner',
    });
    await tx.insert(settings).values({ businessId, orderAccepting: true, menuVisible: true });
    await tx.insert(branches).values({ id: branchId, businessId, name: 'Ana Salon' });

    await tx.insert(categories).values([
      { id: randomUUID(), businessId, branchId, name: 'Kahveler', sortOrder: 1 },
      { id: randomUUID(), businessId, branchId, name: 'Atıştırmalıklar', sortOrder: 2 },
      { id: randomUUID(), businessId, branchId, name: 'Soğuk İçecekler', sortOrder: 3 },
    ]);

    const createdCategories = await tx
      .select()
      .from(categories)
      .where(eq(categories.businessId, businessId));
    const [kahveler, atistirmaliklar, soguk] = createdCategories;

    const espressoId = randomUUID();
    await tx.insert(products).values([
      {
        id: espressoId,
        businessId,
        categoryId: kahveler.id,
        name: 'Espresso',
        description: 'Çekirdekten öğütülmüş, yoğun aromalı tek shot.',
        priceCents: 9500,
        sortOrder: 1,
      },
      {
        id: randomUUID(),
        businessId,
        categoryId: kahveler.id,
        name: 'Flat White',
        description: 'Çift shot espresso ve ipek gibi süt köpüğü.',
        priceCents: 15500,
        sortOrder: 2,
      },
      {
        id: randomUUID(),
        businessId,
        categoryId: kahveler.id,
        name: 'Filtre Kahve',
        description: 'Günün çekirdeği, sade ve dengeli.',
        priceCents: 12500,
        sortOrder: 3,
      },
      {
        id: randomUUID(),
        businessId,
        categoryId: atistirmaliklar.id,
        name: 'Croissant',
        description: 'Tereyağlı, çıtır katmanlı.',
        priceCents: 11000,
        sortOrder: 1,
      },
      {
        id: randomUUID(),
        businessId,
        categoryId: atistirmaliklar.id,
        name: 'Brownie',
        description: 'Yoğun çikolatalı, hafif nemli.',
        priceCents: 13500,
        sortOrder: 2,
      },
      {
        id: randomUUID(),
        businessId,
        categoryId: soguk.id,
        name: 'Limonata',
        description: 'Taze sıkılmış limon, az şeker.',
        priceCents: 10500,
        sortOrder: 1,
      },
    ]);

    await tx.insert(productVariants).values([
      { id: randomUUID(), productId: espressoId, name: 'Tek', priceDeltaCents: 0 },
      { id: randomUUID(), productId: espressoId, name: 'Çift', priceDeltaCents: 4000 },
    ]);

    await tx.insert(tables).values(
      Array.from({ length: 8 }, (_, index) => ({
        id: randomUUID(),
        businessId,
        branchId,
        code: `M${index + 1}`,
        name: `Masa ${index + 1}`,
        qrToken: randomBytes(16).toString('hex'),
      })),
    );
  });

  console.log('Demo verisi hazır.');
  console.log(`Giriş: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log('UYARI: Bu yalnızca geliştirme ortamı içindir; üretime demo hesabı taşıma.');
}

seed()
  .catch((error: unknown) => {
    console.error('Seed hatası:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
