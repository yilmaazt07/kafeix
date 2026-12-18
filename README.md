# Kafeix

Kafe ve küçük yeme-içme işletmeleri için yönetim paneli. QR menü, masa ve sipariş akışı, mutfak ekranı, ürün yönetimi, personel yetkileri ve gün sonu raporları tek uygulamada.

Arayüz Türkçe. Yönetim paneli koyu temalı; müşterinin açtığı QR menü aynı markayı taşısa da daha sade ve mobil odaklı.

## Neler var

- Masa bazlı QR kod. Müşteri menüyü açar; işletme siparişe kapalıysa sadece menüyü görür.
- Sipariş oluşturma, durum geçişleri ve mutfak ekranı. Müşteri kendi siparişinin durumunu takip edebilir.
- Ürünlerde varyantlar ve ek malzeme grupları; zorunluluk ve grup başına seçim limiti backend'de kontrol edilir.
- Roller: `owner`, `manager`, `staff`, `kitchen`. Her istek işletme (tenant) bazında yetkilendirilir.
- İşletme profili, logo ve marka rengi ayarları; özet rapor ve CSV dışa aktarma.
- Fiyatlar ve sipariş toplamları sunucuda hesaplanır; istemciden gelen fiyat kullanılmaz.

## Teknoloji

- **Web:** React, TypeScript, Vite, Tailwind CSS v4, TanStack Query, React Router
- **API:** Node.js, TypeScript, Express, Zod, Drizzle ORM
- **Veritabanı:** MySQL 8, sürümlü SQL migration dosyaları
- **Test:** Vitest, Supertest

## Çalıştırma

Node.js 22+ ve MySQL 8 gerekir. Docker kullanmak en kolayı:

```bash
npm install
cp .env.example .env
docker compose up -d mysql
npm run migrate
npm run seed
npm run dev
```

`.env` içinde en azından `JWT_SECRET` değerini değiştir. Kendi MySQL'ini kullanacaksan `DB_*` değerlerini ona göre ayarla ve `docker compose` adımını atla.

- Panel: http://localhost:5173
- API sağlık kontrolü: http://localhost:4000/api/v1/health
- Seed sonrası demo giriş: `demo@kafeix.local` / `demo1234`

`npm run seed` yalnızca `NODE_ENV=development` ve `ALLOW_SEED=true` olduğunda çalışır.

## Komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run dev` | API ve web sunucusunu birlikte başlatır |
| `npm run dev:server` | Yalnızca API (`tsx watch`) |
| `npm run dev:web` | Yalnızca web (`vite`) |
| `npm run migrate` | `packages/server/migrations` altındaki SQL dosyalarını uygular |
| `npm run seed` | Demo işletme, ürünler ve masalar oluşturur |
| `npm run typecheck` | Üç paketin tip kontrolü |
| `npm test` | Vitest birim ve API testleri |
| `npm run build` | Tip kontrolü + üretim web derlemesi |

## Depo yapısı

```
packages/
  shared/  Ortak tipler, sabitler, para/tarih yardımcıları, Zod şemaları
  server/  Express API, veritabanı şeması, migration, servisler, route'lar, testler
  web/     Yönetim paneli ve herkese açık QR menü sayfası
```

Web sayfaları `React.lazy` ile ayrı parçalara bölünmüş. Herkese açık QR menü (`/m/:token`) yönetim kabuğunu indirmeden açılır.

## API

Taban yol `/api/v1`. Yanıtlar `{ ok: true, data }` veya `{ ok: false, error }` biçiminde. Oturum httpOnly çerezde taşınır.

Ana kaynak grupları: `/auth`, `/branches`, `/categories`, `/products`, `/tables`, `/orders`, `/kitchen`, `/public`, `/reports`, `/settings`, `/staff`, `/uploads`. Route'lar `packages/server/src/routes` altında; doğrulama şemaları `@kafeix/shared` içinde.

## Güvenlik

- Şifreler bcrypt ile hash'lenir; oturum httpOnly, SameSite=Lax çerezde taşınır.
- Her istekte kimlik ve işletme yetkisi kontrol edilir; URL'deki ID değiştirilerek başka işletmenin verisine erişilemez.
- Fiyat ve sipariş toplamları sunucuda, veritabanındaki güncel kayıtlardan hesaplanır. İstemcinin gönderdiği fiyat farkları yok sayılır.
- Aynı `Idempotency-Key` ile gönderilen QR siparişi çift kayıt oluşturmaz.
- QR kodu yalnızca herkese açık menü bağlantısıdır, yönetim erişimi vermez.
- Görsel yüklemelerde MIME ve dosya imzası doğrulanır; dosyalar rastgele isimlerle `packages/server/uploads/` altına yazılır.
- `.env` versiyon kontrolüne girmez. Üretimde `JWT_SECRET`, HTTPS ve güçlü DB parolası zorunludur.

## Test

`npm test` API akışlarını ve para/durum yardımcılarını Vitest ile çalıştırır. Testler ayrı `kafeix_test` veritabanını kullanır. Derleme kontrolü için `npm run typecheck` ve `npm run build` var.

## Henüz yok

- Ödeme sağlayıcısı, e-posta/SMS bildirimleri ve abonelik modülü bağlanmadı; kart bilgisi toplanmaz.
- Gerçek zamanlı güncelleme yerine kontrollü yenileme kullanılıyor (mutfak 15 sn, müşteri sipariş durumu 10 sn).
- Çevrimdışı çalışma, çoklu şube geçiş arayüzü ve mutfak istasyonu bazlı yönlendirme eklenmedi.
- Playwright E2E yapılandırılmadı; tarayıcı kontrolü elle yapıldı.
