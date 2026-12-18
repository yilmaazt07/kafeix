# Kafeix 1.0 Community Source — Kurulum Kılavuzu

Bu belge Kafeix'i yerel makinede ve sunucuda çalıştırmak için gereken adımları içerir. Komutlar proje kök dizininde (`kafeix/`) çalıştırılır.

## 1. Gereksinimler

| Yazılım | Sürüm | Not |
| --- | --- | --- |
| Node.js | 22 veya üzeri | `node --version` ile doğrulayın |
| npm | 10 veya üzeri | Node ile birlikte gelir |
| MySQL | 8.x | Yerel kurulum veya Docker Compose |
| Docker (isteğe bağlı) | — | Yalnızca konteyner ile veritabanı kullanacaksanız |

## 2. Depoyu alma ve bağımlılıklar

```bash
git clone https://github.com/yilmaazt07/kafeix.git kafeix
cd kafeix
npm install
```

`npm install` kök dizindeki çalışma alanlarını (`packages/shared`, `packages/server`, `packages/web`) birlikte kurar.

## 3. Ortam değişkenleri

Şablonu kopyalayın:

```bash
cp .env.example .env
```

`.env` dosyasını düzenleyin:

| Değişken | Açıklama | Örnek |
| --- | --- | --- |
| `PORT` | API sunucusu portu | `4000` |
| `NODE_ENV` | Çalışma ortamı | `development` veya `production` |
| `CORS_ORIGIN` | Web arayüzünün adresi | `http://localhost:5173` |
| `PUBLIC_BASE_URL` | QR menü bağlantılarının temel adresi | `http://localhost:5173` |
| `JWT_SECRET` | Oturum imzalama anahtarı | En az 16 karakterli rastgele değer |
| `COOKIE_SECURE` | HTTPS çerezi zorunluluğu | Üretimde `true` |
| `DB_HOST` | MySQL sunucusu | `127.0.0.1` |
| `DB_PORT` | MySQL portu | `3306` |
| `DB_USER` | Veritabanı kullanıcısı | `kafeix` |
| `DB_PASSWORD` | Veritabanı parolası | Güçlü bir değer |
| `DB_NAME` | Veritabanı adı | `kafeix` |
| `ALLOW_SEED` | Demo verisi izni | Yalnızca geliştirmede `true` |

> `.env` dosyası `.gitignore` içindedir ve depoya eklenmez. Üretimde `JWT_SECRET` mutlaka değiştirilmelidir; varsayılan yalnızca geliştirme içindir.

### MySQL kullanıcısı oluşturma

Mevcut bir MySQL kurulumunu kullanıyorsanız:

```sql
CREATE DATABASE kafeix CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'kafeix'@'localhost' IDENTIFIED BY 'guclu-parola';
GRANT ALL PRIVILEGES ON kafeix.* TO 'kafeix'@'localhost';
FLUSH PRIVILEGES;
```

### Docker ile MySQL

```bash
docker compose up -d mysql
```

`docker-compose.yml` dosyası `DB_NAME`, `DB_USER`, `DB_PASSWORD` ve `DB_PORT` değerlerini `.env` dosyasından okur. Varsayılan port `3306`'dır; farklı bir port kullanırsanız `.env` içindeki `DB_PORT` değerini de güncelleyin.

## 4. Veritabanını hazırlama

Migration dosyaları `packages/server/migrations/` klasöründedir ve sırayla uygulanır:

```bash
npm run migrate
```

Komut `schema_migrations` tablosunu oluşturur ve yalnızca uygulanmamış dosyaları çalıştırır. İkinci kez çalıştırmak güvenlidir.

Geliştirme ortamında örnek işletme, kategori, ürün ve masa oluşturmak için:

```bash
# .env içinde ALLOW_SEED=true olmalı
npm run seed
```

Demo hesabı: `demo@kafeix.local` / `demo1234`. Seed komutu `NODE_ENV=production` iken çalışmaz.

## 5. Uygulamayı çalıştırma

```bash
npm run dev
```

Bu komut iki sunucuyu başlatır:

- Web arayüzü: **http://localhost:5173**
- API: **http://localhost:4000** (sağlık kontrolü: `/api/v1/health`)

Ayrı ayrı çalıştırmak isterseniz:

```bash
npm run dev:server
npm run dev:web
```

İlk açılışta işletme kaydı veya demo girişi yapılır. Yeni kullanıcılar panelin ana bölümlerini tanıtan adım adım rehberle karşılanır; rehber kullanıcı başına bir kez gösterilir.

## 6. Üretim derlemesi

```bash
npm run build
```

Çıktı `packages/web/dist/` klasöründedir. API'yi üretimde çalıştırmak için:

```bash
cd packages/server
npm start
```

Üretim ortamında:

- `NODE_ENV=production` ve güçlü bir `JWT_SECRET` kullanın.
- `COOKIE_SECURE=true` yapın ve HTTPS terminated bir proxy kullanın.
- `CORS_ORIGIN` ve `PUBLIC_BASE_URL` değerlerini gerçek alan adınıza ayarlayın.
- `ALLOW_SEED` değerini `false` bırakın.
- `packages/server/uploads/` klasörünün yazılabilir olduğundan emin olun.

## 7. Test ve kontrol

```bash
npm run typecheck
npm test
npm run build
```

Testler `kafeix_test` adlı ayrı veritabanında çalışır. Test kullanıcısının bu veritabanında oluşturma hakkı olmalıdır. Testler uygulama verilerinizi değiştirmez.

## 8. Sık karşılaşılan sorunlar

**API başlamıyor / veritabanı hatası**
`.env` dosyasındaki `DB_*` değerlerini kontrol edin. `mysql -h <host> -P <port> -u <user> -p` ile bağlantıyı doğrulayın.

**Migration hatası**
Daha önce kısmen uygulanmış bir dosya varsa `schema_migrations` tablosundaki kaydı ve ilgili SQL dosyasını karşılaştırın. Migration'lar tekrar edilebilir şekilde tasarlanmıştır.

**Port zaten kullanılıyor**
`PORT` veya Vite portunu değiştirin; `CORS_ORIGIN` değerini yeni adrese göre güncelleyin.

**Giriş yapamıyorum / çerez tutmuyor**
`CORS_ORIGIN` tam olarak web adresini göstermeli ve tarayıcı üçüncü parti çerezleri engellememelidir. Üretimde `COOKIE_SECURE=true` ise HTTPS şarttır.

**Ürün görseli yüklenemiyor**
Dosya PNG/JPG/WEBP/GIF olmalı ve 2 MB'ı aşmamalıdır. Sunucu `uploads/` klasörüne yazabilmelidir.

## 9. Depo düzeni ve kaynaklar

Kod yapısı ve özellik listesi için [README.md](README.md) dosyasına, gerçek arayüz görüntüleri için [docs/screenshots](docs/screenshots) klasörüne bakın.

Kafeix, Kodvion çatısı altında **Community Source** olarak yayımlanır. Lisans koşulları [LICENSE](LICENSE) dosyasındadır.
