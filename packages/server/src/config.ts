import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// npm workspace komutları paket klasöründe çalışır; kök .env'i açıkça yükle.
dotenv.config({ path: path.resolve(here, '../../../.env') });
dotenv.config({ path: path.resolve(here, '../.env') });

export const nodeEnv = process.env.NODE_ENV ?? 'development';
export const isProduction = nodeEnv === 'production';

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (value && value.length >= 16) return value;
  if (isProduction) {
    throw new Error('Üretimde JWT_SECRET zorunludur ve en az 16 karakter olmalıdır.');
  }
  return 'kafeix-dev-secret-degisilmedi';
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv,
  isProduction,
  jwtSecret: secret(),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'http://localhost:5173',
  cookieName: 'kafeix_session',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  sessionHours: 8,
  db: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'kafeix',
    password: process.env.DB_PASSWORD ?? 'kafeix',
    name: process.env.DB_NAME ?? 'kafeix',
  },
  allowSeed: process.env.ALLOW_SEED === 'true' && !isProduction,
} as const;
