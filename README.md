# Kafeix

**Kafeix 1.0 Community Source** — Kodvion çatısı altında geliştirilen açık kaynak kafe ve küçük yeme-içme işletmesi yönetim platformu.

![Lisans: MIT](https://img.shields.io/badge/lisans-MIT-3DA639)
![Node.js 22+](https://img.shields.io/badge/node-22%2B-339933)
![MySQL 8](https://img.shields.io/badge/mysql-8-4479A1)

Kafeix; menü, masalar, siparişler, mutfak akışı, personel yetkileri ve raporlamayı tek bir panelde toplar. Müşteriler masadaki QR kodu okutarak menüyü görüntüler ve sipariş oluşturur; ekip siparişi mutfak ekranında takip eder.

## Ekran görüntüleri

| Genel bakış | Siparişler ve ilk giriş rehberi |
| --- | --- |
| ![Kafeix genel bakış](docs/screenshots/01-genel-bakis.png) | ![Siparişler ve yönlendirme rehberi](docs/screenshots/02-siparisler-ve-rehber.png) |

| Şubeler | Daraltılmış sidebar |
| --- | --- |
| ![Şubeler ekranı](docs/screenshots/03-subeler.png) | ![Daraltılmış sidebar](docs/screenshots/04-sidebar-daraltildi.png) |

<p align="center">
  <img src="docs/screenshots/05-qr-menu-mobil.png" alt="Mobil QR menü" width="420" />
</p>

*Mobil QR menü, işletmenin seçtiği marka rengiyle gösteriliyor.*

## Özellikler

- **QR menü:** masa bazlı QR kodları, PNG indirme, kategori/ürün/varyant görünümü, alerjen bilgileri.
- **Masa ve sipariş akışı:** QR veya personel kaynaklı siparişler, kontrollü durum geçişleri, iptal ve geçmiş kayıtları.
- **Canlı takip:** mutfak ekranı ve müşteri sipariş durumu SSE ile anında güncellenir; bağlantı koparsa yedek yenileme devreye girer.
- **Sipariş zaman çizelgesi:** her siparişin durum geçmişi, kimin değiştirdiği ve notlarıyla birlikte detayda görünür.
- **İndirim:** yönetici siparişe tutar bazlı indirim uygular veya kaldırır; toplam sunucuda yeniden hesaplanır ve raporlara yansır.
- **Mutfak / bar ekranı:** bekleyen siparişler, bekleme süresi, hazırlanıyor ve hazır eylemleri.
- **Kasiyer ekranı:** tezgahta hızlı sipariş alma, açık adisyon takibi, indirim ve nakit/kart/diğer ödeme ile adisyon kapatma.
- **Menü yönetimi:** kategori, ürün, fiyat, görsel yükleme, bulunabilirlik durumu.
- **Şubeler:** işletme altında şube oluşturma, aktif/pasif yönetimi ve panel genelinde şube filtresi; masa, sipariş, mutfak, rapor ve menü görünümü seçili şubeye göre daralır.
- **Personel ve roller:** sahip/yönetici, personel ve mutfak rolleri; işletme bazlı veri ayrımı.
- **Raporlar:** tarih aralığına göre ciro, sipariş adedi, en çok satan ürünler ve CSV dışa aktarma.
- **Ayarlar:** işletme profili, logo, marka rengi, menü görünürlüğü ve sipariş alma açık/kapalı.
- **İlk giriş rehberi:** yeni kullanıcıyı panelin ana bölümlerinden geçiren adım adım yönlendirme.
- **Tasarım:** espresso tonları, sıcak krem metinler ve kontrollü bakır vurgular; koyu tema varsayılan, açık tema seçilebilir.

Kurulum ve yapılandırma için [KURMA.md](KURMA.md) dosyasına bakın.

## Teknoloji

| Katman | Seçim |
| --- | --- |
| Frontend | React + TypeScript + Vite, Tailwind CSS v4, TanStack Query, React Router |
| Backend | Node.js + TypeScript + Express, Zod doğrulama, JWT (httpOnly cookie), bcryptjs |
| Veritabanı | MySQL 8, Drizzle ORM, sürümlü SQL migration'ları |
| Test | Vitest + Supertest |
| Arayüz dili | Türkçe |

## Hızlı başlangıç

Gereksinimler: **Node.js 22+** ve **MySQL 8** (yerel kurulum ya da Docker).

```bash
npm install
cp .env.example .env
# .env içinde DB_* değerlerini ve JWT_SECRET'ı düzenleyin
# MySQL yoksa: docker compose up -d mysql
npm run migrate
npm run dev
```

- Web: http://localhost:5173
- API sağlık kontrolü: http://localhost:4000/api/v1/health

Geliştirme ortamında demo veri istiyorsanız `ALLOW_SEED=true` ile `npm run seed` çalıştırın. Demo hesabı yalnızca geliştirme içindir: `demo@kafeix.local` / `demo1234`.

## Komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run dev` | API ve web sunucusunu birlikte başlatır |
| `npm run dev:server` | Yalnızca API (`tsx watch`) |
| `npm run dev:web` | Yalnızca web (`vite`) |
| `npm run migrate` | Migration dosyalarını uygular |
| `npm run seed` | Demo işletme, ürün ve masalar (yalnızca development) |
| `npm run typecheck` | Tüm paketlerin tip kontrolü |
| `npm test` | Birim ve API entegrasyon testleri |
| `npm run build` | Tip kontrolü + üretim web derlemesi |

## Depo yapısı

```
packages/
  shared/   Ortak tipler, sabitler, para/tarih yardımcıları ve doğrulama şemaları
  server/   Express API, veritabanı şeması, migration, servisler ve route'lar
  web/      React yönetim paneli ve herkese açık QR menü
docs/
  screenshots/  Ekran görüntüleri
```

API taban yolu `/api/v1`'dir. Yanıtlar `{ ok: true, data }` veya `{ ok: false, error }` biçimindedir.

### Ana uç noktalar

- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/onboarding`
- `GET|POST /branches`, `/categories`, `/products`, `/tables`
- `GET|POST /orders`, `GET /orders/:id`, `PATCH /orders/:id/status`, `PATCH /orders/:id/discount`, `POST /orders/:id/payment`
- `GET /public/menu/:token`, `POST /public/orders/:token`, `GET /public/orders/:token/:orderId`, `GET /public/orders/:token/:orderId/events`
- `GET /kitchen/orders`, `PATCH /kitchen/orders/:id/status`, `GET /kitchen/events` (SSE)
- `GET /reports/summary`, `GET /reports/export.csv`
- `GET|PATCH /settings`, `GET|POST|PATCH /staff`
- `POST /uploads/image` — ürün görseli yükleme

## Güvenlik ve veri kuralları

- Şifreler bcrypt ile hash'lenir; oturum httpOnly, SameSite=Lax çerezinde taşınır.
- Her istekte kimlik ve işletme (tenant) yetkisi kontrol edilir; ID değiştirerek başka işletmenin verisine erişilemez.
- Fiyatlar ve sipariş toplamları sunucuda, veritabanındaki güncel kayıtlardan hesaplanır.
- Aynı `Idempotency-Key` ile gönderilen QR siparişi çift kayıt oluşturmaz.
- QR kodu yalnızca herkese açık menü bağlantısıdır; yönetim erişimi vermez.
- Görsel yüklemelerde MIME ve dosya imzası doğrulanır, boyut sınırı uygulanır, rastgele dosya adı kullanılır.
- Kart bilgisi toplanmaz veya saklanmaz; ödeme ve muhasebe entegrasyonu bu sürümde yoktur.
- `.env` dosyaları depoya alınmaz. Üretimde `JWT_SECRET`, HTTPS ve güçlü veritabanı parolası zorunludur.

## Test durumu

`npm test` ile 25 test çalışır: kayıt/giriş, menü, ürün ve masa oluşturma, QR siparişi, tekrar eden istek koruması, sunucu tarafı fiyat hesaplama, durum geçişleri, durum geçmişi, indirim uygulama/kaldırma, ödeme alma, SSE olay akışı, tenant izolasyonu, görsel yükleme ve doğrulama hataları. Testler ayrı `kafeix_test` veritabanında çalışır.

`npm run typecheck` ve `npm run build` temiz; bağımlılık taramasında bilinen güvenlik açığı yok.

## Bilinen sınırlar

- Şifre sıfırlama, e-posta/SMS bildirimleri, ödeme sağlayıcısı ve abonelik modülü bu sürümde yok.
- Ek malzeme (addon) ve mutfak istasyonu yönlendirme arayüzü henüz eklenmedi.
- SSE tek sunucu örneği için süreç içi çalışır; çok örnekli kurulumda paylaşımlı bir pub/sub (ör. Redis) gerekir.
- Çevrimdışı çalışma desteği bulunmuyor.

## Katkı

Katkılar memnuniyetle karşılanır:

1. Bir hata veya öneri için **issue** açın; büyük değişikliklerden önce fikri issue üzerinden tartışın.
2. Depoyu fork'layıp özellik dalı açın: `git checkout -b ozellik/kisa-aciklama`
3. Değişikliğinizi mevcut kod yapısına ve Türkçe arayüz diline uygun şekilde yapın.
4. Göndermeden önce `npm run typecheck` ve `npm test` komutlarını çalıştırın.
5. Pull request açarken neyi neden değiştirdiğinizi kısaca açıklayın.

## Lisans

Kafeix Community Source, Kodvion tarafından [MIT lisansı](LICENSE) ile açık kaynak olarak yayımlanır. Copyright (c) 2026 Kodvion.
